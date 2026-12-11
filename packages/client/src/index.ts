export { matchAllowedRoute } from './allowlist'
export {
  ALLOWED_ROUTES,
  UPSTREAM_HOST,
  UPSTREAM_ORIGIN,
} from './generated/allowlist'
export type {
  AllowedRoute,
  Evidence,
  HttpMethod,
  RateLimitBucket,
} from './generated/allowlist'

export * from './domain/ids'
export * from './domain/normalize'
export * from './domain/types'
export type {
  Wire,
  WireAnnualReport,
  WireDia,
  WireDischarge,
  WireExam,
  WireIndividu,
  WireLoginResponse,
  WireNoteCc,
  WireNoteExamen,
  WirePeriod,
  WireSubjectSchedule,
} from './wire'

export { cookieAuth, tokenAuth } from './auth'
export type { AuthStrategy } from './auth'
export { createProgresClient } from './client'
export type {
  FetchLike,
  LoginCredentials,
  ProgresClient,
  ProgresClientOptions,
} from './client'
export {
  InvalidCredentialsError,
  ProgresClientError,
  RequestTimeoutError,
  SessionEndedError,
  TooManyAttemptsError,
  UpstreamError,
} from './errors'
export { jwtExpiry } from './jwt'
export {
  browserSessionStore,
  parseStoredIdentity,
  SESSION_EXPIRY_MARGIN_MS,
  SESSION_IDLE_LIMIT_MS,
  SESSION_STORAGE_KEY,
  sessionIsLive,
} from './session'
export type {
  CredentialStore,
  SessionIdentity,
  SessionStore,
  StorageLike,
} from './session'
