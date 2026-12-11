import {
  SESSION_STORAGE_KEY,
  browserSessionStore,
  parseStoredIdentity,
  sessionIsLive,
  type FetchLike,
  type ProgresClient,
  type SessionStore,
  type StorageLike,
} from '@progres/client'
import { YEAR_SELECTION_STORAGE_KEY } from '@progres/hooks/selection'
import { browserStorage } from './browserStorage'
import { clearDemoMode } from './demoFlag'
import { LAST_ACTIVITY_KEY, activityIsRecent } from './idle'
import { forgetRememberedMatricule } from './rememberedMatricule'

/** The channel every tab of the web client listens on (ADR 0004). */
export const SESSION_CHANNEL_NAME = 'progres-session'

/** The proxy's own route: it clears the HttpOnly cookie the page cannot touch. */
export const LOGOUT_PATH = '/api/session/logout'

/**
 * A failed logout leaves a live HttpOnly cookie the page cannot remove. The marker makes the
 * next page load able to retry the one request that can, instead of silently staying signed in.
 */
export const LOGOUT_PENDING_KEY = 'progres.logout-pending'

/**
 * How the last session on this origin ended, `signed-out` or `ended`, for a tab that hears of the
 * end only through the identity's removal (a storage event, a restore from the cache): the
 * broadcast that says the same can arrive after it. Written before anything removes the identity,
 * and left out of the wipe, since it names no student.
 */
export const SESSION_END_KEY = 'progres.session-end'

/** What `SESSION_END_KEY` says; anything but a recorded `ended` reads as a sign-out (ADR 0008). */
export function lastEndReason(storage: StorageLike | null): 'signed-out' | 'ended' {
  try {
    return storage?.getItem(SESSION_END_KEY) === 'ended' ? 'ended' : 'signed-out'
  } catch {
    return 'signed-out'
  }
}

export interface SessionChannelMessage {
  readonly type: 'session-ended'
  /** Set when the student signed out on purpose, so the other tabs do not say the session ended. */
  readonly signedOut?: true
}

/**
 * The `BroadcastChannel` slice a session needs, so tests can supply their own hub.
 * A browser without `BroadcastChannel` gets `null`: this tab still ends locally, and the other
 * tabs are wiped only by their own 401 (the proxy clears the cookie on every 401).
 */
export interface SessionChannel {
  postMessage(message: SessionChannelMessage): void
  addEventListener(type: 'message', listener: (event: MessageEvent<unknown>) => void): void
  removeEventListener(type: 'message', listener: (event: MessageEvent<unknown>) => void): void
  close(): void
}

export type SessionChannelFactory = (name: string) => SessionChannel | null

/** Why the student is being sent back to sign in. */
export type SessionEndReason = 'ended' | 'signed-out' | 'remote'

/** What ended a session; `finish` derives every cleanup step from it. */
type SessionEndCause = 'expired' | 'remote' | 'remote-signed-out' | 'idle' | 'signed-out'

/**
 * What a page puts after the sign-in path when the session ended without the student signing
 * out, so Connexion can say so (ADR 0008). A plain sign-out and a first visit carry nothing.
 */
export const SESSION_ENDED_PARAM = 'ended'

/** The sign-in path a page sends the student to for `reason`; only a sign-out leaves it plain. */
export const signInPathFor = (signIn: string, reason: SessionEndReason): string =>
  reason === 'signed-out' ? signIn : `${signIn}?${SESSION_ENDED_PARAM}=1`

/** What a session leaves behind on this origin: the query cache and the stored identity. */
export interface SessionData {
  /** The QueryClient and its persisted copy; the query layer owns this (ADR 0004). */
  clearCache(): Promise<void> | void
  /**
   * The session identity, and the activity record that vouched for it, so an old record can never
   * keep a later identity alive. Identity only on web, never the Credential (ADR 0003).
   */
  clearIdentity(): Promise<void> | void
  /**
   * The persisted year choice. Its `uuid` and `diaId` name the student who just left, so it
   * belongs to the same wipe as the identity (ADR 0004).
   */
  clearSelection?(): Promise<void> | void
}

export interface WebSessionOptions {
  /** `endSession` is optional so an injected screen double still gets redirect and broadcast. */
  readonly client: Pick<ProgresClient, 'onSessionEnded'> &
    Partial<Pick<ProgresClient, 'endSession'>>
  readonly data: SessionData
  /**
   * Sends the student to the sign-in screen. The shell passes a fixed locale path
   * (`/<locale>/connexion`), never the current URL, whatever screen the tab was on.
   */
  readonly redirect: (reason: SessionEndReason) => void
  /** `POST /api/session/logout`; a failure still removes every local copy. */
  readonly logout?: () => Promise<unknown>
  /** Omitted uses the browser's channel; `null` leaves this tab only. */
  readonly channelFactory?: SessionChannelFactory | null
  /**
   * The store for the logout-retry marker and the remembered matricule a sign-out erases; tests
   * inject their own.
   */
  readonly storage?: StorageLike | null
  /**
   * Called once, synchronously, the moment an end starts and before the wipe: the page hides
   * the student's data at once instead of showing it until the redirect lands.
   */
  readonly onEnding?: (reason: SessionEndReason) => void
}

