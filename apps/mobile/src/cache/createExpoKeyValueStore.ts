/** The part of `expo-sqlite/kv-store` the query-cache persister needs. */
export interface ExpoKeyValueStore {
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  removeItem(key: string): Promise<void>
}

/**
 * The phone's key-value store behind the shared `KeyValueStore` seam. The shared persistence
 * layer is the same one web uses; only the store implementation differs (ADR 0004).
 */
export function createExpoKeyValueStore(store: ExpoKeyValueStore): {
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  removeItem(key: string): Promise<void>
} {
  return {
    getItem: (key) => store.getItem(key),
    setItem: (key, value) => store.setItem(key, value),
    removeItem: (key) => store.removeItem(key),
  }
}
