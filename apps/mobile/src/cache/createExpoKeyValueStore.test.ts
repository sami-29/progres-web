import { describe, expect, it, vi } from 'vitest'
import { createExpoKeyValueStore, type ExpoKeyValueStore } from './createExpoKeyValueStore'

/** The slice of `expo-sqlite/kv-store` the cache persister needs, held in a map. */
const fakeStorage = () => {
  const items = new Map<string, string>()
  const store: ExpoKeyValueStore = {
    getItem: vi.fn(async (key: string) => items.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      items.set(key, value)
    }),
    removeItem: vi.fn(async (key: string) => {
      items.delete(key)
    }),
  }
  return { store, items }
}

describe('expo-sqlite key-value store', () => {
  it('stores, reads and removes a string value', async () => {
    const { store } = fakeStorage()
    const cacheStore = createExpoKeyValueStore(store)

    await cacheStore.setItem('progres.query-cache', '{"timestamp":1}')
    await expect(cacheStore.getItem('progres.query-cache')).resolves.toBe('{"timestamp":1}')

    await cacheStore.removeItem('progres.query-cache')
    await expect(cacheStore.getItem('progres.query-cache')).resolves.toBeNull()
  })

  it('passes every call through to the phone store with the same key', async () => {
    const { store } = fakeStorage()
    const cacheStore = createExpoKeyValueStore(store)

    await cacheStore.setItem('k', 'v')
    await cacheStore.getItem('k')
    await cacheStore.removeItem('k')

    expect(store.setItem).toHaveBeenCalledWith('k', 'v')
    expect(store.getItem).toHaveBeenCalledWith('k')
    expect(store.removeItem).toHaveBeenCalledWith('k')
  })
})
