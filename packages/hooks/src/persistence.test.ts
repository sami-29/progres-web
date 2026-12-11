import { afterEach, describe, expect, it, vi } from 'vitest'
import { onlineManager } from '@tanstack/react-query'
import { UpstreamError } from '@progres/client'
import {
  CACHE_STORAGE_KEY,
  createKeyValuePersister,
  createQueryClient,
  createQueryPersistence,
  createStudentKeys,
  type KeyValueStore,
} from '@progres/hooks'

const UUID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
const DAY = 24 * 60 * 60 * 1000
const NOW = Date.parse('2026-10-29T12:00:00Z')
const keys = createStudentKeys(UUID)

/** The browser-storage seam: IndexedDB in the app, a map here. */
const memoryStore = (): KeyValueStore & { read(key: string): string | null } => {
  const items = new Map<string, string>()
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value)
    },
    removeItem: (key) => {
      items.delete(key)
    },
    read: (key) => items.get(key) ?? null,
  }
}

const restore = async (
  store: KeyValueStore,
  buster: string,
): Promise<ReturnType<typeof createQueryClient>> => {
  const queryClient = createQueryClient()
  const [, ready] = createQueryPersistence({ queryClient, store, buster }).start()
  await ready
  return queryClient
}

afterEach(() => {
  vi.useRealTimers()
  onlineManager.setOnline(true)
})

describe('persisted cache', () => {
  it('hydrates successful query data from the store after a reload', async () => {
    const store = memoryStore()
    const first = createQueryClient()
    const persistence = createQueryPersistence({ queryClient: first, store, buster: 'v1' })
    first.setQueryData(keys.profile(), { name: 'Amina' })
    await persistence.save()

    const second = await restore(store, 'v1')

    expect(second.getQueryData(keys.profile())).toEqual({ name: 'Amina' })
  })

  it('discards the cache 30 days after its last write', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
    const store = memoryStore()
    const first = createQueryClient()
    const persistence = createQueryPersistence({ queryClient: first, store, buster: 'v1' })
    first.setQueryData(keys.profile(), { name: 'Amina' })
    await persistence.save()

    vi.setSystemTime(NOW + 30 * DAY + 1)
    const second = await restore(store, 'v1')

    expect(second.getQueryData(keys.profile())).toBeUndefined()
    expect(await store.getItem(CACHE_STORAGE_KEY)).toBeNull()
  })

  it('discards a cache written under a different schema buster', async () => {
    const store = memoryStore()
    const first = createQueryClient()
    const persistence = createQueryPersistence({ queryClient: first, store, buster: 'v1' })
    first.setQueryData(keys.profile(), { name: 'Amina' })
    await persistence.save()
    expect(store.read(CACHE_STORAGE_KEY)).not.toBeNull()

    const second = await restore(store, 'v2')

    expect(second.getQueryData(keys.profile())).toBeUndefined()
    expect(await store.getItem(CACHE_STORAGE_KEY)).toBeNull()
  })

  it('persists successful data only, never an error', async () => {
    const store = memoryStore()
    const first = createQueryClient()
    const persistence = createQueryPersistence({ queryClient: first, store, buster: 'v1' })
    first.setQueryData(keys.profile(), { name: 'Amina' })
    await first
      .fetchQuery({
        queryKey: keys.enrollments(),
        retry: false,
        queryFn: () => Promise.reject(new UpstreamError(500)),
      })
      .catch(() => undefined)
    await persistence.save()

    const second = await restore(store, 'v1')

    expect(second.getQueryData(keys.profile())).toEqual({ name: 'Amina' })
    expect(second.getQueryData(keys.enrollments())).toBeUndefined()
  })

  it('never persists a paused mutation with its variables', async () => {
    onlineManager.setOnline(false)
    const store = memoryStore()
    const first = createQueryClient()
    const persistence = createQueryPersistence({ queryClient: first, store, buster: 'v1' })
    void first
      .getMutationCache()
      .build(first, {
        mutationKey: ['appeal'],
        mutationFn: async () => 'sent',
        networkMode: 'online',
      })
      .execute(undefined)
      .catch(() => undefined)
    await persistence.save()
    onlineManager.setOnline(true)

    const persisted = JSON.parse(store.read(CACHE_STORAGE_KEY) ?? '{}')
    expect(persisted.clientState.mutations).toEqual([])
  })

  it('treats a corrupt stored payload as no cache', async () => {
    const store = memoryStore()
    store.setItem(CACHE_STORAGE_KEY, '{not json')
    const persister = createKeyValuePersister(store)

    await expect(persister.restoreClient()).resolves.toBeUndefined()
    expect(await store.getItem(CACHE_STORAGE_KEY)).toBeNull()
  })

  it('treats a payload without a query cache as no cache', async () => {
    const store = memoryStore()
    store.setItem(CACHE_STORAGE_KEY, JSON.stringify({ timestamp: Date.now(), buster: 'v1' }))
    const persister = createKeyValuePersister(store)

    await expect(persister.restoreClient()).resolves.toBeUndefined()
    expect(await store.getItem(CACHE_STORAGE_KEY)).toBeNull()
  })
})
