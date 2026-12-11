/** @vitest-environment happy-dom */
import {
  SESSION_IDLE_LIMIT_MS,
  SESSION_STORAGE_KEY,
  asStudentUuid,
  type SessionIdentity,
  type StorageLike,
} from '@progres/client'
import { YEAR_SELECTION_STORAGE_KEY } from '@progres/hooks/selection'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ACTIVITY_EVENTS,
  LAST_ACTIVITY_KEY,
  RECHECK_INTERVAL_MS,
  STAY_SIGNED_IN,
  activityIsRecent,
} from './idle'
import { startPageSession, type PageSessionClient } from './pageSession'
import { REMEMBERED_MATRICULE_KEY } from './rememberedMatricule'
import { blockedStorage, memoryStorage } from './storage.fixtures'
import {
  LOGOUT_PENDING_KEY,
  SESSION_CHANNEL_NAME,
  dropEndedSession,
  storedSessionState,
  type StoredSessionState,
  type SessionChannel,
  type SessionChannelFactory,
} from './webSession'

const NOW = 1_800_000_000_000
const MINUTE = 60_000

const identity: SessionIdentity = {
  uuid: asStudentUuid('3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a'),
  individualId: 1,
  establishmentId: 2,
  userId: 3,
  userName: 'Student',
  expiresAt: null,
}

describe('the idle rule', () => {
  it('is thirty minutes', () => {
    expect(SESSION_IDLE_LIMIT_MS).toBe(1_800_000)
  })

  it('keeps activity one millisecond inside the limit and ends it at the limit', () => {
    expect(activityIsRecent(String(NOW - 30 * MINUTE + 1), NOW)).toBe(true)
    expect(activityIsRecent(String(NOW - 30 * MINUTE), NOW)).toBe(false)
    expect(activityIsRecent(String(NOW), NOW)).toBe(true)
  })

  it('never treats a kept session as idle', () => {
    expect(activityIsRecent(STAY_SIGNED_IN, NOW)).toBe(true)
    expect(activityIsRecent(STAY_SIGNED_IN, NOW + 7 * 24 * 60 * MINUTE)).toBe(true)
  })

  it.each([
    ['no recorded activity', null],
    ['an empty value', ''],
    ['a value that is not a time', 'soon'],
    ['a negative time', '-5'],
    ['a fractional time', '1.5'],
    ['a time far in the future', String(NOW + 30 * MINUTE)],
    ['a time a minute in the future', String(NOW + MINUTE)],
    ['a time twenty-nine minutes in the future', String(NOW + 29 * MINUTE)],
  ])('treats %s as idle', (_name, raw) => {
    expect(activityIsRecent(raw, NOW)).toBe(false)
  })

  it('tolerates a clock that stepped back by less than a minute', () => {
    expect(activityIsRecent(String(NOW + 1_000), NOW)).toBe(true)
    expect(activityIsRecent(String(NOW + MINUTE - 1), NOW)).toBe(true)
  })

  it('does not let a session that went idle come back when the clock is set back', () => {
    // Idle for 45 minutes, then the OS clock is moved back 20: the record is 25 minutes "ahead".
    const recorded = NOW
    const rewound = NOW - 20 * MINUTE
    expect(activityIsRecent(String(recorded), rewound)).toBe(false)
  })

  it('gives the same answer inlined from its own source, with no outer name', () => {
    const inlined = new Function(`return (${String(activityIsRecent)})`)() as typeof activityIsRecent
    expect(inlined(String(NOW - 30 * MINUTE + 1), NOW)).toBe(true)
    expect(inlined(String(NOW - 30 * MINUTE), NOW)).toBe(false)
    expect(inlined(null, NOW)).toBe(false)
    expect(inlined(String(NOW + MINUTE), NOW)).toBe(false)
  })
})

/** One tab's channel on a shared hub: a message reaches every other tab, never its sender. */
const hub = () => {
  const posted: unknown[] = []
  const channels = new Set<Set<(event: MessageEvent<unknown>) => void>>()
  const factory: SessionChannelFactory = (name) => {
    expect(name).toBe(SESSION_CHANNEL_NAME)
    const listeners = new Set<(event: MessageEvent<unknown>) => void>()
    channels.add(listeners)
    const channel: SessionChannel = {
      postMessage: (message) => {
        posted.push(message)
        for (const peer of channels) {
          if (peer === listeners) continue
          for (const listener of [...peer]) listener({ data: message } as MessageEvent<unknown>)
        }
      },
      addEventListener: (_type, listener) => listeners.add(listener),
      removeEventListener: (_type, listener) => listeners.delete(listener),
      close: () => {
        listeners.clear()
        channels.delete(listeners)
      },
    }
    return channel
  }
  return { posted, factory }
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
  const expire = (): void => {
    for (const listener of [...listeners]) listener(identity)
  }
  return { client, expire }
}

