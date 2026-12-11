import type { ExpoKeyValueStore } from './createExpoKeyValueStore'

/**
 * A store that resolves its real implementation on first use instead of at import.
 *
 * `expo-sqlite/kv-store` calls `requireNativeModule('ExpoSQLite')` as soon as the module is
 * imported, so importing it at the top of the app makes the whole app fail to boot in a runtime
 * that does not bundle that native module (Expo Go does not promise it; a development build
 * always has it). Resolving lazily means a runtime without SQLite still starts, and loses only
 * the Saved copy across restarts, which is better than a white screen.
 */
export function createLazyKeyValueStore(
  loader: () => ExpoKeyValueStore,
  onUnavailable: (error: unknown) => void = (error) =>
    console.warn('The SQLite key-value store is unavailable; the Saved copy will not survive a restart', error),
): ExpoKeyValueStore {
  let resolved: ExpoKeyValueStore | null = null

  const store = (): ExpoKeyValueStore => {
    if (resolved === null) {
      try {
        resolved = loader()
      } catch (error) {
        onUnavailable(error)
        resolved = createMemoryKeyValueStore()
      }
    }
    return resolved
  }

  return {
    getItem: (key) => store().getItem(key),
    setItem: (key, value) => store().setItem(key, value),
    removeItem: (key) => store().removeItem(key),
  }
}

/** Last-resort store: the Saved copy lives for this launch only. */
export function createMemoryKeyValueStore(): ExpoKeyValueStore {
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
