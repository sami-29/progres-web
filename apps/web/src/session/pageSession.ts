import {
  browserSessionStore,
  type ProgresClient,
  type StorageLike,
} from '@progres/client'
import { useEffect, useRef } from 'preact/hooks'
import { browserStorage } from './browserStorage'
import { watchIdle } from './idle'
import {
  NO_STORAGE,
  browserSessionData,
  clearPersistedQueryCache,
  proxyLogout,
  signInPathFor,
  startWebSession,
  type SessionChannelFactory,
  type WebSession,
  type WebSessionOptions,
} from './webSession'

/**
 * The slice of a screen's client that can end a session. Injected test doubles without it are
 * left alone: a screen that never had a session cannot redirect on a 401 it could not receive.
 */
export interface PageSessionClient {
  onSessionEnded: ProgresClient['onSessionEnded']
  endSession?: ProgresClient['endSession']
}

const isPageSessionClient = (value: unknown): value is PageSessionClient =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as { readonly onSessionEnded?: unknown }).onSessionEnded === 'function'

export interface PageSessionOptions {
  /** The locale's sign-in path; the only destination a session end ever uses. */
  readonly signIn: string
  /** The screen's own navigation seam; the browser navigates when it is absent. */
  readonly onLeave?: (href: string) => void
  readonly logout?: () => Promise<unknown>
  readonly channelFactory?: SessionChannelFactory | null
  /** Injected in tests; the browser's `localStorage` otherwise. */
  readonly storage?: StorageLike | null
  /** Injected in tests; the page's persisted query cache otherwise. */
  readonly clearCache?: () => Promise<void> | void
  /** Called once, at once, when the session starts ending: the page hides student data. */
  readonly onEnding?: WebSessionOptions['onEnding']
  /** Where student input and page restores are heard; the window otherwise. Injected in tests. */
  readonly activityEvents?: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>
}

const leaveTo = (href: string): void => window.location.assign(href)

/**
 * The one wiring every screen with a client shares: a 401, an expiry, thirty idle minutes or a
 * logout ends the client session, wipes this tab (cache, identity, year selection), tells the
 * other tabs and returns to sign in (ADR 0003, ADR 0004). Profil used to be the only caller; a
 * 401 on any other screen just rendered Cached or Error and left the tab looking signed in.
 */
export function startPageSession(
  client: PageSessionClient,
  options: PageSessionOptions,
): WebSession {
  const leave = options.onLeave ?? leaveTo
  const storage = options.storage === undefined ? browserStorage() : options.storage
  const store = browserSessionStore(storage ?? NO_STORAGE)
  const source = {
    onSessionEnded: (listener: Parameters<ProgresClient['onSessionEnded']>[0]) => {
      try {
        return client.onSessionEnded(listener)
      } catch {
        // A screen double whose every method throws must still render; it simply has no end.
        return () => undefined
      }
    },
    ...(client.endSession === undefined
      ? {}
      : { endSession: () => client.endSession?.() ?? Promise.resolve() }),
  }
  let stopIdle: () => void = () => undefined
  const session = startWebSession({
    client: source,
    data: browserSessionData(options.clearCache ?? clearPersistedQueryCache, store, storage),
    redirect: (reason) => leave(signInPathFor(options.signIn, reason)),
    logout: options.logout ?? proxyLogout(),
    ...(options.channelFactory === undefined
      ? {}
      : { channelFactory: options.channelFactory }),
    storage,
    onEnding: (reason) => {
      // Whatever ended it, input on this page no longer keeps anything alive.
      stopIdle()
      options.onEnding?.(reason)
    },
  })
  const events = options.activityEvents ?? (typeof window === 'undefined' ? null : window)
  if (storage !== null && events !== null) {
    stopIdle = watchIdle({ storage, onIdle: () => void session.endIdle(), events })
  }
  return {
    ...session,
    stop: () => {
      stopIdle()
      session.stop()
    },
  }
}

/**
 * Mounts one page session for a screen's client and stops it on unmount. The returned ref is
 * the live session, so Profil's sign-out button can use the same one instead of a second
 * session that would announce the end twice.
 */
export function usePageSession(
  client: unknown,
  options: PageSessionOptions,
): { readonly current: WebSession | null } {
  const session = useRef<WebSession | null>(null)
  const latest = useRef(options)
  latest.current = options
  const source = isPageSessionClient(client) ? client : null

  useEffect(() => {
    if (source === null) return
    let started: WebSession
    try {
      started = startPageSession(source, latest.current)
    } catch {
      return
    }
    session.current = started
    return () => {
      started.stop()
      if (session.current === started) session.current = null
    }
  }, [source])

  return session
}
