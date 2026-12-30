import {
  SESSION_STORAGE_KEY,
  cookieAuth,
  createProgresClient,
  parseStoredIdentity,
  sessionIsLive,
  type SessionIdentity,
  type StorageLike,
  type Student,
} from '@progres/client'
import { type Locale } from '@progres/i18n'
import type { ComponentChildren, VNode } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { CguGate, type CguClient } from '../components/CguGate'
import type { ScreenFrame } from '../components/ScreenFrame'
import { ScreenBoundary, ScreenError, ScreenLoading } from '../components/ScreenStates'
import { href } from '../routes'
import type { CachedStudentReader } from './cachedTerms'
import { browserStorage } from './browserStorage'
import { alignDemoLanguage, isDemoMode, lazyDemoFetch } from './demoFlag'
import { startPageSession, usePageSession, type PageSessionClient } from './pageSession'
import {
  lastEndReason,
  signInPathFor,
  type SessionChannelFactory,
  type SessionEndReason,
} from './webSession'

/** What every protected screen needs before it can read: a session it can restore. */
export interface BootClient {
  /** Local only: the identity of a session already signed in, or `null`. */
  restore(): Promise<SessionIdentity | null>
}

/** What a screen passes through: its locale and, in tests, the seams the browser fills. */
export interface BootInput<C> {
  readonly locale: Locale
  /** Where a student with no session goes; defaults to this locale's Connexion. */
  readonly signIn?: string
  /** Injected in tests; the page gets the one cookie-auth client the boot module makes. */
  readonly client?: C
  /**
   * The client that answers the CGU gate. Absent, the screen's own client answers it when it can;
   * `null` turns the gate off (a narrow test double that cannot answer it).
   */
  readonly gateClient?: CguClient | null
  /** Injected in tests; `navigator.onLine` in the browser. */
  readonly isOnline?: () => boolean
  /** Injected in tests; the page reads the saved profile from the persisted copy. */
  readonly cachedStudent?: CachedStudentReader
  /** Injected in tests; the page lets the browser navigate. */
  readonly onLeave?: (href: string) => void
  readonly logout?: () => Promise<unknown>
  readonly channelFactory?: SessionChannelFactory | null
  readonly storage?: StorageLike | null
}

/** What a screen's body is handed once the session is known and the gate has passed. */
export interface Boot<C> {
  readonly client: C
  readonly identity: SessionIdentity
  /** Follows the browser's connection, so a screen can resolve Cached while offline. */
  readonly online: boolean
  /** The profile the CGU gate read, when a gate ran; `null` otherwise. */
  readonly student: Student | null
  /** The one sign-out path: the page session this boot mounted. */
  signOut(): Promise<void>
}

/** A screen that reads only its persisted copy renders even when the store cannot answer. */
export interface UnreadableBoot<C> {
  readonly client: C
  readonly identity: null
  readonly online: boolean
}

export interface BootOptions<C> {
  /** The screen's root class, skeleton and heading; absent, the standalone CGU card frames it. */
  readonly frame?: ScreenFrame
  /** The auth card's heading when there is no frame (the standalone CGU page). */
  readonly cardTitle?: string
  /** Rendered instead of Error when restore throws and no gate needs the identity (Cartes). */
  readonly unreadable?: (boot: UnreadableBoot<C>) => ComponentChildren
}

type Stage =
  | { readonly kind: 'loading' }
  | { readonly kind: 'leaving' }
  | { readonly kind: 'ended' }
  | { readonly kind: 'error' }
  | { readonly kind: 'unreadable' }
  | { readonly kind: 'gate'; readonly identity: SessionIdentity; readonly gate: CguClient }
  | {
      readonly kind: 'ready'
      readonly identity: SessionIdentity
      readonly student: Student | null
    }

/** A client that can answer the gate's three calls, whichever screen's client it is. */
export function isCguClient(value: unknown): value is CguClient {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Partial<CguClient>
  return (
    typeof candidate.restore === 'function' &&
    typeof candidate.getStudent === 'function' &&
    typeof candidate.acceptTerms === 'function'
  )
}

