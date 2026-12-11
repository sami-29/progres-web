import type { ProgresClient } from '@progres/client'
import {
  createQueryClient,
  startQueryCache,
  type KeyValueStore,
  type SessionSource,
} from '@progres/hooks'

/** The QueryClient the shared factory builds; mobile never reaches into TanStack directly. */
type ProgresQueryClient = ReturnType<typeof createQueryClient>

export interface MobileCacheOptions {
  readonly client: SessionSource
  readonly store: KeyValueStore
  /** Reused when a Saved copy becomes live again, so the new student hydrates the one cache. */
  readonly queryClient?: ProgresQueryClient
}

export interface MobileCache {
  readonly queryClient: ProgresQueryClient
  /** Resolves after the uuid comparison, any wipe, and hydration of the saved cache. */
  readonly ready: Promise<void>
  save(): Promise<void>
  flush(): Promise<void>
  stop(): void
  /** A deliberate logout: stops the persister first, then removes the copy and its owner. */
  wipe(): Promise<void>
}

/** The one startup the shell drives; a test seam so a failing restart can be exercised. */
export type StartMobileCache = (options: MobileCacheOptions) => Promise<MobileCache>

/**
 * Starts the one query cache on the phone. It is the shared startup order from
 * `@progres/hooks` — compare the uuid, wipe a different student, hydrate after — so mobile
 * inherits the same 30-day retention, schema buster and key factory as web (ADR 0004).
 */
export async function startMobileCache(options: MobileCacheOptions): Promise<MobileCache> {
  const queryClient = options.queryClient ?? createQueryClient()
  const running = await startQueryCache({
    client: options.client,
    queryClient,
    platform: 'mobile',
    store: options.store,
  })

  let stopped = false
  const stop = (): void => {
    if (stopped) {
      return
    }
    stopped = true
    running.stop()
  }

  return {
    queryClient,
    ready: running.ready,
    save: () => running.persistence.save(),
    flush: () => running.flush(),
    stop,
    wipe: async () => {
      // Stop the persister before clearing, so a queued save cannot write the old data back.
      stop()
      await running.isolation.clear()
    },
  }
}

/** What a sign-in over a running cache leaves behind. */
export type SignInRestart =
  | { readonly kind: 'restarted'; readonly cache: MobileCache }
  /** The restart failed, but the previous student's copy is proven gone: memory-only session. */
  | { readonly kind: 'wiped' }
  /**
   * The restart failed and the wipe could not be proven. The previous student's copy and owner
   * marker may both survive, so the app must not render the destinations over them.
   */
  | { readonly kind: 'blocked' }

/**
 * A new sign-in over a running Saved copy, failing closed. The old persister stops, then the
 * startup order compares the new uuid and wipes a different student's copy before anything
 * hydrates. If that restart cannot be completed, the wipe is run here and proven before the
 * caller is told it may show the new student's data.
 */
export async function signInToMobileCache(
  previous: MobileCache,
  options: Omit<MobileCacheOptions, 'queryClient'>,
  start: StartMobileCache = startMobileCache,
): Promise<SignInRestart> {
  previous.stop()
  let started: MobileCache | null = null
  try {
    started = await start({ ...options, queryClient: previous.queryClient })
    // `ready` covers hydration, the uuid prune and the save. Awaiting it here means a failure
    // after the start returns is observed and routed into the wipe below, never an unhandled
    // rejection behind a `restarted` the shell already reported.
    await started.ready
    return { kind: 'restarted', cache: started }
  } catch {
    // A half-started persister must not write anything back after the wipe.
    started?.stop()
    try {
      // `wipe` stops the persister before clearing, so the old data cannot be written back.
      await previous.wipe()
      return { kind: 'wiped' }
    } catch {
      return { kind: 'blocked' }
    }
  }
}

/**
 * A deliberate logout removes the Saved copy. The session ends first so in-flight requests are
 * aborted, and the wipe runs even if the secure store fails; a different uuid signing in is the
 * other path that wipes (ADR 0004).
 *
 * Ticket #51 owns the Profil logout control and must call `MobileShell.logout()`, not
 * `endSession()` alone: the shell wraps this with the status change and the tracked cache.
 */
export async function signOutAndWipeCache(
  client: Pick<ProgresClient, 'endSession'>,
  cache: Pick<MobileCache, 'wipe'>,
): Promise<void> {
  try {
    await client.endSession()
  } finally {
    await cache.wipe()
  }
}
