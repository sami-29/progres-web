/**
 * The framework-free surface of the query layer: what a Preact or native screen can use without
 * pulling React in. `@progres/hooks` re-exports the same symbols for React callers.
 */
export type { QueryClient } from '@tanstack/query-core'
export { createProgresQueryOptions, createQueryClient, shouldRetryQuery } from './queries'
export type { ProgresQueryOptions, ProgresQuerySpec, SessionSource } from './queries'
export {
  createStudentKeys,
  isNoStudentKey,
  NO_STUDENT,
  noStudentKey,
  normaliseStudentUuid,
  QUERY_KEY_PREFIX,
} from './keys'
export { createYearSelectionStore, orderEnrollments, resolveYearSelection } from './selection'
export type { QueryKey, StudentKeys } from './keys'
export type {
  SelectableEnrollment,
  YearSelection,
  YearSelectionStore,
} from './selection'
export { resolveScreenState, canWriteInState } from './state'
export type { ScreenQueryResult, ScreenState } from './state'
export { staleTimeFor, resolveFreshnessTier, TIER_STALE_TIME } from './freshness'
export type { FreshnessTier } from './freshness'
export { startQueryCache } from './runtime'
export type { RunningQueryCache, StartQueryCacheOptions } from './runtime'
export {
  browserKeyValueStore,
  CACHE_STORAGE_KEY,
  createQueryPersistence,
  indexedDbStore,
} from './persistence'
export type { KeyValueStore } from './persistence'
export { CACHE_OWNER_KEY, createCacheIsolation } from './isolation'