export interface WebSession {
  /** A deliberate logout: wipe now, clear the cookie, then return to sign in. */
  signOut(): Promise<void>
  /**
   * Nobody has used the session for the idle limit (web only, ADR 0003). It ends the way a 401
   * does, remembered matricule kept, and also asks the proxy to drop its cookie: unlike after a
   * 401, the Credential in it is still valid.
   */
  endIdle(): Promise<void>
  /**
   * The stored identity passed its expiry with no client running to report it (Connexion). It
   * ends exactly as a 401 does: no logout call, since the Credential in the cookie expired too.
   */
  endExpired(): Promise<void>
  /** Resolves once a wipe started by a session end has finished. */
  flush(): Promise<void>
  stop(): void
}

/**
 * The page's persisted query cache, loaded only when a session ends, so a page without the
 * query cache (Connexion, the CGU gate) never downloads it or IndexedDB just to wipe them.
 */
export const clearPersistedQueryCache = async (): Promise<void> => {
  const { clearWebQueryCache } = await import('./queryCache')
  await clearWebQueryCache()
}

/** Stands in for blocked storage, so a session still ends and redirects without one. */
export const NO_STORAGE: StorageLike = {
  getItem: () => null,
  setItem: () => undefined,
  removeItem: () => undefined,
}

/**
 * The browser store is the identity in `localStorage`; the cache comes from the query layer,
 * and the year selection is the third thing a student leaves behind on a shared machine.
 */
export function browserSessionData(
  clearCache: SessionData['clearCache'],
  store: SessionStore = browserSessionStore(),
  storage: StorageLike | null = browserStorage(),
): SessionData {
  return {
    clearCache,
    clearIdentity: async () => {
      try {
        storage?.removeItem(LAST_ACTIVITY_KEY)
      } catch {
        // The identity below is what matters; without it the record vouches for nothing.
      }
      clearDemoMode(storage)
      await store.clear()
    },
    clearSelection: () => {
      storage?.removeItem(YEAR_SELECTION_STORAGE_KEY)
    },
  }
}

/** The proxy clears the cookie; the page cannot read or remove it itself. */
export function proxyLogout(fetchLike: FetchLike = globalThis.fetch): () => Promise<Response> {
  return () => fetchLike(LOGOUT_PATH, { method: 'POST', credentials: 'same-origin' })
}

/** A logout that answered but not with a 2xx did not clear the cookie either. */
const logoutSucceeded = (result: unknown): boolean =>
  !(result instanceof Response) || result.ok

/**
 * Runs a logout the previous page could not deliver, once the app is reachable again. The
 * flag is only written when a logout failed, so a normal page load never posts anything.
 */
export async function resumePendingLogout(
  fetchLike: FetchLike = globalThis.fetch,
  storage: StorageLike | null = browserStorage(),
): Promise<boolean> {
  if (storage === null) return false
  let pending = false
  try {
    pending = storage.getItem(LOGOUT_PENDING_KEY) !== null
  } catch {
    return false
  }
  if (!pending) return false
  try {
    const response = await proxyLogout(fetchLike)()
    if (!response.ok) return false
    storage.removeItem(LOGOUT_PENDING_KEY)
    return true
  } catch {
    return false
  }
}

const browserChannel: SessionChannelFactory = (name) =>
  typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(name)

const isSessionEnded = (value: unknown): value is SessionChannelMessage =>
  typeof value === 'object' &&
  value !== null &&
  (value as { readonly type?: unknown }).type === 'session-ended'

/**
 * Wires the three ways a web session ends — MESRS rejects it, it expires, the student logs out —
 * to one client end, one wipe and one redirect, and tells every other tab to do the same.
 *
 * A tab that receives the message ends its own client session and wipes without announcing it
 * again, so a late answer cannot land in the cleared cache. A session ends at most once however
 * many requests fail together (ADR 0003, ADR 0004).
 */
