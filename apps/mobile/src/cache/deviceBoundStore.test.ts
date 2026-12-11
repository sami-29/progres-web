import { CACHE_OWNER_KEY, CACHE_STORAGE_KEY } from '@progres/hooks'
import { describe, expect, it, vi } from 'vitest'
import type { ExpoKeyValueStore } from './createExpoKeyValueStore'
import { createDeviceBoundStore } from './deviceBoundStore'
import { CACHE_DEVICE_TOKEN_KEY, createSecureDeviceToken, type TokenStorage } from './deviceToken'
import { createMobileCacheStore } from './mobileStore'

const UUID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'

const phoneStore = (): ExpoKeyValueStore & { readonly items: Map<string, string> } => {
  const items = new Map<string, string>()
  return {
    getItem: async (key) => items.get(key) ?? null,
    setItem: async (key, value) => {
      items.set(key, value)
    },
    removeItem: async (key) => {
      items.delete(key)
    },
    items,
  }
}

const secureStore = (initial: Record<string, string> = {}) => {
  const items = new Map(Object.entries(initial))
  const storage: TokenStorage = {
    getItemAsync: vi.fn(async (key: string) => items.get(key) ?? null),
    setItemAsync: vi.fn(async (key: string, value: string) => {
      items.set(key, value)
    }),
  }
  return { storage, items }
}

const token = (storage: TokenStorage) =>
  createSecureDeviceToken(storage, () => 'this-device')

describe('device-bound cache store', () => {
  it('reads the cache this device wrote', async () => {
    const store = phoneStore()
    await store.setItem(CACHE_STORAGE_KEY, '{"timestamp":1}')
    await store.setItem(CACHE_OWNER_KEY, UUID)
    const { storage } = secureStore({ [CACHE_DEVICE_TOKEN_KEY]: 'this-device' })
    const bound = createDeviceBoundStore(store, token(storage))

    await expect(bound.getItem(CACHE_STORAGE_KEY)).resolves.toBe('{"timestamp":1}')
    await expect(bound.getItem(CACHE_OWNER_KEY)).resolves.toBe(UUID)
    expect(store.items.has(CACHE_STORAGE_KEY)).toBe(true)
  })

  it('wipes a cache that arrived without its device token', async () => {
    // A backup restore brings the SQLite file but never the THIS_DEVICE_ONLY secure entry, so
    // the restored cache must not come back as the previous student's Saved copy.
    const store = phoneStore()
    await store.setItem(CACHE_STORAGE_KEY, '{"timestamp":1}')
    await store.setItem(CACHE_OWNER_KEY, UUID)
    const { storage } = secureStore()
    const bound = createDeviceBoundStore(store, token(storage))

    await expect(bound.getItem(CACHE_STORAGE_KEY)).resolves.toBeNull()
    await expect(bound.getItem(CACHE_OWNER_KEY)).resolves.toBeNull()
    expect(store.items.size).toBe(0)
    expect(storage.setItemAsync).toHaveBeenCalledWith(CACHE_DEVICE_TOKEN_KEY, 'this-device')
  })

  it('keys a first launch without touching the store', async () => {
    const store = phoneStore()
    const remove = vi.spyOn(store, 'removeItem')
    const { storage } = secureStore()
    const bound = createDeviceBoundStore(store, token(storage))

    await expect(bound.getItem(CACHE_STORAGE_KEY)).resolves.toBeNull()

    expect(remove).not.toHaveBeenCalled()
    expect(storage.setItemAsync).toHaveBeenCalledTimes(1)
  })

  it('writes new data for the device that holds the token', async () => {
    const store = phoneStore()
    const { storage } = secureStore({ [CACHE_DEVICE_TOKEN_KEY]: 'this-device' })
    const bound = createDeviceBoundStore(store, token(storage))

    await bound.setItem(CACHE_STORAGE_KEY, '{"timestamp":2}')
    await bound.removeItem(CACHE_STORAGE_KEY)

    expect(store.items.size).toBe(0)
  })

  it('fails closed when it cannot tell whose cache this is', async () => {
    const store = phoneStore()
    await store.setItem(CACHE_OWNER_KEY, UUID)
    const storage: TokenStorage = {
      getItemAsync: async () => {
        throw new Error('keychain unavailable')
      },
      setItemAsync: async () => undefined,
    }
    const bound = createDeviceBoundStore(store, token(storage))

    // Nothing is hydrated and nothing is written; the caller has to sign out.
    await expect(bound.getItem(CACHE_OWNER_KEY)).rejects.toThrow('keychain unavailable')
    await expect(bound.setItem(CACHE_STORAGE_KEY, '{}')).rejects.toThrow('keychain unavailable')
  })

  it('checks the device once, not on every read', async () => {
    const store = phoneStore()
    const { storage } = secureStore({ [CACHE_DEVICE_TOKEN_KEY]: 'this-device' })
    const bound = createDeviceBoundStore(store, token(storage))

    await bound.getItem(CACHE_STORAGE_KEY)
    await bound.getItem(CACHE_OWNER_KEY)

    expect(storage.getItemAsync).toHaveBeenCalledTimes(1)
  })
})

describe('the store the app boots', () => {
  it('binds the SQLite cache to the device token, so a restore cannot read it', async () => {
    const sqlite = phoneStore()
    await sqlite.setItem(CACHE_STORAGE_KEY, '{"timestamp":1}')
    await sqlite.setItem(CACHE_OWNER_KEY, UUID)
    const { storage } = secureStore()

    // The production wiring: `expoSqliteStore.ts` composes exactly these two.
    const store = createMobileCacheStore(sqlite, storage)

    await expect(store.getItem(CACHE_OWNER_KEY)).resolves.toBeNull()
    expect(sqlite.items.size).toBe(0)
  })
})
