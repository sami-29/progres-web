import type { QueryClient } from '@tanstack/react-query'
import {
  bindSessionCache,
  createCacheIsolation,
  type CacheIsolation,
  type Platform,
} from './isolation'
import {
  createQueryPersistence,
  indexedDbStore,
  type KeyValueStore,
  type QueryPersistence,
} from './persistence'
import type { SessionSource } from './queries'

export interface StartQueryCacheOptions {
  readonly client: SessionSource
  readonly queryClient: QueryClient
  readonly platform: Platform
  readonly store?: KeyValueStore
  readonly buster?: string
}

export interface RunningQueryCache {
  readonly persistence: QueryPersistence
  readonly isolation: CacheIsolation
  /** Resolves after the uuid comparison, any wipe, and hydration of the kept cache. */
  readonly ready: Promise<void>
  /** Resolves once a wipe started by a session end has finished, including in-flight hydration. */
  flush(): Promise<void>
  stop(): void
}

/**
 * The startup order the cache depends on: compare the uuid and wipe first, hydrate after.
 * Starting the persister first would bring the previous student's data back in memory.
 */
export async function startQueryCache(
  options: StartQueryCacheOptions,
): Promise<RunningQueryCache> {
  const store = options.store ?? indexedDbStore()
  const persistence = createQueryPersistence({
    queryClient: options.queryClient,
    store,
    ...(options.buster === undefined ? {} : { buster: options.buster }),
  })
  const isolation = createCacheIsolation({
    queryClient: options.queryClient,
    persister: persistence.persister,
    store,
  })

  const session = options.client.session()
  if (options.platform === 'web' && session === null) {
    // Web keeps no student data while signed out, even if a tab died before its wipe ran.
    await isolation.clear()
  } else {
    await isolation.prepare(session?.uuid ?? null)
  }
  const student = session === null ? null : session.uuid.toLowerCase()

  const [stopPersisting, hydrated] = persistence.start()
  const binding = bindSessionCache({
    client: options.client,
    isolation,
    platform: options.platform,
    stopPersisting,
    hydration: hydrated,
  })

  const ready = hydrated.then(async () => {
    if (student === null) {
      // A Saved copy has no live student; its owner marker names the only keys it may show.
      if (options.platform === 'mobile' && (await isolation.pruneToOwner())) {
        await persistence.save()
      }
      return
    }
    const live = options.client.session()
    if (live === null || live.uuid.toLowerCase() !== student) return
    if (isolation.prune(student)) await persistence.save()
  })
  return {
    persistence,
    isolation,
    ready,
    flush: () => binding.flush(),
    stop: () => {
      binding.stop()
      stopPersisting()
    },
  }
}
