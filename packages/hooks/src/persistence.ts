import { del, get, set } from 'idb-keyval'
import {
  persistQueryClient,
  persistQueryClientSave,
} from '@tanstack/query-persist-client-core'
import type { PersistedClient, Persister } from '@tanstack/query-persist-client-core'
import type { QueryClient } from '@tanstack/react-query'
import { QUERY_CACHE_MAX_AGE_MS } from './queries'

/** Bump when the persisted query shape changes; an old cache is discarded, never migrated. */
export const CACHE_SCHEMA_VERSION = '1'

export const CACHE_STORAGE_KEY = 'progres.query-cache'

/** The slice of IndexedDB / AsyncStorage the persister and the owner marker share. */
export interface KeyValueStore {
  getItem(key: string): string | null | Promise<string | null>
  setItem(key: string, value: string): void | Promise<void>
  removeItem(key: string): void | Promise<void>
}

/**
 * `localStorage` for the one value that must be read before the first paint — the year
 * selection. A browser without it keeps the choice for this page load only.
 */
export function browserKeyValueStore(): KeyValueStore {
  const available = (): Storage | null =>
    typeof localStorage === 'undefined' ? null : localStorage
  return {
    getItem: (key) => available()?.getItem(key) ?? null,
    setItem: (key, value) => {
      available()?.setItem(key, value)
    },
    removeItem: (key) => {
      available()?.removeItem(key)
    },
  }
}

/** IndexedDB on web; the mobile app supplies its own key-value store (#48). */
export function indexedDbStore(): KeyValueStore {
  return {
    getItem: async (key) => (await get<string>(key)) ?? null,
    setItem: (key, value) => set(key, value),
    removeItem: (key) => del(key),
  }
}

export function createKeyValuePersister(
  store: KeyValueStore,
  key: string = CACHE_STORAGE_KEY,
): Persister {
  return {
    persistClient: async (client) => {
      await store.setItem(key, JSON.stringify(client))
    },
    restoreClient: async () => {
      const raw = await store.getItem(key)
      if (raw === null) return undefined
      try {
        const client = JSON.parse(raw) as PersistedClient
        if (
          typeof client !== 'object' ||
          client === null ||
          typeof client.timestamp !== 'number' ||
          typeof client.buster !== 'string' ||
          typeof client.clientState !== 'object' ||
          client.clientState === null ||
          !Array.isArray(client.clientState.queries) ||
          !Array.isArray(client.clientState.mutations)
        ) {
          throw new Error('Not a persisted client')
        }
        return client
      } catch {
        await store.removeItem(key)
        return undefined
      }
    },
    removeClient: async () => {
      await store.removeItem(key)
    },
  }
}

export interface QueryPersistence {
  readonly persister: Persister
  /** Restores first, then follows every cache change. `ready` resolves once hydration is done. */
  start(): [stop: () => void, ready: Promise<void>]
  save(): Promise<void>
  clear(): Promise<void>
}

export interface QueryPersistenceOptions {
  readonly queryClient: QueryClient
  readonly store?: KeyValueStore
  readonly buster?: string
  readonly maxAge?: number
}

/**
 * The TanStack persister over a key-value store: 30 days, a schema buster, successful data only.
 * A page must await the isolation step before `start()` hydrates the previous student's entries.
 */
export function createQueryPersistence(options: QueryPersistenceOptions): QueryPersistence {
  const store = options.store ?? indexedDbStore()
  const buster = options.buster ?? CACHE_SCHEMA_VERSION
  const maxAge = options.maxAge ?? QUERY_CACHE_MAX_AGE_MS
  const persister = createKeyValuePersister(store)
  const dehydrateOptions = {
    shouldDehydrateQuery: (query: { readonly state: { readonly status: string } }) =>
      query.state.status === 'success',
    shouldDehydrateMutation: () => false,
  }

  return {
    persister,
    start: () =>
      persistQueryClient({
        queryClient: options.queryClient,
        persister,
        buster,
        maxAge,
        dehydrateOptions,
      }),
    save: () =>
      persistQueryClientSave({
        queryClient: options.queryClient,
        persister,
        buster,
        dehydrateOptions,
      }),
    clear: async () => {
      await persister.removeClient()
    },
  }
}
