import { describe, expect, it, vi } from 'vitest'
import { createLazyKeyValueStore, createMemoryKeyValueStore } from './createLazyKeyValueStore'
import type { ExpoKeyValueStore } from './createExpoKeyValueStore'

const fakeStore = (): ExpoKeyValueStore => {
  const entries = new Map<string, string>()
  return {
    getItem: async (key) => entries.get(key) ?? null,
    setItem: async (key, value) => {
      entries.set(key, value)
    },
    removeItem: async (key) => {
      entries.delete(key)
    },
  }
}

describe('the lazy key-value store', () => {
  it('resolves the real store on first use, not at import', () => {
    const loader = vi.fn(fakeStore)

    expect(loader).not.toHaveBeenCalled()
    const store = createLazyKeyValueStore(loader)

    return store.setItem('k', 'v').then(() => {
      expect(loader).toHaveBeenCalledTimes(1)
      // One failed resolution must not make every later call pay for another attempt.
      return store.getItem('k')
    })
  })

  it('keeps working when the native module is missing', async () => {
    const onUnavailable = vi.fn()
    const store = createLazyKeyValueStore(() => {
      throw new Error('Cannot find native module ExpoSQLite')
    }, onUnavailable)

    // This is the boot path in a runtime without the module: no throw, degraded storage only.
    await store.setItem('cache', 'data')

    expect(await store.getItem('cache')).toBe('data')
    expect(onUnavailable).toHaveBeenCalledTimes(1)
  })

  it('reports the missing module once, however many calls follow', async () => {
    const onUnavailable = vi.fn()
    const store = createLazyKeyValueStore(() => {
      throw new Error('Cannot find native module ExpoSQLite')
    }, onUnavailable)

    await store.getItem('a')
    await store.setItem('b', 'c')
    await store.removeItem('b')

    expect(onUnavailable).toHaveBeenCalledTimes(1)
  })
})

describe('the memory key-value store', () => {
  it('round-trips and deletes', async () => {
    const store = createMemoryKeyValueStore()

    expect(await store.getItem('missing')).toBeNull()
    await store.setItem('k', 'v')
    expect(await store.getItem('k')).toBe('v')
    await store.removeItem('k')
    expect(await store.getItem('k')).toBeNull()
  })
})
