import { CACHE_OWNER_KEY, CACHE_STORAGE_KEY, type KeyValueStore } from '@progres/hooks'
import type { DeviceToken } from './deviceToken'

/** The two keys the query cache writes; a restore must not bring either back to life. */
const CACHE_KEYS = [CACHE_STORAGE_KEY, CACHE_OWNER_KEY]

/**
 * The phone's key-value store, bound to the device that wrote it (ADR 0004).
 *
 * A backup restore brings the SQLite file but not the secure-storage token, because Apple
 * documents `THIS_DEVICE_ONLY` items as not migrating when another device's backup is restored.
 * So a cache that is on the phone without its token arrived from a backup restore, and it is
 * wiped before anything can read it — a restored phone signs out instead of showing the previous
 * student's Saved copy. The SQLite file itself is excluded from Android backup in `app.json`;
 * iOS keeps `Documents/SQLite` in the backup set, where this check is the mitigation (ADR 0004).
 * A direct iOS device-to-device transfer is not documented to drop the token (ADR 0004).
 */
export function createDeviceBoundStore(store: KeyValueStore, token: DeviceToken): KeyValueStore {
  let bound: Promise<void> | null = null

  const bind = async (): Promise<void> => {
    if ((await token.read()) !== null) return
    for (const key of CACHE_KEYS) {
      if ((await store.getItem(key)) !== null) await store.removeItem(key)
    }
    await token.write()
  }

  /** Runs once: every read and write waits for the device check, and a failure is retried. */
  const ensure = (): Promise<void> => {
    if (bound !== null) return bound
    const current = bind()
    bound = current
    // A failed check is retried by the next call; a successful one is never repeated.
    void current.catch(() => {
      if (bound === current) bound = null
    })
    return current
  }

  return {
    getItem: async (key) => {
      await ensure()
      return store.getItem(key)
    },
    setItem: async (key, value) => {
      await ensure()
      await store.setItem(key, value)
    },
    removeItem: async (key) => {
      await ensure()
      await store.removeItem(key)
    },
  }
}
