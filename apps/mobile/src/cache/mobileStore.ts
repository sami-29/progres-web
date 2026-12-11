import type { KeyValueStore } from '@progres/hooks'
import { createExpoKeyValueStore, type ExpoKeyValueStore } from './createExpoKeyValueStore'
import { createDeviceBoundStore } from './deviceBoundStore'
import { createSecureDeviceToken, type TokenStorage } from './deviceToken'

/**
 * The one cache store the app uses: the phone's SQLite key-value store, bound to the device
 * token in secure storage. Every boot, hydration and wipe goes through it, so a copy that
 * arrived from a backup can never be read as a Saved copy (ADR 0004).
 */
export function createMobileCacheStore(
  sqlite: ExpoKeyValueStore,
  tokenStorage: TokenStorage,
): KeyValueStore {
  return createDeviceBoundStore(
    createExpoKeyValueStore(sqlite),
    createSecureDeviceToken(tokenStorage),
  )
}