const browserOnline = (): boolean =>
  typeof navigator === 'undefined' ? true : navigator.onLine

/**
 * The page's saved-profile reader. It loads the persisted copy's code only when the gate cannot
 * reach MESRS, so the CGU page's static closure stays free of the query cache and IndexedDB.
 */
const savedStudentLazily: CachedStudentReader = async (uuid) => {
  const { savedStudent } = await import('./cachedTerms')
  return savedStudent(uuid)
}

const leaveTo = (target: string): void => window.location.assign(target)

/**
 * The one startup every protected screen shares: one client, one restore, the CGU gate, the
 * page session and the connection. A missing or expired identity goes to Connexion; a session
 * that ends here or in another tab hides the screen at once; no screen read runs before the
 * gate has passed (ADR 0003, story 16).
 */
export function bootScreen<C extends object>(
  input: BootInput<C>,
  options: BootOptions<C>,
  body: (boot: Boot<C>) => ComponentChildren,
): VNode {
  return <BootScreen input={input} options={options} body={body} />
}

interface BootScreenProps<C> {
  readonly input: BootInput<C>
  readonly options: BootOptions<C>
  readonly body: (boot: Boot<C>) => ComponentChildren
}

function BootScreen<C extends object>({ input, options, body }: BootScreenProps<C>) {
  const locale = input.locale
  const frame = options.frame
  const signIn = input.signIn ?? href(locale, 'signIn')
  const isOnline = input.isOnline ?? browserOnline

  const demo = isDemoMode(input.storage)
  const created = useRef<C | null>(null)
  if (input.client === undefined) {
    created.current ??= createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      ...(demo ? { fetch: lazyDemoFetch } : {}),
    }) as unknown as C
  }
  const client = input.client ?? (created.current as C)
  const gate =
    input.gateClient !== undefined ? input.gateClient : isCguClient(client) ? client : null

  const [stage, setStage] = useState<Stage>({ kind: 'loading' })
  const [online, setOnline] = useState<boolean>(() => isOnline())
  /** Once a session ends nothing it started may paint the screen again. */
  const ended = useRef(false)
  /** The student this screen booted for: a later stored session must be theirs, not another's. */
  const bootedUuid = useRef<string | null>(null)

  const leave = (target: string): void => (input.onLeave ?? leaveTo)(target)

  const sessionOptions = {
    signIn,
    ...(input.onLeave === undefined ? {} : { onLeave: input.onLeave }),
    ...(input.logout !== undefined
      ? { logout: input.logout }
      : demo
        ? { logout: () => Promise.resolve() }
        : {}),
    ...(input.channelFactory === undefined ? {} : { channelFactory: input.channelFactory }),
    ...(input.storage === undefined ? {} : { storage: input.storage }),
    onEnding: () => {
      ended.current = true
      setStage({ kind: 'ended' })
    },
  }
  // On a page the gate client is the screen's own client. A test that injects a gate apart from
  // the data keeps the data client untouched until the gate has passed.
  const sessionClient: object = gate ?? client
  const session = usePageSession(sessionClient, sessionOptions)

  const settle = (next: Stage): void => {
    if (!ended.current) setStage(next)
  }

  const start = async (): Promise<void> => {
    settle({ kind: 'loading' })
    // The demo's cached answers are in the language of the page that filled them.
    if (demo) await alignDemoLanguage(input.storage)
    const restoring = sessionClient as Partial<BootClient>
    let identity: SessionIdentity | null
    try {
      if (typeof restoring.restore !== 'function') throw new TypeError('no session to restore')
      identity = await restoring.restore()
    } catch {
      // Blocked storage is not a missing session: say so and offer a retry, never a redirect.
      settle({ kind: gate === null && options.unreadable !== undefined ? 'unreadable' : 'error' })
      return
    }
    if (identity === null) {
      settle({ kind: 'leaving' })
      if (!ended.current) leave(signIn)
      return
    }
    bootedUuid.current = identity.uuid
    settle(
      gate === null
        ? { kind: 'ready', identity, student: null }
        : { kind: 'gate', identity, gate },
    )
  }

  useEffect(() => {
    void start()
  }, [])

  useEffect(() => {
    // The event itself is the news: `navigator.onLine` can lag behind it.
    const connect = (): void => setOnline(true)
    const disconnect = (): void => setOnline(false)
    window.addEventListener('online', connect)
    window.addEventListener('offline', disconnect)
    return () => {
      window.removeEventListener('online', connect)
      window.removeEventListener('offline', disconnect)
    }
  }, [])

  // A page restored from the back/forward cache, or a tab that missed the sign-out broadcast
  // (it was frozen, or still loading), is as stale as the stored identity says: gone, expired, or
  // another student's. The wipe already happened in the tab that ended the session, so this only
  // hides the screen and leaves. An identity gone or replaced leaves the way the tab that ended it
  // recorded, so a sign-out stays plain and any other end says so (ADR 0008).
  useEffect(() => {
    const storage = input.storage === undefined ? browserStorage() : input.storage
    if (storage === null) return
    const end = (reason: SessionEndReason): void => {
      if (ended.current) return
      ended.current = true
      setStage({ kind: 'ended' })
      leave(signInPathFor(signIn, reason))
    }
    const removed = (): void => end(lastEndReason(storage))
    const recheck = (): void => {
      if (ended.current) return
      let value: unknown = null
      try {
        const raw = storage.getItem(SESSION_STORAGE_KEY)
        if (raw !== null) value = JSON.parse(raw)
      } catch (error) {
        // Unreadable storage is not a missing session; a corrupt entry is.
        if (!(error instanceof SyntaxError)) return
      }
      const stored = parseStoredIdentity(value)
      if (stored === null) return removed()
      // A sign-out removes the identity; one left past its expiry never comes from it.
      if (!sessionIsLive(value, Date.now())) return end('ended')
      if (bootedUuid.current !== null && stored.uuid !== bootedUuid.current) removed()
    }
    const onPageShow = (event: PageTransitionEvent): void => {
      if (event.persisted) recheck()
    }
    const onStorage = (event: StorageEvent): void => {
      if (event.key === null) return removed()
      if (event.key !== SESSION_STORAGE_KEY) return
      // A removal is an end whatever storage holds by the time this runs: a frozen tab handles
      // it after the next student has already signed in.
      if (event.newValue === null) return removed()
      recheck()
    }
    window.addEventListener('pageshow', onPageShow)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('pageshow', onPageShow)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  const signOut = async (): Promise<void> => {
    const mounted = session.current
    if (mounted !== null) {
      await mounted.signOut()
      return
    }
    // A client with no session of its own: a short-lived equivalent still wipes and leaves.
    const fallback = startPageSession(sessionClient as PageSessionClient, sessionOptions)
    try {
      await fallback.signOut()
    } finally {
      fallback.stop()
    }
  }

  switch (stage.kind) {
    case 'gate':
      return (
        <CguGate
          locale={locale}
          identity={stage.identity}
          client={stage.gate}
          isOnline={isOnline}
          cachedStudent={input.cachedStudent ?? savedStudentLazily}
          {...(frame === undefined ? {} : { frame })}
          onAccepted={(student) => settle({ kind: 'ready', identity: stage.identity, student })}
        />
      )
    case 'ready':
      return (
        <ScreenBoundary locale={locale} frame={frame}>
          {body({ client, identity: stage.identity, online, student: stage.student, signOut })}
        </ScreenBoundary>
      )
    case 'unreadable':
      return (
        <ScreenBoundary locale={locale} frame={frame}>
          {options.unreadable?.({ client, identity: null, online })}
        </ScreenBoundary>
      )
    case 'error':
      return (
        <ScreenError
          locale={locale}
          frame={frame}
          cardTitle={options.cardTitle}
          onRetry={() => void start()}
        />
      )
    default:
      // Loading, leaving and ended all paint the frame alone: no student data is on screen.
      return <ScreenLoading locale={locale} frame={frame} cardTitle={options.cardTitle} />
  }
}
