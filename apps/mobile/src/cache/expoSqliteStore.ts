import type { ExpoKeyValueStore } from './createExpoKeyValueStore'
import { createLazyKeyValueStore } from './createLazyKeyValueStore'
import { createMobileCacheStore } from './mobileStore'
import { expoSecureStorage } from '../session/expoSecureStorage'

/**
 * `expo-sqlite/kv-store` is the SQLite-backed key-value store the ADR names for the mobile
 * query cache. It is wiped by the cache isolation layer on logout or a different uuid, and it
 * never receives the Credential: that stays in secure storage (ADR 0003, ADR 0004).
 *
 * The database lands in `Documents/SQLite` (iOS) and `files/SQLite` (Android), both inside the
 * platform backup set. Android excludes the whole app from Auto Backup in `app.json`; iOS cannot
 * exclude a directory from `app.json`, so there the device token is what a restore meets: the
 * restored phone finds no token and wipes the copy instead of showing the previous student's
 * Saved copy (see `mobileStore.ts` and ADR 0004).
 *
 * The module is resolved on first use rather than at import. Importing it throws in a runtime
 * that does not bundle the ExpoSQLite native module, and a throw at import stops the whole app
 * from booting; resolved this way, such a runtime still starts and loses only the Saved copy
 * across restarts. See `createLazyKeyValueStore`.
 */
const sqliteStore = createLazyKeyValueStore(() => {
  const loaded = require('expo-sqlite/kv-store') as { default?: ExpoKeyValueStore }
  return (loaded.default ?? loaded) as ExpoKeyValueStore
})

export const expoKeyValueStore = createMobileCacheStore(sqliteStore, expoSecureStorage)