export function startWebSession(options: WebSessionOptions): WebSession {
  const factory = options.channelFactory === undefined ? browserChannel : options.channelFactory
  const channel = factory === null ? null : factory(SESSION_CHANNEL_NAME)
  const storage = options.storage === undefined ? browserStorage() : options.storage

  const markLogoutPending = (): void => {
    try {
      storage?.setItem(LOGOUT_PENDING_KEY, '1')
    } catch {
      // A blocked store still lets the request through; only the retry marker is lost.
    }
  }

  const recordEnd = (reason: 'signed-out' | 'ended'): void => {
    try {
      storage?.setItem(SESSION_END_KEY, reason)
    } catch {
      // The other tabs then read the end as a sign-out: they go back without the message.
    }
  }

  const clearLogoutPending = (): void => {
    try {
      storage?.removeItem(LOGOUT_PENDING_KEY)
    } catch {
      // Nothing else can be done; the next successful logout rewrites the same flag.
    }
  }

  let ended = false
  let stopped = false
  let pending: Promise<void> = Promise.resolve()

  /** One finishing task at a time; a failure in one must not cancel the next. */
  const queue = (task: () => Promise<void>): void => {
    pending = pending.then(task).catch(() => undefined)
  }

  /** One retry, then the redirect still happens: the store may be momentarily unavailable. */
  const clear = async (task: () => Promise<void> | void): Promise<void> => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await task()
        return
      } catch {
        // Try once more; the caller cannot do more than keep the student signed out.
      }
    }
  }

  const endClientSession = async (): Promise<void> => {
    try {
      await options.client.endSession?.()
    } catch {
      // A broken store must not stop the wipe or the redirect.
    }
  }

  const wipe = async (): Promise<void> => {
    await Promise.all([
      clear(() => options.data.clearCache()),
      clear(() => options.data.clearIdentity()),
      clear(() => options.data.clearSelection?.()),
    ])
  }

  const announce = (cause: SessionEndCause): void => {
    channel?.postMessage(
      cause === 'signed-out' ? { type: 'session-ended', signedOut: true } : { type: 'session-ended' },
    )
  }

  /** The page's own hook must not stop the wipe or the redirect that follow it. */
  const notifyEnding = (reason: SessionEndReason): void => {
    try {
      if (!stopped) options.onEnding?.(reason)
    } catch {
      // The data is still wiped and the student still sent back to sign in.
    }
  }

  /** Asks the proxy to clear the cookie; on failure the marker set first stays for Connexion. */
  const requestLogout = async (): Promise<void> => {
    try {
      if (options.logout !== undefined) {
        const result = await options.logout()
        if (logoutSucceeded(result)) clearLogoutPending()
      }
    } catch {
      // The local wipe stands; the marker lets the sign-in page retry the cookie clear.
    }
  }

  /**
   * Ends the session once, whatever asked first. Each cause decides the rest:
   * - `expired`: the client reported a 401 or an expiry. It has already ended its own session,
   *   and the proxy already cleared the cookie, so there is no logout call.
   * - `remote`: another tab ended it and already told everyone and logged out.
   * - `remote-signed-out`: as `remote`, and the student chose it, so this tab goes back to sign
   *   in without saying the session ended.
   * - `idle`: thirty minutes without activity. The Credential in the cookie is still valid, so
   *   the proxy is asked to drop it.
   * - `signed-out`: the student asked. As `idle`, and the remembered matricule goes too; every
   *   other end keeps it, since that is when Connexion offers it again.
   *
   * An end that starts here records its reason before anything removes the identity, so a tab
   * that only sees the removal picks the same sign-in path. A logout end sets the retry marker
   * before that too, so a navigation
   * that cuts the end short leaves either the identity (Connexion drops it) or the marker
   * (Connexion retries the logout), never a live cookie with neither. The client session ends
   * first, so in-flight requests are aborted and a late answer cannot be treated as data; the
   * wipe comes before the round trip, so the student's data is gone even if the proxy is
   * unreachable.
   */
  const finish = (cause: SessionEndCause): Promise<void> => {
    if (ended) return pending
    ended = true
    const logout = cause === 'idle' || cause === 'signed-out'
    if (cause !== 'remote' && cause !== 'remote-signed-out') {
      recordEnd(cause === 'signed-out' ? 'signed-out' : 'ended')
    }
    if (logout && options.logout !== undefined) markLogoutPending()
    const reason: SessionEndReason =
      cause === 'remote'
        ? 'remote'
        : cause === 'signed-out' || cause === 'remote-signed-out'
          ? 'signed-out'
          : 'ended'
    notifyEnding(reason)
    queue(async () => {
      if (cause !== 'expired') await endClientSession()
      if (cause === 'signed-out') forgetRememberedMatricule(storage)
      await wipe()
      try {
        if (cause !== 'remote' && cause !== 'remote-signed-out') announce(cause)
      } catch {
        // A closed BroadcastChannel throws; the student still goes back to sign in.
      }
      if (logout) await requestLogout()
      if (!stopped) options.redirect(reason)
    })
    return pending
  }

  const onMessage = (event: MessageEvent<unknown>): void => {
    if (isSessionEnded(event.data)) {
      void finish(event.data.signedOut === true ? 'remote-signed-out' : 'remote')
    }
  }

  const unsubscribe = options.client.onSessionEnded(() => {
    void finish('expired')
  })

  channel?.addEventListener('message', onMessage)

  const signOut = async (): Promise<void> => {
    if (ended) {
      // A 401 or another tab got there first, and that wipe keeps the remembered matricule. The
      // student still asked to sign out, so it goes now; the end already under way does the rest.
      forgetRememberedMatricule(storage)
      return pending
    }
    return finish('signed-out')
  }

  return {
    signOut,
    endIdle: () => finish('idle'),
    endExpired: () => finish('expired'),
    flush: () => pending,
    stop: () => {
      if (stopped) return
      stopped = true
      unsubscribe()
      channel?.removeEventListener('message', onMessage)
      channel?.close()
    },
  }
}

