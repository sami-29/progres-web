/** @vitest-environment happy-dom */
import {
  SESSION_STORAGE_KEY,
  asStudentUuid,
  browserSessionStore,
  cookieAuth,
  createProgresClient,
  type SessionIdentity,
  type StorageLike,
  type Student,
} from '@progres/client'
import { LOCALES, messages, type Locale } from '@progres/i18n'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CguClient } from '../components/CguGate'
import { bootScreen, type Boot, type BootInput, type BootOptions } from './boot'
import { LAST_ACTIVITY_KEY } from './idle'
import {
  SESSION_CHANNEL_NAME,
  browserSessionData,
  startWebSession,
  type SessionChannel,
  type SessionChannelFactory,
} from './webSession'

const UUID = asStudentUuid('3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a')
const NOW = Date.now()

const identity: SessionIdentity = {
  uuid: UUID,
  individualId: 1,
  establishmentId: 2,
  userId: 3,
  userName: 'Student',
  expiresAt: null,
}

const student = (termsAccepted: boolean): Student => ({
  id: 7,
  uuid: UUID,
  name: { fr: 'BENTALEB', ar: 'بن طالب' },
  firstName: { fr: 'SAMI', ar: 'سامي' },
  birth: { date: null, place: { fr: null, ar: null } },
  nationalId: null,
  termsAccepted,
})

interface ScreenClient extends CguClient {
  readonly getSecret: () => Promise<string>
  readonly onSessionEnded: (listener: (identity: SessionIdentity) => void) => () => void
  readonly endSession: () => Promise<void>
  readonly session: () => SessionIdentity | null
  /** Test only: MESRS rejects the session in this tab. */
  readonly end: () => void
}

const fakeClient = (overrides: Partial<ScreenClient> = {}): ScreenClient => {
  const listeners = new Set<(identity: SessionIdentity) => void>()
  return {
    restore: vi.fn(async () => identity),
    getStudent: vi.fn(async () => student(true)),
    acceptTerms: vi.fn(async () => undefined),
    getSecret: vi.fn(async () => 'secret'),
    onSessionEnded: vi.fn((listener: (identity: SessionIdentity) => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }),
    endSession: vi.fn(async () => undefined),
    session: vi.fn(() => identity),
    end: () => {
      for (const listener of [...listeners]) listener(identity)
    },
    ...overrides,
  }
}

const memoryStorage = (entries: Record<string, string> = {}): StorageLike => {
  const values = new Map(Object.entries(entries))
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value)
    },
    removeItem: (key) => {
      values.delete(key)
    },
  }
}

/** A BroadcastChannel hub: a message reaches every other tab's channel, never its sender. */
const channelHub = (): SessionChannelFactory => {
  const channels = new Set<{
    readonly listeners: Set<(event: MessageEvent<unknown>) => void>
  }>()
  return (name) => {
    expect(name).toBe(SESSION_CHANNEL_NAME)
    const self = { listeners: new Set<(event: MessageEvent<unknown>) => void>() }
    channels.add(self)
    const channel: SessionChannel = {
      postMessage: (message) => {
        for (const peer of channels) {
          if (peer === self) continue
          for (const listener of [...peer.listeners]) listener({ data: message } as MessageEvent)
        }
      },
      addEventListener: (_type, listener) => self.listeners.add(listener),
      removeEventListener: (_type, listener) => self.listeners.delete(listener),
      close: () => {
        self.listeners.clear()
        channels.delete(self)
      },
    }
    return channel
  }
}

const FRAME: BootOptions<ScreenClient>['frame'] = {
  className: 'probe',
  skeleton: 'list',
  title: 'Probe',
}

/** The screen's own body: it shows protected data and reads it through the ready client. */
function Body({ boot }: { readonly boot: Boot<ScreenClient> }) {
  return (
    <section data-testid="body">
      <p data-testid="uuid">{boot.identity.uuid}</p>
      <p data-testid="online">{boot.online ? 'online' : 'offline'}</p>
      <p data-testid="student">{boot.student?.name.fr ?? 'none'}</p>
    </section>
  )
}

