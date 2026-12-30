import type { QueryClient } from '@tanstack/react-query'
import type { PersistedClient, Persister } from '@tanstack/react-query-persist-client'
import { isNoStudentKey, normaliseStudentUuid, QUERY_KEY_PREFIX } from './keys'
import type { SessionSource } from './queries'
import type { KeyValueStore } from './persistence'

export const CACHE_OWNER_KEY = 'progres.query-cache.owner'

/** Whose copy an in-memory cache holds, read from its keys: nobody, one student, or several. */
export type CacheOwner =
  | { readonly kind: 'empty' }
  | { readonly kind: 'student'; readonly uuid: string }
  | { readonly kind: 'mixed' }

/**
 * The one student the cache's keys name (ADR 0004). A key that is not a student key, or a second
 * student, makes the cache mixed; a disabled placeholder key names nobody and is skipped.
 */
export function cacheOwner(queryClient: Pick<QueryClient, 'getQueryCache'>): CacheOwner {
  let student: string | null = null
  for (const query of queryClient.getQueryCache().getAll()) {
    const key: unknown = query.queryKey
    if (!Array.isArray(key) || key[0] !== QUERY_KEY_PREFIX || typeof key[1] !== 'string') {
      return { kind: 'mixed' }
    }
    if (isNoStudentKey(key)) continue
    if (student === null) student = key[1]
    else if (student !== key[1]) return { kind: 'mixed' }
  }
  return student === null ? { kind: 'empty' } : { kind: 'student', uuid: student }
}

/**
 * A cache written before the owner marker existed is still attributable by its keys. A disabled
 * placeholder key (`noStudentKey`) names no student, so it neither proves nor breaks ownership.
 */
const cacheBelongsTo = (client: PersistedClient, student: string): boolean =>
  client.clientState.queries.every((query) => {
    const key: unknown = query.queryKey
    if (!Array.isArray(key)) return false
    if (isNoStudentKey(key)) return true
    return key[0] === QUERY_KEY_PREFIX && key[1] === student
  })

export interface CacheIsolation {
  /** Returns true when a different student's cache was wiped. A null uuid is a saved copy. */
  prepare(uuid: string | null): Promise<boolean>
  /** Drops any hydrated query whose key does not belong to this student. */
  prune(uuid: string): boolean
  /** Drops hydrated queries that do not belong to the persisted owner (Saved copy). */
  pruneToOwner(): Promise<boolean>
  clear(): Promise<void>
}

export interface CacheIsolationOptions {
  readonly queryClient: QueryClient
  readonly persister: Persister
  readonly store: KeyValueStore
}

/**
 * The cache belongs to one uuid. Compare it with the persisted owner before hydrating: a
 * mismatch wipes the in-memory cache and the stored one first, so no old data is shown.
 */
export function createCacheIsolation(options: CacheIsolationOptions): CacheIsolation {
  const { queryClient, persister, store } = options

  const clear = async (): Promise<void> => {
    queryClient.clear()
    await persister.removeClient()
    await store.removeItem(CACHE_OWNER_KEY)
  }

  /** An unmarked cache is adopted only when every key proves it belongs to this student. */
  const adoptOrWipe = async (student: string): Promise<boolean> => {
    const persisted = await persister.restoreClient()
    const queries =
      persisted !== undefined && Array.isArray(persisted.clientState.queries)
        ? persisted.clientState.queries
        : []
    const foreign =
      persisted !== undefined && queries.length > 0 && !cacheBelongsTo(persisted, student)
    if (foreign) await clear()
    await store.setItem(CACHE_OWNER_KEY, student)
    return foreign
  }

  const prune = (uuid: string): boolean => {
    const student = normaliseStudentUuid(uuid)
    let removed = false
    for (const query of queryClient.getQueryCache().getAll()) {
      const key: unknown = query.queryKey
      if (Array.isArray(key) && isNoStudentKey(key)) continue
      if (!Array.isArray(key) || key[0] !== QUERY_KEY_PREFIX || key[1] !== student) {
        queryClient.removeQueries({ queryKey: query.queryKey, exact: true })
        removed = true
      }
    }
    return removed
  }

  const pruneToOwner = async (): Promise<boolean> => {
    const owner = await store.getItem(CACHE_OWNER_KEY)
    if (owner === null) {
      // No owner marker names the one uuid a Saved copy may show. Fail closed: an
      // unattributable cache is never kept, even if it hydrated before this check.
      if (queryClient.getQueryCache().getAll().length === 0) return false
      await clear()
      return true
    }
    try {
      return prune(owner)
    } catch {
      await clear()
      return true
    }
  }

  return {
    clear,
    prune,
    pruneToOwner,
    prepare: async (uuid) => {
      if (uuid === null) return false
      const student = normaliseStudentUuid(uuid)
      const owner = await store.getItem(CACHE_OWNER_KEY)
      if (owner === student) return false
      if (owner === null) return adoptOrWipe(student)
      await clear()
      await store.setItem(CACHE_OWNER_KEY, student)
      return true
    },
  }
}

export type Platform = 'web' | 'mobile'

export interface SessionCacheBinding {
  stop(): void
  /** Resolves once a wipe started by a session end has finished. */
  flush(): Promise<void>
}

export interface SessionCacheOptions {
  readonly client: SessionSource
  readonly isolation: CacheIsolation
  readonly platform: Platform
  /** Stops the persister writing the cache back while the session-end wipe runs. */
  readonly stopPersisting?: () => void
  /** A restore already in flight when the session ends must not re-hydrate after the wipe. */
  readonly hydration?: Promise<unknown>
}

/**
 * Web keeps nothing after a session (ADR 0004). Mobile keeps a read-only Saved copy until a
 * deliberate logout or a different uuid signs in.
 */
export function bindSessionCache(options: SessionCacheOptions): SessionCacheBinding {
  let pending = Promise.resolve()
  const stop = options.client.onSessionEnded(() => {
    if (options.platform !== 'web') return
    pending = pending.then(async () => {
      options.stopPersisting?.()
      await options.isolation.clear()
      if (options.hydration !== undefined) {
        try {
          await options.hydration
        } catch {
          // A failed restore hydrates nothing; the clear above already stands.
        }
      }
      if (options.client.session() === null) await options.isolation.clear()
    })
  })

  return { stop, flush: () => pending }
}
