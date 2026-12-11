import { describe, expect, it, vi } from 'vitest'
import { createExpoSecureStorage, type SecureStoreLike } from './createExpoSecureStorage'

const THIS_DEVICE_ONLY = 42

// The values are sentinels, not the real security constants: the point is that the
// production wiring forwards whatever `expo-secure-store` exports, whichever value it is.
const expoModule = vi.hoisted(() => {
  const writes: Array<{ key: string; value: string; options?: unknown }> = []
  return {
    writes,
    WHEN_UNLOCKED: 111,
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 222,
    getItemAsync: async () => null,
    setItemAsync: async (key: string, value: string, options?: unknown) => {
      writes.push({ key, value, options })
    },
    deleteItemAsync: async () => {},
  }
})

vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }))
vi.mock('expo-secure-store', () => expoModule)

const fakeStore = () => {
  const writes: Array<{ key: string; value: string; options?: unknown }> = []
  const store: SecureStoreLike = {
    getItemAsync: async () => null,
    setItemAsync: async (key, value, options) => {
      writes.push({ key, value, options })
    },
    deleteItemAsync: async () => {},
  }
  return { store, writes }
}

describe('expo secure storage adapter', () => {
  it('marks iOS entries this-device-only, so a restored backup signs out', async () => {
    const { store, writes } = fakeStore()

    await createExpoSecureStorage({
      store,
      platform: 'ios',
      thisDeviceOnly: THIS_DEVICE_ONLY,
    }).setItemAsync('progres.session', 'value')

    expect(writes).toEqual([
      {
        key: 'progres.session',
        value: 'value',
        options: { keychainAccessible: THIS_DEVICE_ONLY },
      },
    ])
  })

  it('leaves Android writes unchanged; Auto Backup is excluded by the config plugin', async () => {
    const { store, writes } = fakeStore()

    await createExpoSecureStorage({
      store,
      platform: 'android',
      thisDeviceOnly: THIS_DEVICE_ONLY,
    }).setItemAsync('progres.session', 'value')

    expect(writes).toEqual([
      { key: 'progres.session', value: 'value', options: undefined },
    ])
  })

  it('reads and deletes without storage options', async () => {
    const calls: string[] = []
    const store: SecureStoreLike = {
      getItemAsync: async (key) => {
        calls.push(`get:${key}`)
        return 'stored'
      },
      setItemAsync: async () => {},
      deleteItemAsync: async (key) => {
        calls.push(`delete:${key}`)
      },
    }
    const adapter = createExpoSecureStorage({
      store,
      platform: 'ios',
      thisDeviceOnly: THIS_DEVICE_ONLY,
    })

    await expect(adapter.getItemAsync('progres.session')).resolves.toBe('stored')
    await adapter.deleteItemAsync('progres.session')
    expect(calls).toEqual(['get:progres.session', 'delete:progres.session'])
  })
})

describe('production wiring', () => {
  it("forwards expo-secure-store's this-device-only constant to iOS writes", async () => {
    expect(expoModule.WHEN_UNLOCKED_THIS_DEVICE_ONLY).not.toBe(
      expoModule.WHEN_UNLOCKED,
    )

    const { expoSecureStorage } = await import('./expoSecureStorage')
    expoModule.writes.length = 0

    await expoSecureStorage.setItemAsync('progres.session', 'value')

    expect(expoModule.writes).toEqual([
      {
        key: 'progres.session',
        value: 'value',
        options: {
          keychainAccessible: expoModule.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
        },
      },
    ])
  })
})