/** The seams a page with no page session of its own (Connexion) ends a session through. */
export interface StoredSessionEndOptions {
  /** `idle` unless given: an identity past its expiry ends as a 401 does, with no logout. */
  readonly cause?: 'idle' | 'expired'
  /** The client that holds the session, when the page has one; it aborts what is in flight. */
  readonly client?: Partial<Pick<ProgresClient, 'endSession'>>
  /** Injected in tests; the persisted query cache otherwise. */
  readonly clearCache?: SessionData['clearCache']
  readonly channelFactory?: SessionChannelFactory | null
  /** Injected in tests; the proxy's logout route otherwise. */
  readonly logout?: () => Promise<unknown>
}

/**
 * Ends the session stored on this origin the way an idle end does, from a page that has no page
 * session: the logout marker, the client end, the shared wipe (query cache, identity, activity
 * record, year selection), the message to the other tabs and the proxy logout. The remembered
 * matricule stays. Nothing navigates: the caller is already where the student belongs.
 */
export async function endStoredSession(
  storage: StorageLike | null,
  options: StoredSessionEndOptions = {},
): Promise<void> {
  const client = options.client
  const endSession = client?.endSession
  const session = startWebSession({
    client: {
      onSessionEnded: () => () => undefined,
      ...(endSession === undefined ? {} : { endSession: () => endSession.call(client) }),
    },
    data: browserSessionData(
      options.clearCache ?? clearPersistedQueryCache,
      browserSessionStore(storage ?? NO_STORAGE),
      storage,
    ),
    redirect: () => undefined,
    logout: options.logout ?? proxyLogout(),
    ...(options.channelFactory === undefined ? {} : { channelFactory: options.channelFactory }),
    storage,
  })
  try {
    await (options.cause === 'expired' ? session.endExpired() : session.endIdle())
  } finally {
    session.stop()
  }
}

/**
 * What Connexion finds stored, read once for both of its questions: is there a session to end,
 * and should it say one ended. `missing` covers blocked storage too; `invalid` is an entry that
 * is not an identity (corrupt, or `{}`), which is no evidence that anyone signed in.
 */
export type StoredSessionState = 'missing' | 'invalid' | 'expired' | 'idle' | 'active'

export function storedSessionState(storage: StorageLike | null, nowMs: number): StoredSessionState {
  if (storage === null) return 'missing'
  try {
    const raw = storage.getItem(SESSION_STORAGE_KEY)
    if (raw === null) return 'missing'
    const value: unknown = JSON.parse(raw)
    if (parseStoredIdentity(value) === null) return 'invalid'
    if (!sessionIsLive(value, nowMs)) return 'expired'
    return activityIsRecent(storage.getItem(LAST_ACTIVITY_KEY), nowMs) ? 'active' : 'idle'
  } catch (error) {
    return error instanceof SyntaxError ? 'invalid' : 'missing'
  }
}

/** A stored session that ended while no tab was open to wipe it; Connexion says so. */
export const sessionEndedUnseen = (state: StoredSessionState): boolean =>
  state === 'expired' || state === 'idle'

/**
 * Connexion's half of an end no tab was open to run: the head script sent the student here
 * without wiping anything. A stored identity that is idle or past its expiry ends through
 * `endStoredSession`, so the cache goes with it (ADR 0004) and the other tabs hear of it. An idle
 * one still holds a valid Credential in the cookie, so the proxy is asked to drop it (or the
 * marker is left for `resumePendingLogout`); an expired one makes no logout call, as after a 401.
 * Returns whether it ended anything.
 */
export async function dropEndedSession(
  storage: StorageLike | null,
  nowMs: number,
  options: StoredSessionEndOptions = {},
): Promise<boolean> {
  const state = storedSessionState(storage, nowMs)
  if (!sessionEndedUnseen(state)) return false
  await endStoredSession(storage, { ...options, cause: state === 'expired' ? 'expired' : 'idle' })
  return true
}