/** A tab: its own window events, its own client, the shared storage and channel hub. */
const tab = (
  storage: ReturnType<typeof memoryStorage>,
  channels: ReturnType<typeof hub>,
  logout = vi.fn(async () => new Response(null, { status: 204 })),
) => {
  const events = new EventTarget()
  const onLeave = vi.fn()
  const onEnding = vi.fn()
  const { client, expire } = fakeClient()
  const session = startPageSession(client, {
    signIn: '/fr/connexion',
    onLeave,
    onEnding,
    logout,
    channelFactory: channels.factory,
    storage,
    clearCache: vi.fn(async () => undefined),
    activityEvents: events,
  })
  const act = (type = 'pointerdown'): void => {
    events.dispatchEvent(new Event(type))
  }
  return { session, client, expire, logout, onLeave, onEnding, act, events }
}

const signedIn = (lastActivity: number = NOW) => {
  const storage = memoryStorage()
  storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(identity))
  storage.setItem(LAST_ACTIVITY_KEY, String(lastActivity))
  storage.setItem(
    YEAR_SELECTION_STORAGE_KEY,
    JSON.stringify({ uuid: identity.uuid, diaId: 12, yearCode: '2026-2027' }),
  )
  storage.setItem(REMEMBERED_MATRICULE_KEY, '2026123456')
  return storage
}

/** Lets the queued wipe, logout and redirect run to their end. */
const settle = async (): Promise<void> => {
  for (let step = 0; step < 20; step += 1) await Promise.resolve()
}

