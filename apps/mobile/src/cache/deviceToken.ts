/** The secure-store key of the device token. Keys may contain dots (expo-secure-store). */
export const CACHE_DEVICE_TOKEN_KEY = 'progres.cache.device'

/** The part of the secure store the token needs, so tests supply an in-memory fake. */
export interface TokenStorage {
  getItemAsync(key: string): Promise<string | null>
  setItemAsync(key: string, value: string): Promise<void>
}

export interface DeviceToken {
  /** The token this device wrote, or null when it has none: a first launch or a restore. */
  read(): Promise<string | null>
  /** Writes a fresh token and resolves to it. */
  write(): Promise<string>
}

/** Enough to tell one install from another; it is not a secret, so `Math.random` will do. */
const randomToken = (): string =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`

/**
 * The phone's own marker, kept in secure storage because those entries are `THIS_DEVICE_ONLY` on
 * iOS and excluded from Android Auto Backup, so a backup restore does not bring one back (ADR
 * 0003, ADR 0004). It is an identifier, not a secret: what matters is whether this device has
 * one at all.
 */
export function createSecureDeviceToken(
  storage: TokenStorage,
  newValue: () => string = randomToken,
): DeviceToken {
  return {
    read: () => storage.getItemAsync(CACHE_DEVICE_TOKEN_KEY),
    write: async () => {
      const value = newValue()
      await storage.setItemAsync(CACHE_DEVICE_TOKEN_KEY, value)
      return value
    },
  }
}
