import { createYearSelectionStore, type KeyValueStore } from '@progres/hooks'
import { describe, expect, it, vi } from 'vitest'
import { CURRENT, OTHER_UUID, UUID, memoryStore } from '../test/fixtures'
import { createLazyKeyValueStore } from './createLazyKeyValueStore'
import { createMobileCacheStore } from './mobileStore'
import { createMobileYearSelection, logoutThenForgetYear } from './yearSelection'

const PREVIOUS = '2025-2026'

describe('mobile shared year selection', () => {
  it('updates synchronously, notifies subscribers, and persists through the lazy Expo Go store', async () => {
    const lazy = createLazyKeyValueStore(
      () => {
        throw new Error('Cannot find native module ExpoSQLite')
      },
      () => undefined,
    )
    const secure = new Map<string, string>()
    const store = createMobileCacheStore(lazy, {
      getItemAsync: async (key) => secure.get(key) ?? null,
      setItemAsync: async (key, value) => {
        secure.set(key, value)
      },
    })

    const selection = createMobileYearSelection(store)
    const listener = vi.fn()
    const unsubscribe = selection.subscribe(listener)

    const writing = selection.choose({ uuid: UUID, diaId: 11, yearCode: PREVIOUS })

    // Synchronous read before the storage promise settles so newly mounted screens never flash the wrong year.
    expect(selection.current(UUID)).toEqual({ uuid: UUID, diaId: 11, yearCode: PREVIOUS })
    expect(listener).toHaveBeenCalledTimes(1)

    await writing
    expect(await createYearSelectionStore({ store }).read(UUID)).toEqual({
      uuid: UUID,
      diaId: 11,
      yearCode: PREVIOUS,
    })

    unsubscribe()
  })

  it('never leaks one student’s selection to another uuid', async () => {
    const store = memoryStore()
    const selection = createMobileYearSelection(store)

    await selection.choose({ uuid: UUID, diaId: 11, yearCode: PREVIOUS })

    expect(selection.current(UUID.toUpperCase())).toEqual({
      uuid: UUID,
      diaId: 11,
      yearCode: PREVIOUS,
    })
    expect(selection.current(OTHER_UUID)).toBeNull()
    expect(await selection.load(OTHER_UUID)).toBeNull()
  })

  it('lets an explicit choose() win over an older in-flight load()', async () => {
    let releaseRead: ((value: string | null) => void) | null = null
    const base = memoryStore()
    await createYearSelectionStore({ store: base }).write({
      uuid: UUID,
      diaId: 12,
      yearCode: CURRENT,
    })

    const slowStore: KeyValueStore = {
      getItem: (key) => {
        // The value on disk when the read starts: the choose() below overwrites it before the
        // read settles, so only the generation guard can keep the older value out.
        const atReadStart = base.getItem(key)
        return new Promise((resolve) => {
          releaseRead = () => resolve(atReadStart)
        })
      },
      setItem: (key, value) => base.setItem(key, value),
      removeItem: (key) => base.removeItem(key),
    }

    const selection = createMobileYearSelection(slowStore)
    const loading = selection.load(UUID)

    await selection.choose({ uuid: UUID, diaId: 11, yearCode: PREVIOUS })
    releaseRead!(null)
    await loading

    expect(selection.current(UUID)?.diaId).toBe(11)
  })

  it('keeps the in-session choice when the store write fails and clears cleanly on logout', async () => {
    const brokenStore: KeyValueStore = {
      getItem: async () => {
        throw new Error('read failed')
      },
      setItem: async () => {
        throw new Error('write failed')
      },
      removeItem: async () => {
        throw new Error('remove failed')
      },
    }

    const selection = createMobileYearSelection(brokenStore)
    const listener = vi.fn()
    selection.subscribe(listener)

    await expect(selection.load(UUID)).resolves.toBeNull()
    await expect(
      selection.choose({ uuid: UUID, diaId: 11, yearCode: PREVIOUS }),
    ).resolves.toBeUndefined()
    expect(selection.current(UUID)?.diaId).toBe(11)

    await expect(selection.clear()).resolves.toBeUndefined()
    expect(selection.current(UUID)).toBeNull()
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('ends the session first and never waits on a clear that stalls (ADR 0004)', async () => {
    const calls: string[] = []
    const stalled = vi.fn(() => {
      calls.push('clear')
      return new Promise<void>(() => undefined)
    })

    await logoutThenForgetYear(
      async () => {
        calls.push('logout')
      },
      { clear: stalled },
    )

    expect(calls).toEqual(['logout', 'clear'])
    expect(stalled).toHaveBeenCalledTimes(1)
  })

  it('still signs out when the clear rejects', async () => {
    const logout = vi.fn(async () => undefined)

    await expect(
      logoutThenForgetYear(logout, { clear: () => Promise.reject(new Error('store locked')) }),
    ).resolves.toBeUndefined()

    expect(logout).toHaveBeenCalledTimes(1)
  })
})