describe('a web session nobody uses', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    vi.setSystemTime(NOW)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('ends after thirty minutes through the session-ended path, logging out and keeping the matricule', async () => {
    const storage = signedIn()
    const channels = hub()
    const page = tab(storage, channels)

    await vi.advanceTimersByTimeAsync(30 * MINUTE - 1)
    expect(page.onEnding).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    await page.session.flush()

    expect(page.onEnding).toHaveBeenCalledWith('ended')
    expect(page.client.endSession).toHaveBeenCalledTimes(1)
    expect(storage.values.has(SESSION_STORAGE_KEY)).toBe(false)
    expect(storage.values.has(YEAR_SELECTION_STORAGE_KEY)).toBe(false)
    expect(page.logout).toHaveBeenCalledTimes(1)
    expect(storage.values.has(LOGOUT_PENDING_KEY)).toBe(false)
    expect(channels.posted).toEqual([{ type: 'session-ended' }])
    expect(page.onLeave).toHaveBeenCalledWith('/fr/connexion?ended=1')
    expect(storage.values.get(REMEMBERED_MATRICULE_KEY)).toBe('2026123456')
    // The old record must not vouch for whoever signs in next.
    expect(storage.values.has(LAST_ACTIVITY_KEY)).toBe(false)
    page.session.stop()
  })

  it('leaves a kept session alone however long nobody uses it, and input never turns it back into a time', async () => {
    const storage = signedIn()
    storage.setItem(LAST_ACTIVITY_KEY, STAY_SIGNED_IN)
    const page = tab(storage, hub())

    await vi.advanceTimersByTimeAsync(3 * 60 * MINUTE)
    page.act('pointerdown')
    await vi.advanceTimersByTimeAsync(10_000)

    expect(page.onEnding).not.toHaveBeenCalled()
    expect(storage.values.get(LAST_ACTIVITY_KEY)).toBe(STAY_SIGNED_IN)
    page.session.stop()
  })

  it('sets the logout marker before it removes the identity, so a navigation cannot orphan the cookie', async () => {
    const storage = signedIn(NOW - 30 * MINUTE)
    const markerWhenIdentityWent: (string | null)[] = []
    const removeItem = storage.removeItem
    storage.removeItem = (key) => {
      if (key === SESSION_STORAGE_KEY) markerWhenIdentityWent.push(storage.getItem(LOGOUT_PENDING_KEY))
      removeItem(key)
    }
    // The logout never answers: the page is gone before it could.
    const page = tab(storage, hub(), vi.fn(() => new Promise<Response>(() => undefined)))

    expect(storage.values.get(LOGOUT_PENDING_KEY)).toBe('1')
    await settle()
    expect(markerWhenIdentityWent).toEqual(['1'])
    page.session.stop()
  })

  it('tells the other tabs, which end without logging out again', async () => {
    const storage = signedIn()
    const channels = hub()
    const idle = tab(storage, channels)
    const other = tab(storage, channels)

    // Both tabs see the same idle storage, so the first to fire ends both.
    await vi.advanceTimersByTimeAsync(30 * MINUTE)
    await idle.session.flush()
    await other.session.flush()

    expect(idle.onLeave).toHaveBeenCalledWith('/fr/connexion?ended=1')
    expect(other.onLeave).toHaveBeenCalledWith('/fr/connexion?ended=1')
    expect(idle.logout.mock.calls.length + other.logout.mock.calls.length).toBe(1)
    idle.session.stop()
    other.session.stop()
  })

  it('stays alive in one tab while the student works in another', async () => {
    const storage = signedIn()
    const channels = hub()
    const reading = tab(storage, channels)
    const working = tab(storage, channels)

    await vi.advanceTimersByTimeAsync(20 * MINUTE)
    working.act('keydown')
    await vi.advanceTimersByTimeAsync(20 * MINUTE)

    expect(reading.onEnding).not.toHaveBeenCalled()
    expect(working.onEnding).not.toHaveBeenCalled()

    // Thirty minutes after the last keystroke, whichever tab's timer fires first ends both.
    await vi.advanceTimersByTimeAsync(10 * MINUTE)
    await reading.session.flush()
    await working.session.flush()
    expect(reading.onLeave).toHaveBeenCalledWith('/fr/connexion?ended=1')
    expect(working.onLeave).toHaveBeenCalledWith('/fr/connexion?ended=1')
    reading.session.stop()
    working.session.stop()
  })

  it('follows the shared record when another tab moved it, and ends thirty minutes after it', async () => {
    const storage = signedIn()
    const page = tab(storage, hub())

    // A tab this test does not drive records a keystroke.
    await vi.advanceTimersByTimeAsync(20 * MINUTE)
    storage.setItem(LAST_ACTIVITY_KEY, String(NOW + 20 * MINUTE))
    await vi.advanceTimersByTimeAsync(30 * MINUTE - 1)
    expect(page.onEnding).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    expect(page.onEnding).toHaveBeenCalledWith('ended')
    page.session.stop()
  })

  it('keeps the session for activity just before the limit, and ends it thirty minutes after that', async () => {
    const storage = signedIn()
    const page = tab(storage, hub())

    await vi.advanceTimersByTimeAsync(30 * MINUTE - 1)
    page.act('touchstart')
    await vi.advanceTimersByTimeAsync(30 * MINUTE - 1)
    expect(page.onEnding).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    expect(page.onEnding).toHaveBeenCalledWith('ended')
    page.session.stop()
  })

  it.each(['pointerdown', 'keydown', 'wheel', 'touchstart'])(
    'counts %s as activity',
    async (type) => {
      const storage = signedIn()
      const page = tab(storage, hub())

      await vi.advanceTimersByTimeAsync(10 * MINUTE)
      page.act(type)

      expect(storage.values.get(LAST_ACTIVITY_KEY)).toBe(String(NOW + 10 * MINUTE))
      page.session.stop()
    },
  )

  it('does not count scroll, which the page and the browser fire on their own', async () => {
    expect(ACTIVITY_EVENTS).not.toContain('scroll')
    const storage = signedIn()
    const page = tab(storage, hub())

    await vi.advanceTimersByTimeAsync(10 * MINUTE)
    page.act('scroll')
    await vi.advanceTimersByTimeAsync(10_000)

    expect(storage.values.get(LAST_ACTIVITY_KEY)).toBe(String(NOW))
    page.session.stop()
  })

  it('ends thirty minutes after the last input, even one the write throttle held back', async () => {
    const storage = signedIn()
    const page = tab(storage, hub())

    await vi.advanceTimersByTimeAsync(10 * MINUTE)
    page.act('pointerdown')
    await vi.advanceTimersByTimeAsync(4_000)
    page.act('keydown')
    const last = NOW + 10 * MINUTE + 4_000

    // Written by the end of the write interval, with the keystroke's own time.
    await vi.advanceTimersByTimeAsync(1_000)
    expect(storage.values.get(LAST_ACTIVITY_KEY)).toBe(String(last))

    await vi.advanceTimersByTimeAsync(last + 30 * MINUTE - 1 - Date.now())
    expect(page.onEnding).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(page.onEnding).toHaveBeenCalledWith('ended')
    page.session.stop()
  })

  it('never moves the shared record back when another tab recorded later input meanwhile', async () => {
    const storage = signedIn()
    const page = tab(storage, hub())

    await vi.advanceTimersByTimeAsync(10 * MINUTE)
    page.act('pointerdown')
    await vi.advanceTimersByTimeAsync(2_000)
    page.act('keydown')
    await vi.advanceTimersByTimeAsync(1_000)
    const later = String(NOW + 10 * MINUTE + 3_000)
    storage.setItem(LAST_ACTIVITY_KEY, later)

    await vi.advanceTimersByTimeAsync(5_000)
    expect(storage.values.get(LAST_ACTIVITY_KEY)).toBe(later)
    page.session.stop()
  })

  it('writes held-back input when the page is left before the write interval ends', async () => {
    const storage = signedIn()
    const page = tab(storage, hub())

    await vi.advanceTimersByTimeAsync(2_000)
    page.act('keydown')
    page.act('pagehide')

    expect(storage.values.get(LAST_ACTIVITY_KEY)).toBe(String(NOW + 2_000))
    page.session.stop()
  })

  it('ends a page left on screen through a sleep within the recheck interval, with no input', async () => {
    const storage = signedIn()
    const page = tab(storage, hub())

    // The device slept two hours; no event arrives on waking, only the timers resume.
    vi.setSystemTime(NOW + 2 * 60 * MINUTE)
    await vi.advanceTimersByTimeAsync(RECHECK_INTERVAL_MS)

    expect(RECHECK_INTERVAL_MS).toBeLessThanOrEqual(60_000)
    expect(page.onEnding).toHaveBeenCalledWith('ended')
    page.session.stop()
  })

  it('counts loading a page as activity', () => {
    const storage = signedIn(NOW - 10 * MINUTE)
    const page = tab(storage, hub())

    expect(storage.values.get(LAST_ACTIVITY_KEY)).toBe(String(NOW))
    expect(page.onEnding).not.toHaveBeenCalled()
    page.session.stop()
  })

  it('ends a page loaded after the limit at once, before it can show anything', async () => {
    const storage = signedIn(NOW - 30 * MINUTE)
    const page = tab(storage, hub())

    expect(page.onEnding).toHaveBeenCalledWith('ended')
    await page.session.flush()
    expect(storage.values.has(SESSION_STORAGE_KEY)).toBe(false)
    expect(page.logout).toHaveBeenCalledTimes(1)
    expect(page.onLeave).toHaveBeenCalledWith('/fr/connexion?ended=1')
    page.session.stop()
  })

  it('does not let a late touch revive a session whose timer was held back', async () => {
    const storage = signedIn()
    const page = tab(storage, hub())

    // The device slept: the clock moved on, but the timer has not fired yet.
    vi.setSystemTime(NOW + 2 * 60 * MINUTE)
    page.act('pointerdown')

    expect(page.onEnding).toHaveBeenCalledWith('ended')
    expect(storage.values.get(LAST_ACTIVITY_KEY)).not.toBe(String(NOW + 2 * 60 * MINUTE))
    page.session.stop()
  })

  it.each(['pageshow', 'focus', 'visibilitychange'])(
    'checks again on %s, the way a restored or woken tab comes back',
    (type) => {
      const storage = signedIn()
      const page = tab(storage, hub())

      vi.setSystemTime(NOW + 31 * MINUTE)
      page.act(type)

      expect(page.onEnding).toHaveBeenCalledWith('ended')
      page.session.stop()
    },
  )

  it('leaves the credential expiry to the client, as before: no logout call', async () => {
    const storage = signedIn()
    const page = tab(storage, hub())

    page.expire()
    await page.session.flush()

    expect(page.onLeave).toHaveBeenCalledWith('/fr/connexion?ended=1')
    expect(page.logout).not.toHaveBeenCalled()
    expect(storage.values.get(REMEMBERED_MATRICULE_KEY)).toBe('2026123456')
    page.session.stop()
  })

  it('keeps a failed logout for Connexion to retry', async () => {
    const storage = signedIn(NOW - 30 * MINUTE)
    const page = tab(
      storage,
      hub(),
      vi.fn(async () => new Response(null, { status: 502 })),
    )

    await page.session.flush()

    expect(storage.values.get(LOGOUT_PENDING_KEY)).toBe('1')
    expect(page.onLeave).toHaveBeenCalledWith('/fr/connexion?ended=1')
    page.session.stop()
  })

  it('has nothing to end when no identity is stored', async () => {
    const storage = memoryStorage()
    const page = tab(storage, hub())

    await vi.advanceTimersByTimeAsync(60 * MINUTE)
    page.act('pointerdown')

    expect(page.onEnding).not.toHaveBeenCalled()
    expect(storage.values.has(LAST_ACTIVITY_KEY)).toBe(false)
    page.session.stop()
  })

  it('leaves a session alone when storage cannot be read; the boot module decides', async () => {
    const onEnding = vi.fn()
    const session = startPageSession(fakeClient().client, {
      signIn: '/fr/connexion',
      onLeave: vi.fn(),
      onEnding,
      logout: vi.fn(async () => new Response(null, { status: 204 })),
      channelFactory: null,
      storage: blockedStorage(),
      clearCache: vi.fn(async () => undefined),
      activityEvents: new EventTarget(),
    })

    await vi.advanceTimersByTimeAsync(60 * MINUTE)

    expect(onEnding).not.toHaveBeenCalled()
    session.stop()
  })

  it('stops watching once the page session stops', async () => {
    const storage = signedIn()
    const page = tab(storage, hub())
    page.session.stop()

    await vi.advanceTimersByTimeAsync(60 * MINUTE)
    page.act('pointerdown')

    expect(page.onEnding).not.toHaveBeenCalled()
    expect(storage.values.get(LAST_ACTIVITY_KEY)).toBe(String(NOW))
  })

  it('stops recording activity once the session has ended another way', async () => {
    const storage = signedIn()
    const page = tab(storage, hub())
    page.expire()
    await page.session.flush()
    storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(identity))

    await vi.advanceTimersByTimeAsync(10 * MINUTE)
    page.act('pointerdown')

    // The end wiped the record with the identity, and nothing has written it since.
    expect(storage.values.has(LAST_ACTIVITY_KEY)).toBe(false)
    page.session.stop()
  })
})

