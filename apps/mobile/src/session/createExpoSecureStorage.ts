import type { SecureStorage } from './secureSessionStore'

/** The part of expo-secure-store that carries the iOS accessibility option. */
export interface SecureStoreLike {
  getItemAsync(key: string): Promise<string | null>
  setItemAsync(
    key: string,
    value: string,
    options?: { readonly keychainAccessible?: number },
  ): Promise<void>
  deleteItemAsync(key: string): Promise<void>
}

interface Options {
  readonly store: SecureStoreLike
  readonly platform: string
  /** `SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY`: same unlock semantics, no migration. */
  readonly thisDeviceOnly: number
}

/**
 * iOS entries are readable only on the device that wrote them, so restoring a backup
 * fails closed to sign-out instead of restoring the Credential. Android exclusion from
 * Auto Backup stays the config plugin's job (see the note in `expoSecureStorage.ts`).
 */
export function createExpoSecureStorage({
  store,
  platform,
  thisDeviceOnly,
}: Options): SecureStorage {
  return {
    getItemAsync: (key) => store.getItemAsync(key),
    setItemAsync: (key, value) =>
      platform === 'ios'
        ? store.setItemAsync(key, value, { keychainAccessible: thisDeviceOnly })
        : store.setItemAsync(key, value),
    deleteItemAsync: (key) => store.deleteItemAsync(key),
  }
}