type ProbeProps = Partial<BootInput<ScreenClient>> & {
  readonly options?: Partial<BootOptions<ScreenClient>>
  readonly seen?: (boot: Boot<ScreenClient>) => void
}

function Probe({ options, seen, ...input }: ProbeProps) {
  return bootScreen<ScreenClient>(
    { locale: 'fr', channelFactory: null, storage: memoryStorage(), ...input },
    { frame: FRAME, ...options },
    (boot) => {
      seen?.(boot)
      return <Body boot={boot} />
    },
  )
}

const body = () => screen.queryByTestId('body')

afterEach(cleanup)

describe('a screen body that throws while drawing', () => {
  it('shows the error state with one retry, never the skeleton, and mounts the body afresh on retry', async () => {
    let broken = true
    const mounts = vi.fn()
    function Fragile() {
      mounts()
      if (broken) throw new Error('render failed')
      return <section data-testid="body">fine</section>
    }
    const client = fakeClient()
    render(
      bootScreen<ScreenClient>(
        { locale: 'fr', channelFactory: null, storage: memoryStorage(), client },
        { frame: FRAME },
        () => <Fragile />,
      ),
    )

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe(messages.fr.state.error)
    const main = screen.getByRole('main')
    expect(main.getAttribute('data-state')).toBe('error')
    expect(main.getAttribute('aria-busy')).toBe('false')
    expect(main.querySelector('[data-placeholder]')).toBeNull()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Probe')
    expect(body()).toBeNull()

    broken = false
    fireEvent.click(screen.getByRole('button', { name: messages.fr.state.retry }))

    await waitFor(() => expect(body()?.textContent).toBe('fine'))
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('the web boot module', () => {
  it.each(LOCALES)(
    'sends a student with no Session identity to Connexion in %s',
    async (locale: Locale) => {
      const onLeave = vi.fn()
      const client = fakeClient({ restore: vi.fn(async () => null) })
      render(<Probe locale={locale} client={client} onLeave={onLeave} />)

      await waitFor(() => expect(onLeave).toHaveBeenCalledWith(`/${locale}/connexion`))
      expect(body()).toBeNull()
      expect(client.getStudent).not.toHaveBeenCalled()
    },
  )

  it('sends an expired stored identity to Connexion without reaching the network', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 500 }))
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      fetch,
      store: browserSessionStore(
        memoryStorage({
          [SESSION_STORAGE_KEY]: JSON.stringify({ ...identity, expiresAt: NOW - 1 }),
        }),
      ),
    })
    const onLeave = vi.fn()
    render(<Probe client={client as unknown as ScreenClient} onLeave={onLeave} />)

    await waitFor(() => expect(onLeave).toHaveBeenCalledWith('/fr/connexion'))
    expect(fetch).not.toHaveBeenCalled()
    expect(body()).toBeNull()
  })

  it('paints the screen frame and its skeleton until the session is known', () => {
    const client = fakeClient({ restore: vi.fn(() => new Promise<never>(() => undefined)) })
    render(<Probe client={client} />)

    const main = screen.getByRole('main')
    expect(main.getAttribute('class')).toBe('probe')
    expect(main.getAttribute('data-state')).toBe('loading')
    expect(main.querySelector('[data-placeholder]')).not.toBeNull()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Probe')
    expect(body()).toBeNull()
  })

  it('restores once and hands the screen its client, identity and online state', async () => {
    const client = fakeClient()
    const seen = vi.fn()
    render(<Probe client={client} isOnline={() => true} seen={seen} />)

    await waitFor(() => expect(body()).not.toBeNull())
    expect(client.restore).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('uuid').textContent).toBe(UUID)
    expect(screen.getByTestId('online').textContent).toBe('online')
    const boot = seen.mock.calls.at(-1)?.[0] as Boot<ScreenClient>
    expect(boot.client).toBe(client)
  })

  it('runs none of the screen until the CGU gate has passed, then releases it in place', async () => {
    const client = fakeClient({ getStudent: vi.fn(async () => student(false)) })
    const onLeave = vi.fn()
    render(<Probe client={client} onLeave={onLeave} />)

    const accept = await screen.findByRole('button', { name: messages.fr.cgu.accept })
    expect(body()).toBeNull()

    fireEvent.click(accept)

    await waitFor(() => expect(body()).not.toBeNull())
    expect(client.acceptTerms).toHaveBeenCalledTimes(1)
    expect(onLeave).not.toHaveBeenCalled()
  })

  it('hands the screen the profile the gate read, so the screen need not read it again', async () => {
    const client = fakeClient()
    render(<Probe client={client} />)

    await waitFor(() => expect(screen.getByTestId('student').textContent).toBe('BENTALEB'))
    expect(client.getStudent).toHaveBeenCalledTimes(1)
  })

  it('uses the gate client for the session when a screen injects one apart from its data', async () => {
    const gate: CguClient = {
      restore: vi.fn(async () => identity),
      getStudent: vi.fn(async () => student(true)),
      acceptTerms: vi.fn(async () => undefined),
    }
    const data = fakeClient({ restore: vi.fn(async () => null) })
    render(<Probe client={data} gateClient={gate} />)

    await waitFor(() => expect(body()).not.toBeNull())
    expect(gate.restore).toHaveBeenCalledTimes(1)
    expect(data.restore).not.toHaveBeenCalled()
  })

  it('stops showing student data at once when the session ends in this tab', async () => {
    const client = fakeClient()
    const onLeave = vi.fn()
    render(<Probe client={client} onLeave={onLeave} />)
    await waitFor(() => expect(body()).not.toBeNull())

    client.end()

    await waitFor(() => expect(body()).toBeNull())
    await waitFor(() => expect(onLeave).toHaveBeenCalledWith('/fr/connexion?ended=1'))
  })

  it('ends the session in every other tab, which stop showing student data', async () => {
    const hub = channelHub()
    const first = fakeClient()
    const second = fakeClient()
    const leftFirst = vi.fn()
    const leftSecond = vi.fn()
    render(
      <>
        <div data-testid="tab-1">
          <Probe client={first} onLeave={leftFirst} channelFactory={hub} />
        </div>
        <div data-testid="tab-2">
          <Probe client={second} onLeave={leftSecond} channelFactory={hub} />
        </div>
      </>,
    )
    await waitFor(() => expect(screen.getAllByTestId('body')).toHaveLength(2))

    first.end()

    await waitFor(() => expect(screen.queryAllByTestId('body')).toHaveLength(0))
    await waitFor(() => expect(leftSecond).toHaveBeenCalledWith('/fr/connexion?ended=1'))
    expect(second.endSession).toHaveBeenCalled()
    expect(leftFirst).toHaveBeenCalledWith('/fr/connexion?ended=1')
  })

  const liveEntry = JSON.stringify(identity)
  /** A stored session in use: the identity, and activity recorded this very moment. */
  const signedInStorage = (lastActivity: number = Date.now()): StorageLike =>
    memoryStorage({
      [SESSION_STORAGE_KEY]: liveEntry,
      [LAST_ACTIVITY_KEY]: String(lastActivity),
    })
  const pageshow = (persisted: boolean): Event => Object.assign(new Event('pageshow'), { persisted })

  it('hides a page restored from the back/forward cache once the stored session is gone', async () => {
    const storage = signedInStorage()
    const onLeave = vi.fn()
    render(<Probe client={fakeClient()} storage={storage} onLeave={onLeave} />)
    await waitFor(() => expect(body()).not.toBeNull())

    storage.removeItem(SESSION_STORAGE_KEY)
    window.dispatchEvent(pageshow(true))

    await waitFor(() => expect(body()).toBeNull())
    expect(onLeave).toHaveBeenCalledWith('/fr/connexion')
  })

  it('keeps a restored page whose stored session is still live, and ignores a plain pageshow', async () => {
    const storage = signedInStorage()
    const onLeave = vi.fn()
    render(<Probe client={fakeClient()} storage={storage} onLeave={onLeave} />)
    await waitFor(() => expect(body()).not.toBeNull())

    window.dispatchEvent(pageshow(true))
    storage.removeItem(SESSION_STORAGE_KEY)
    window.dispatchEvent(pageshow(false))
    await Promise.resolve()

    expect(body()).not.toBeNull()
    expect(onLeave).not.toHaveBeenCalled()
  })

  it('never shows a page loaded after the idle limit, and asks the proxy to drop the cookie', async () => {
    const storage = signedInStorage(Date.now() - 30 * 60_000)
    const onLeave = vi.fn()
    const logout = vi.fn(async () => new Response(null, { status: 204 }))
    const client = fakeClient()
    const seen = vi.fn()
    render(
      <Probe client={client} storage={storage} onLeave={onLeave} logout={logout} seen={seen} />,
    )

    await waitFor(() => expect(onLeave).toHaveBeenCalledWith('/fr/connexion?ended=1'))
    expect(logout).toHaveBeenCalledTimes(1)
    expect(storage.getItem(SESSION_STORAGE_KEY)).toBeNull()
    expect(seen).not.toHaveBeenCalled()
    expect(body()).toBeNull()
    expect(client.getStudent).not.toHaveBeenCalled()
  })

  it('hides a page restored from the back/forward cache after the idle limit', async () => {
    const storage = signedInStorage()
    const onLeave = vi.fn()
    const logout = vi.fn(async () => new Response(null, { status: 204 }))
    render(<Probe client={fakeClient()} storage={storage} onLeave={onLeave} logout={logout} />)
    await waitFor(() => expect(body()).not.toBeNull())

    // Nobody touched the session while the page sat in the cache.
    storage.setItem(LAST_ACTIVITY_KEY, String(Date.now() - 30 * 60_000))
    window.dispatchEvent(pageshow(true))

    await waitFor(() => expect(body()).toBeNull())
    await waitFor(() => expect(onLeave).toHaveBeenCalledWith('/fr/connexion?ended=1'))
    expect(logout).toHaveBeenCalledTimes(1)
  })

  it('hides the screen when another tab removes the stored session, with no broadcast needed', async () => {
    const storage = signedInStorage()
    const onLeave = vi.fn()
    render(<Probe client={fakeClient()} storage={storage} onLeave={onLeave} />)
    await waitFor(() => expect(body()).not.toBeNull())

    storage.removeItem(SESSION_STORAGE_KEY)
    window.dispatchEvent(new StorageEvent('storage', { key: SESSION_STORAGE_KEY, newValue: null }))

    await waitFor(() => expect(body()).toBeNull())
    expect(onLeave).toHaveBeenCalledWith('/fr/connexion')
  })

  /**
   * Another tab on the same storage ends the session the way `how` says. Its broadcast never
   * arrives here: the storage event is all this tab hears, as when it runs first.
   */
  const endInAnotherTab = async (
    storage: StorageLike,
    how: 'idle' | 'expired' | 'signed-out',
  ): Promise<void> => {
    const listeners = new Set<(identity: SessionIdentity) => void>()
    const other = startWebSession({
      client: {
        onSessionEnded: (listener) => {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
      },
      data: browserSessionData(async () => undefined, browserSessionStore(storage), storage),
      redirect: () => undefined,
      logout: async () => new Response(null, { status: 204 }),
      channelFactory: null,
      storage,
    })
    if (how === 'signed-out') await other.signOut()
    else if (how === 'idle') await other.endIdle()
    else {
      for (const listener of [...listeners]) listener(identity)
      await other.flush()
    }
    other.stop()
  }
  const removal = (): StorageEvent =>
    new StorageEvent('storage', { key: SESSION_STORAGE_KEY, newValue: null })

  it.each([
    ['an idle end', 'idle'],
    ['a 401', 'expired'],
  ] as const)('says the session ended when another tab removes it after %s', async (_name, how) => {
    const storage = signedInStorage()
    const onLeave = vi.fn()
    render(<Probe client={fakeClient()} storage={storage} onLeave={onLeave} />)
    await waitFor(() => expect(body()).not.toBeNull())

    await endInAnotherTab(storage, how)
    window.dispatchEvent(removal())

    await waitFor(() => expect(body()).toBeNull())
    expect(onLeave).toHaveBeenCalledWith('/fr/connexion?ended=1')
  })

  it('goes back to the plain sign-in path when another tab removes it on a sign-out', async () => {
    const storage = signedInStorage()
    const onLeave = vi.fn()
    render(<Probe client={fakeClient()} storage={storage} onLeave={onLeave} />)
    await waitFor(() => expect(body()).not.toBeNull())

    await endInAnotherTab(storage, 'signed-out')
    window.dispatchEvent(removal())

    await waitFor(() => expect(body()).toBeNull())
    expect(onLeave).toHaveBeenCalledWith('/fr/connexion')
    expect(onLeave).not.toHaveBeenCalledWith('/fr/connexion?ended=1')
  })

  it('says so on a restore that finds another tab ended the session, but not after a sign-out', async () => {
    const ended = signedInStorage()
    const leftEnded = vi.fn()
    render(<Probe client={fakeClient()} storage={ended} onLeave={leftEnded} />)
    await waitFor(() => expect(body()).not.toBeNull())
    await endInAnotherTab(ended, 'idle')
    window.dispatchEvent(pageshow(true))
    await waitFor(() => expect(leftEnded).toHaveBeenCalledWith('/fr/connexion?ended=1'))
    cleanup()

    const signedOut = signedInStorage()
    const leftSignedOut = vi.fn()
    render(<Probe client={fakeClient()} storage={signedOut} onLeave={leftSignedOut} />)
    await waitFor(() => expect(body()).not.toBeNull())
    await endInAnotherTab(signedOut, 'signed-out')
    window.dispatchEvent(pageshow(true))
    await waitFor(() => expect(leftSignedOut).toHaveBeenCalledWith('/fr/connexion'))
  })

  const OTHER_UUID = '9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d'
  const otherEntry = JSON.stringify({ ...identity, uuid: OTHER_UUID })

  it('hides a restored page when another student\'s live session is stored', async () => {
    const storage = signedInStorage()
    const onLeave = vi.fn()
    render(<Probe client={fakeClient()} storage={storage} onLeave={onLeave} />)
    await waitFor(() => expect(body()).not.toBeNull())

    storage.setItem(SESSION_STORAGE_KEY, otherEntry)
    window.dispatchEvent(pageshow(true))

    await waitFor(() => expect(body()).toBeNull())
    expect(onLeave).toHaveBeenCalledWith('/fr/connexion')
  })

  it('ends the screen on a removal even when another student has signed in by the time it runs', async () => {
    const storage = signedInStorage()
    const onLeave = vi.fn()
    render(<Probe client={fakeClient()} storage={storage} onLeave={onLeave} />)
    await waitFor(() => expect(body()).not.toBeNull())

    // The removal event is handled late: storage already holds the next student's entry.
    storage.setItem(SESSION_STORAGE_KEY, otherEntry)
    window.dispatchEvent(new StorageEvent('storage', { key: SESSION_STORAGE_KEY, newValue: null }))

    await waitFor(() => expect(body()).toBeNull())
    expect(onLeave).toHaveBeenCalledWith('/fr/connexion')
  })

  it('ends the screen when another tab signs a different student in', async () => {
    const storage = signedInStorage()
    const onLeave = vi.fn()
    render(<Probe client={fakeClient()} storage={storage} onLeave={onLeave} />)
    await waitFor(() => expect(body()).not.toBeNull())

    storage.setItem(SESSION_STORAGE_KEY, otherEntry)
    window.dispatchEvent(
      new StorageEvent('storage', { key: SESSION_STORAGE_KEY, newValue: otherEntry }),
    )

    await waitFor(() => expect(body()).toBeNull())
    expect(onLeave).toHaveBeenCalledWith('/fr/connexion')
  })

  it('ignores a storage change to another key, and one that leaves the session live', async () => {
    const storage = signedInStorage()
    const onLeave = vi.fn()
    render(<Probe client={fakeClient()} storage={storage} onLeave={onLeave} />)
    await waitFor(() => expect(body()).not.toBeNull())

    window.dispatchEvent(new StorageEvent('storage', { key: 'unrelated' }))
    window.dispatchEvent(new StorageEvent('storage', { key: SESSION_STORAGE_KEY, newValue: liveEntry }))
    await Promise.resolve()

    expect(body()).not.toBeNull()
    expect(onLeave).not.toHaveBeenCalled()
  })

  it('does nothing on pageshow when storage cannot be read', async () => {
    const blocked: StorageLike = {
      getItem: () => {
        throw new DOMException('blocked', 'SecurityError')
      },
      setItem: () => undefined,
      removeItem: () => undefined,
    }
    const onLeave = vi.fn()
    render(<Probe client={fakeClient()} storage={blocked} onLeave={onLeave} />)
    await waitFor(() => expect(body()).not.toBeNull())

    window.dispatchEvent(pageshow(true))
    await Promise.resolve()

    expect(body()).not.toBeNull()
    expect(onLeave).not.toHaveBeenCalled()
  })

  it('follows the connection, so the screen can resolve Cached while offline', async () => {
    let online = true
    render(<Probe client={fakeClient()} isOnline={() => online} />)
    await waitFor(() => expect(screen.getByTestId('online').textContent).toBe('online'))

    online = false
    window.dispatchEvent(new Event('offline'))
    await waitFor(() => expect(screen.getByTestId('online').textContent).toBe('offline'))

    online = true
    window.dispatchEvent(new Event('online'))
    await waitFor(() => expect(screen.getByTestId('online').textContent).toBe('online'))
  })

  it('keeps the gate’s offline notice when the screen opens offline with a session', async () => {
    const client = fakeClient()
    render(<Probe client={client} isOnline={() => false} />)

    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(messages.fr.cgu.offline))
    expect(body()).toBeNull()
    expect(client.getStudent).not.toHaveBeenCalled()
  })

  it('opens the screen offline when the saved copy shows the terms were accepted', async () => {
    const client = fakeClient()
    const cachedStudent = vi.fn(async () => student(true))
    render(<Probe client={client} isOnline={() => false} cachedStudent={cachedStudent} />)

    await waitFor(() => expect(body()).not.toBeNull())
    expect(screen.queryByText(messages.fr.cgu.offline)).toBeNull()
    expect(screen.getByTestId('online').textContent).toBe('offline')
    expect(screen.getByTestId('student').textContent).toBe('BENTALEB')
    expect(client.getStudent).not.toHaveBeenCalled()
  })

  it('shows Error with a retry, never a redirect, when blocked storage makes restore throw', async () => {
    const restore = vi
      .fn<() => Promise<SessionIdentity | null>>()
      .mockRejectedValueOnce(new DOMException('blocked', 'SecurityError'))
      .mockResolvedValue(identity)
    const onLeave = vi.fn()
    render(<Probe client={fakeClient({ restore })} onLeave={onLeave} />)

    await waitFor(() => expect(screen.getByRole('main').getAttribute('data-state')).toBe('error'))
    expect(onLeave).not.toHaveBeenCalled()
    expect(body()).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: messages.fr.state.retry }))
    await waitFor(() => expect(body()).not.toBeNull())
  })

  it('lets a screen that reads only its persisted copy render when the store cannot answer', async () => {
    const unreadable = vi.fn((_boot: unknown) => <p data-testid="unreadable">copy</p>)
    const client = fakeClient({
      restore: vi.fn(async () => {
        throw new DOMException('blocked', 'SecurityError')
      }),
    })
    render(<Probe client={client} gateClient={null} options={{ unreadable }} />)

    await waitFor(() => expect(screen.queryByTestId('unreadable')).not.toBeNull())
    expect(unreadable.mock.calls.at(-1)?.[0]).toMatchObject({ identity: null, client })
  })

  it('signs out through the one page session it mounted', async () => {
    const client = fakeClient()
    const onLeave = vi.fn()
    const logout = vi.fn(async () => new Response(null, { status: 204 }))
    const seen = vi.fn()
    render(<Probe client={client} onLeave={onLeave} logout={logout} seen={seen} />)
    await waitFor(() => expect(body()).not.toBeNull())

    const boot = seen.mock.calls.at(-1)?.[0] as Boot<ScreenClient>
    await boot.signOut()

    expect(client.endSession).toHaveBeenCalledTimes(1)
    expect(logout).toHaveBeenCalledTimes(1)
    expect(onLeave).toHaveBeenCalledWith('/fr/connexion')
    expect(body()).toBeNull()
  })
})