describe('Connexion after an end no tab was open to run', () => {
  const seams = () => ({
    channels: hub(),
    clearCache: vi.fn(async () => undefined),
    logout: vi.fn(async () => new Response(null, { status: 204 })),
  })

  it('ends it through the shared wipe: cache, identity, record, selection, other tabs, cookie', async () => {
    const storage = signedIn(NOW - 30 * MINUTE)
    const { channels, clearCache, logout } = seams()

    expect(
      await dropEndedSession(storage, NOW, { channelFactory: channels.factory, clearCache, logout }),
    ).toBe(true)

    expect(clearCache).toHaveBeenCalledTimes(1)
    expect(storage.values.has(SESSION_STORAGE_KEY)).toBe(false)
    expect(storage.values.has(LAST_ACTIVITY_KEY)).toBe(false)
    expect(storage.values.has(YEAR_SELECTION_STORAGE_KEY)).toBe(false)
    expect(channels.posted).toEqual([{ type: 'session-ended' }])
    expect(logout).toHaveBeenCalledTimes(1)
    expect(storage.values.has(LOGOUT_PENDING_KEY)).toBe(false)
    expect(storage.values.get(REMEMBERED_MATRICULE_KEY)).toBe('2026123456')
  })

  it('keeps the marker for the logout retry when the proxy cannot be reached', async () => {
    const storage = signedIn(NOW - 30 * MINUTE)
    const { channels, clearCache } = seams()

    await dropEndedSession(storage, NOW, {
      channelFactory: channels.factory,
      clearCache,
      logout: vi.fn(async () => {
        throw new TypeError('offline')
      }),
    })

    expect(storage.values.has(SESSION_STORAGE_KEY)).toBe(false)
    expect(storage.values.get(LOGOUT_PENDING_KEY)).toBe('1')
  })

  it('leaves a session still in use in another tab alone', async () => {
    const storage = signedIn(NOW - 29 * MINUTE)
    const { channels, clearCache, logout } = seams()

    expect(
      await dropEndedSession(storage, NOW, { channelFactory: channels.factory, clearCache, logout }),
    ).toBe(false)

    expect(storage.values.has(SESSION_STORAGE_KEY)).toBe(true)
    expect(storage.values.has(LOGOUT_PENDING_KEY)).toBe(false)
    expect(clearCache).not.toHaveBeenCalled()
    expect(channels.posted).toEqual([])
    expect(logout).not.toHaveBeenCalled()
  })

  it('wipes an identity past its expiry, with its cache, and makes no logout call', async () => {
    const storage = signedIn(NOW)
    storage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ ...identity, expiresAt: NOW - MINUTE }))
    const { channels, clearCache, logout } = seams()
    const end = () =>
      dropEndedSession(storage, NOW, { channelFactory: channels.factory, clearCache, logout })

    expect(await end()).toBe(true)

    expect(clearCache).toHaveBeenCalledTimes(1)
    expect(storage.values.has(SESSION_STORAGE_KEY)).toBe(false)
    expect(storage.values.has(LAST_ACTIVITY_KEY)).toBe(false)
    expect(storage.values.has(YEAR_SELECTION_STORAGE_KEY)).toBe(false)
    expect(channels.posted).toEqual([{ type: 'session-ended' }])
    // The proxy cleared the cookie with the Credential's expiry, as after a 401.
    expect(logout).not.toHaveBeenCalled()
    expect(storage.values.has(LOGOUT_PENDING_KEY)).toBe(false)
    expect(storage.values.get(REMEMBERED_MATRICULE_KEY)).toBe('2026123456')
    // Nothing is left to announce on the next visit.
    expect(await end()).toBe(false)
  })

  it('leaves an entry that is not an identity alone: it is no evidence of a session', async () => {
    const storage = memoryStorage()
    storage.setItem(SESSION_STORAGE_KEY, '{}')
    const { channels, clearCache, logout } = seams()

    expect(
      await dropEndedSession(storage, NOW, { channelFactory: channels.factory, clearCache, logout }),
    ).toBe(false)
    expect(clearCache).not.toHaveBeenCalled()
    expect(channels.posted).toEqual([])
  })

  it('does nothing without a stored identity, or without storage', async () => {
    const storage = memoryStorage()
    expect(await dropEndedSession(storage, NOW)).toBe(false)
    expect(storage.values.size).toBe(0)
    expect(await dropEndedSession(null, NOW)).toBe(false)
    expect(await dropEndedSession(blockedStorage(), NOW)).toBe(false)
  })
})

