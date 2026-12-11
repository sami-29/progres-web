import {
  SESSION_STORAGE_KEY,
  asStudentUuid,
  type SessionIdentity,
} from '@progres/client'
import { YEAR_SELECTION_STORAGE_KEY } from '@progres/hooks/selection'
import { describe, expect, it, vi } from 'vitest'
import { startPageSession, type PageSessionClient } from './pageSession'
import { REMEMBERED_MATRICULE_KEY } from './rememberedMatricule'
import { memoryStorage } from './storage.fixtures'
import {
  SESSION_CHANNEL_NAME,
  lastEndReason,
  type SessionChannel,
  type SessionChannelFactory,
} from './webSession'

const UUID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'

const identity: SessionIdentity = {
  uuid: asStudentUuid(UUID),
  individualId: null,
  establishmentId: null,
  userId: null,
  userName: null,
  expiresAt: null,
}

/** One tab's channel; messages are recorded, never delivered back to the sender. */
const recordingChannel = () => {
  const posted: unknown[] = []
  const listeners = new Set<(event: MessageEvent<unknown>) => void>()
  const channel: SessionChannel = {
    postMessage: (message) => posted.push(message),
    addEventListener: (_type, listener) => listeners.add(listener),
    removeEventListener: (_type, listener) => listeners.delete(listener),
    close: () => listeners.clear(),
  }
  const factory: SessionChannelFactory = (name) => {
    expect(name).toBe(SESSION_CHANNEL_NAME)
    return channel
  }
  const emit = (data: unknown): void => {
    for (const listener of [...listeners]) listener({ data } as MessageEvent<unknown>)
  }
  return { posted, factory, emit }
}

const fakeClient = () => {
  const listeners = new Set<(value: SessionIdentity) => void>()
  const client: PageSessionClient & { readonly endSession: ReturnType<typeof vi.fn> } = {
    onSessionEnded: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    endSession: vi.fn(async () => undefined),
  }
  const emit = (): void => {
    for (const listener of [...listeners]) listener(identity)
  }
  return { client, emit }
}

const options = (
  channel: ReturnType<typeof recordingChannel>,
  storage: ReturnType<typeof memoryStorage>,
  extra: { readonly onLeave?: (href: string) => void } = {},
) => ({
  signIn: '/fr/connexion',
  onLeave: extra.onLeave ?? vi.fn(),
  channelFactory: channel.factory,
  storage,
  logout: async () => new Response(null, { status: 204 }),
  clearCache: vi.fn(async () => undefined),
})

describe('a screen’s page session', () => {
  it('on a 401, wipes the page, announces the end and returns to sign in saying so', async () => {
    const channel = recordingChannel()
    const storage = memoryStorage()
    const client = fakeClient()
    const props = options(channel, storage)
    storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(identity))
    storage.setItem(
      YEAR_SELECTION_STORAGE_KEY,
      JSON.stringify({ uuid: UUID, diaId: 12, yearCode: '2026-2027' }),
    )
    const session = startPageSession(client.client, props)

    client.emit()
    await session.flush()

    expect(props.clearCache).toHaveBeenCalledTimes(1)
    expect(storage.values.has(SESSION_STORAGE_KEY)).toBe(false)
    expect(storage.values.has(YEAR_SELECTION_STORAGE_KEY)).toBe(false)
    expect(channel.posted).toEqual([{ type: 'session-ended' }])
    expect(props.onLeave).toHaveBeenCalledWith('/fr/connexion?ended=1')
    session.stop()
  })

  it('returns to the plain sign-in path after a sign-out, and marks every other end', async () => {
    const out = fakeClient()
    const outProps = options(recordingChannel(), memoryStorage())
    const signingOut = startPageSession(out.client, outProps)
    await signingOut.signOut()
    signingOut.stop()
    expect(outProps.onLeave).toHaveBeenCalledWith('/fr/connexion')

    const idle = fakeClient()
    const idleProps = options(recordingChannel(), memoryStorage())
    const idling = startPageSession(idle.client, idleProps)
    await idling.endIdle()
    idling.stop()
    expect(idleProps.onLeave).toHaveBeenCalledWith('/fr/connexion?ended=1')
  })

  it.each([
    ['a sign-out', 'signed-out'],
    ['an idle end', 'ended'],
    ['a 401', 'ended'],
  ] as const)(
    'records %s before the identity goes, for a tab that only sees it go',
    async (name, reason) => {
      const storage = memoryStorage()
      storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(identity))
      // What a tab handling the removal's storage event would read at that moment.
      let readAtRemoval: string | null = null
      const removeItem = storage.removeItem
      storage.removeItem = (key) => {
        if (key === SESSION_STORAGE_KEY) readAtRemoval = lastEndReason(storage)
        removeItem(key)
      }
      const client = fakeClient()
      const session = startPageSession(client.client, options(recordingChannel(), storage))

      if (name === 'a sign-out') await session.signOut()
      else if (name === 'an idle end') await session.endIdle()
      else {
        client.emit()
        await session.flush()
      }
      session.stop()

      expect(readAtRemoval).toBe(reason)
    },
  )

  it('reads an end nobody recorded as a sign-out, so it never says a session ended', () => {
    expect(lastEndReason(memoryStorage())).toBe('signed-out')
    expect(lastEndReason(null)).toBe('signed-out')
  })

  it('keeps a remembered matricule when the session ends, and erases it on a sign-out', async () => {
    const storage = memoryStorage()
    storage.setItem(REMEMBERED_MATRICULE_KEY, '2026123456')

    const ended = fakeClient()
    const expiring = startPageSession(ended.client, options(recordingChannel(), storage))
    ended.emit()
    await expiring.flush()
    expiring.stop()
    expect(storage.values.get(REMEMBERED_MATRICULE_KEY)).toBe('2026123456')

    const leaving = startPageSession(fakeClient().client, options(recordingChannel(), storage))
    await leaving.signOut()
    leaving.stop()
    expect(storage.values.has(REMEMBERED_MATRICULE_KEY)).toBe(false)
  })

  it('ends the client session for a broadcast from another tab and does not echo it', async () => {
    const channel = recordingChannel()
    const storage = memoryStorage()
    const client = fakeClient()
    const props = options(channel, storage)
    const session = startPageSession(client.client, props)

    channel.emit({ type: 'session-ended' })
    await session.flush()

    expect(client.client.endSession).toHaveBeenCalledTimes(1)
    expect(props.onLeave).toHaveBeenCalledWith('/fr/connexion?ended=1')
    expect(channel.posted).toEqual([])
    session.stop()
  })

  it('stops listening and closes its channel on unmount', async () => {
    const channel = recordingChannel()
    const props = options(channel, memoryStorage())
    const client = fakeClient()
    const session = startPageSession(client.client, props)

    session.stop()
    client.emit()
    await Promise.resolve()

    expect(props.onLeave).not.toHaveBeenCalled()
  })
})
