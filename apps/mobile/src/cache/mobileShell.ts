import type { SessionIdentity } from '@progres/client'
import { CACHE_OWNER_KEY, type KeyValueStore } from '@progres/hooks'
import {
  signInToMobileCache,
  signOutAndWipeCache,
  startMobileCache,
  type MobileCache,
  type StartMobileCache,
} from './mobileCache'
import { cachedStudent, savedCopyUpdatedAt } from './savedCopy'
import { singleFlight } from './singleFlight'

/**
 * `saved` is the mobile-only Saved copy: the session ended and the cache is still readable.
 * `signedOut` is the one status that renders the sign-in route, so it is also the status the
 * shell falls back to whenever it cannot prove which student the phone's data belongs to.
 */
export type ShellStatus = 'restoring' | 'signedOut' | 'saved' | 'signedIn'

/** The slice of `ProgresClient` the shell drives, so a test supplies an in-memory fake. */
export interface ShellClient {
  restore(): Promise<SessionIdentity | null>
  session(): SessionIdentity | null
  onSessionEnded(listener: (ended: SessionIdentity) => void): () => void
  endSession(): Promise<void>
}

export interface MobileShellOptions {
  readonly client: ShellClient
  readonly store: KeyValueStore
  readonly queryClient: Parameters<typeof cachedStudent>[0]
  readonly onStatus: (status: ShellStatus) => void
  /** Test seam: the shared cache startup the shell drives. */
  readonly startCache?: StartMobileCache
}

export interface MobileShell {
  status(): ShellStatus
  /** The one boot sequence: restore the session, start the cache, then decide the status. */
  boot(): Promise<void>
  /** A completed sign-in: restart the cache and decide whether the destinations may show. */
  signIn(): Promise<void>
  /** The banner's action: show the sign-in route and keep the Saved copy for the moment. */
  dismissSavedCopy(): void
  /**
   * The deliberate logout (#51's Profil action): end the session and wipe the Saved copy and its
   * owner marker in one call. Always ends on the signed-out route, even if the end rejects.
   */
  logout(): Promise<void>
  dispose(): void
}

/**
 * The mobile app's lifecycle, kept out of React so the fail-closed paths can be tested: the
 * boot sequence, the session-end status, and a single-flight sign-in restart.
 */
export function createMobileShell(options: MobileShellOptions): MobileShell {
  const start = options.startCache ?? startMobileCache
  let status: ShellStatus = 'restoring'
  let cache: MobileCache | null = null
  let unsubscribe: (() => void) | null = null
  let disposed = false
  // A deliberate logout ends the session before it wipes. Its session-end event must not report
  // `saved` over the copy that is about to be removed.
  let loggingOut = false

  const set = (next: ShellStatus): void => {
    if (disposed || next === status) return
    status = next
    options.onStatus(next)
  }

  /** The status a session end leaves: the copy, when this student's data is still cached. */
  const afterSessionEnd = (): ShellStatus => {
    try {
      return savedCopyUpdatedAt(options.queryClient) === null ? 'signedOut' : 'saved'
    } catch {
      return 'signedOut'
    }
  }

  const bootOnce = async (): Promise<void> => {
    if (unsubscribe === null) {
      // Subscribed before the cache starts, so a session that ends during the boot is caught.
      // Nothing here reads the ended session's uuid: it is upstream-supplied and need not be
      // canonical, and building keys from it used to throw before the status was ever set.
      unsubscribe = options.client.onSessionEnded(() => {
        if (!loggingOut) set(afterSessionEnd())
      })
    }
    const identity = await options.client.restore().catch(() => null)
    const running = await start({
      client: options.client,
      store: options.store,
      queryClient: options.queryClient,
    })
    if (disposed) {
      running.stop()
      return
    }
    cache = running
    await running.ready
    if (disposed) return
    if (identity !== null) {
      set('signedIn')
      return
    }
    // No live session: the Saved copy is shown only for the one student the owner marker names.
    const owner = await options.store.getItem(CACHE_OWNER_KEY)
    const student = cachedStudent(options.queryClient)
    if (owner !== null && student === owner.toLowerCase() && afterSessionEnd() === 'saved') {
      set('saved')
      return
    }
    set('signedOut')
  }

  const boot = singleFlight(async () => {
    try {
      await bootOnce()
    } catch {
      // A broken cache is signed out, never a crash on launch. The failure can land after
      // hydration, so stopping is not enough: the wipe clears the shared client before it
      // touches the store, leaving nothing for the next sign-in to inherit.
      const broken = cache
      cache = null
      if (broken !== null) {
        try {
          await broken.wipe()
        } catch {
          // `wipe` clears memory first; an unprovable deletion leaves the empty client in place
          // and the next start compares the untouched owner marker again.
        }
      }
      set('signedOut')
    }
  })

  const signInOnce = async (): Promise<void> => {
    const previous = cache
    if (previous === null) {
      // Defence in depth: even with no tracked cache (for example a boot that failed closed), a
      // sign-in starts one for the live uuid and awaits it before reporting `signedIn`. If that
      // cannot complete, the shared client is cleared and the app stays on the sign-in route.
      let fresh: MobileCache | null = null
      try {
        fresh = await start({
          client: options.client,
          store: options.store,
          queryClient: options.queryClient,
        })
        await fresh.ready
      } catch {
        fresh?.stop()
        options.queryClient.clear()
        set('signedOut')
        return
      }
      if (disposed) {
        fresh.stop()
        return
      }
      cache = fresh
      set('signedIn')
      return
    }
    const restart = await signInToMobileCache(
      previous,
      { client: options.client, store: options.store },
      start,
    )
    // Only a completed restart is tracked: a persister the shell cannot stop would let a queued
    // save write the previous student's data back after `wipe()`.
    cache = restart.kind === 'restarted' ? restart.cache : null
    // `blocked` means the previous student's copy could not be proven gone, so the sign-in
    // route stays: the new student's data must never render over a copy the phone still holds.
    set(restart.kind === 'blocked' ? 'signedOut' : 'signedIn')
  }

  const logout = async (): Promise<void> => {
    const running = cache
    cache = null
    loggingOut = true
    try {
      if (running === null) {
        await options.client.endSession()
      } else {
        await signOutAndWipeCache(options.client, running)
      }
    } catch {
      // A deliberate logout never rejects: memory is already empty and the status below is the
      // only route that cannot render student data. A later start compares the owner again.
    } finally {
      loggingOut = false
      set('signedOut')
    }
  }

  return {
    status: () => status,
    boot,
    signIn: singleFlight(signInOnce),
    dismissSavedCopy: () => {
      if (status === 'saved') set('signedOut')
    },
    logout,
    dispose: () => {
      if (disposed) return
      disposed = true
      unsubscribe?.()
      unsubscribe = null
      cache?.stop()
      cache = null
    },
  }
}