describe('what Connexion finds stored', () => {
  const stored = (entry: string | null, lastActivity: number | null = NOW) => {
    const storage = memoryStorage()
    if (entry !== null) storage.setItem(SESSION_STORAGE_KEY, entry)
    if (lastActivity !== null) storage.setItem(LAST_ACTIVITY_KEY, String(lastActivity))
    return storage
  }
  const live = JSON.stringify(identity)

  const cases: ReadonlyArray<readonly [string, StoredSessionState, () => StorageLike | null]> = [
    ['nothing', 'missing', () => stored(null)],
    ['no storage at all', 'missing', () => null],
    ['blocked storage', 'missing', blockedStorage],
    ['an entry that is not JSON', 'invalid', () => stored('{')],
    ['an object that is not an identity', 'invalid', () => stored('{}')],
    ['a malformed uuid', 'invalid', () => stored(JSON.stringify({ ...identity, uuid: 'x' }))],
    [
      'an identity past its expiry',
      'expired',
      () => stored(JSON.stringify({ ...identity, expiresAt: NOW - MINUTE })),
    ],
    ['an identity nobody used for thirty minutes', 'idle', () => stored(live, NOW - 30 * MINUTE)],
    ['an identity with no activity record', 'idle', () => stored(live, null)],
    ['an identity in use', 'active', () => stored(live, NOW - 29 * MINUTE)],
  ]

  it.each(cases)('reads %s as %s', (_name, state, storage) => {
    expect(storedSessionState(storage(), NOW)).toBe(state)
  })
})

