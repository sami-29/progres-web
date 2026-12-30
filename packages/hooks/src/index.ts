/**
 * Every query key begins with this prefix, then the student's uuid (ADR 0004).
 * Web and mobile share the prefix so one cache contract serves both clients.
 */
export {
  createStudentKeys,
  InvalidStudentUuidError,
  isNoStudentKey,
  NO_STUDENT,
  noStudentKey,
  normaliseStudentUuid,
  QUERY_KEY_PREFIX,
} from './keys'
export type { AcademicScope, QueryKey, StudentKeys } from './keys'
export { resolveFreshnessTier, staleTimeFor, TIER_STALE_TIME } from './freshness'
export type { FreshnessTier } from './freshness'
export {
  createProgresQueryOptions,
  createQueryClient,
  NoLiveSessionError,
  QUERY_CACHE_MAX_AGE_MS,
  shouldRetryQuery,
} from './queries'
export type { ProgresQueryOptions, ProgresQuerySpec, SessionSource } from './queries'
export {
  browserKeyValueStore,
  CACHE_SCHEMA_VERSION,
  CACHE_STORAGE_KEY,
  createKeyValuePersister,
  createQueryPersistence,
  indexedDbStore,
} from './persistence'
export type { KeyValueStore, QueryPersistence, QueryPersistenceOptions } from './persistence'
export { bindSessionCache, CACHE_OWNER_KEY, cacheOwner, createCacheIsolation } from './isolation'
export type {
  CacheOwner,
  CacheIsolation,
  CacheIsolationOptions,
  Platform,
  SessionCacheBinding,
  SessionCacheOptions,
} from './isolation'
export {
  accommodationPayload,
  buildCardQrPayloads,
  confirmedCards,
  confirmedCardsOf,
  hasSetramCard,
  inscriptionPayload,
  readCardsCopy,
  readTransportFacts,
  refreshCards,
  transportPayload,
} from './cards'
export type {
  CardFacts,
  CardQrOptions,
  CardQrPayloads,
  CardsClient,
  CardsCopy,
  ConfirmedCards,
  TransportFacts,
} from './cards'
export { unitNature } from './releve'
export {
  MODULE_HUES,
  moduleHue,
  moduleKey,
  passes,
  sameModule,
  subjectKey,
} from './grades'
export { findModuleGrades, joinModuleGrades, type ModuleGrades } from './moduleGrades'
export { canWriteInState, resolveScreenState } from './state'
export type {
  QueryStatus,
  ScreenGate,
  ScreenQueryResult,
  ScreenState,
  ScreenStateInput,
  SessionState,
} from './state'
export { useProgresQuery, useProgresSession } from './react'
export {
  createYearSelectionStore,
  isHistoricalYear,
  orderEnrollments,
  resolveYearSelection,
  YEAR_SELECTION_STORAGE_KEY,
} from './selection'
export type {
  SelectableEnrollment,
  YearSelection,
  YearSelectionInput,
  YearSelectionStore,
  YearSelectionStoreOptions,
} from './selection'
export { startQueryCache } from './runtime'
export type { RunningQueryCache, StartQueryCacheOptions } from './runtime'
