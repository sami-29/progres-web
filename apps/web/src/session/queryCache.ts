import {
  createCacheIsolation,
  createQueryClient,
  createQueryPersistence,
  indexedDbStore,
  startQueryCache,
  type KeyValueStore,
  type QueryClient,
  type RunningQueryCache,
  type SessionSource,
} from '@progres/hooks/cache'

/** The one query cache of a web page load, and the two operations the shell needs from it. */
export interface WebQueryCache {
  readonly queryClient: QueryClient
  /** Wipe-before-hydrate (`startQueryCache`, #34), then the persisted copy is readable. */
  start(client: SessionSource): Promise<void>
  /** Writes the cache now, for a test or a page leave that cannot wait for the schedule. */
  flush(): Promise<void>
  /** Stops persisting and removes the in-memory and the stored copy. */
  clear(): Promise<void>
  stop(): void
}

export interface WebQueryCacheOptions {
  readonly queryClient?: QueryClient
  readonly store?: KeyValueStore
}

/**
 * One cache per page. The store is injectable so a test never needs IndexedDB, and the query
 * client is injectable so a caller can hand the page its own.
 */
export function createWebQueryCache(options: WebQueryCacheOptions = {}): WebQueryCache {
  const queryClient = options.queryClient ?? createQueryClient()
  const store = options.store ?? indexedDbStore()
  let running: RunningQueryCache | null = null
  let starting: Promise<RunningQueryCache> | null = null

  const ensure = async (source: SessionSource): Promise<RunningQueryCache> => {
    if (running !== null) return running
    starting ??= startQueryCache({ client: source, queryClient, platform: 'web', store })
    const started = await starting
    // Hydration is the point of the wait: a read after start sees the persisted copy.
    await started.ready
    running = started
    return started
  }

  return {
    queryClient,
    start: async (source) => {
      await ensure(source)
    },
    flush: async () => {
      if (running !== null) await running.persistence.save()
    },
    clear: async () => {
      if (running !== null) {
        running.stop()
        running = null
        starting = null
      }
      const persistence = createQueryPersistence({ queryClient, store })
      await createCacheIsolation({
        queryClient,
        persister: persistence.persister,
        store,
      }).clear()
    },
    stop: () => {
      if (running !== null) {
        running.stop()
        running = null
        starting = null
      }
    },
  }
}

/** A page that reads the persisted copy and fires no request (Cartes, #37). */
export interface ReadOnlyQueryCache {
  readonly queryClient: QueryClient
  /** Restores the stored copy, then stops following changes: this page never writes it back. */
  hydrate(): Promise<void>
  /**
   * Writes what this page read live back to the copy, after the page has checked the copy and the
   * reads belong to one student. Only successful answers are written.
   */
  flush(): Promise<void>
  stop(): void
  clear(): Promise<void>
}

/**
 * The offline read: hydration without a `SessionSource`, so the page can render the student's
 * own copy before it knows which session it is (the keys themselves name the student).
 */
export function createReadOnlyQueryCache(
  options: WebQueryCacheOptions = {},
): ReadOnlyQueryCache {
  const queryClient = options.queryClient ?? createQueryClient()
  const store = options.store ?? indexedDbStore()
  const persistence = createQueryPersistence({ queryClient, store })
  let started = false
  let unsubscribe: (() => void) | null = null

  const stop = (): void => {
    unsubscribe?.()
    unsubscribe = null
  }

  return {
    queryClient,
    hydrate: async () => {
      if (started) return
      started = true
      const [release, ready] = persistence.start()
      unsubscribe = release
      try {
        await ready
      } finally {
        // The copy is in memory now; keep it read-only for the rest of the page's life.
        stop()
      }
    },
    flush: () => persistence.save(),
    stop,
    clear: () => persistence.clear(),
  }
}

let shared: WebQueryCache | null = null

/** The page's one cache; the island that mounts first creates it. */
export const webQueryCache = (): WebQueryCache => (shared ??= createWebQueryCache())

/**
 * The wipe a web sign-out passes to `startWebSession` (`browserSessionData`). It clears the
 * page's cache and, when the page never started one, the copy still on the device (ADR 0004).
 */
export const clearWebQueryCache = (options: WebQueryCacheOptions = {}): Promise<void> =>
  options.store === undefined && options.queryClient === undefined
    ? webQueryCache().clear()
    : createWebQueryCache(options).clear()
