import {
  createProgresClient,
  tokenAuth,
  UPSTREAM_ORIGIN,
  type FetchLike,
  type ProgresClient,
} from '@progres/client'
import {
  createSecureSessionStore,
  type SecureStorage,
} from './session/secureSessionStore'

/**
 * The phone talks to MESRS directly: the upstream sends no CORS headers, which only
 * binds browsers. The Credential lives in secure storage, never in app state (ADR 0003).
 */
export function createMobileClient(
  storage: SecureStorage,
  fetchImpl?: FetchLike,
): ProgresClient {
  const store = createSecureSessionStore(storage)
  return createProgresClient({
    baseUrls: { progres: UPSTREAM_ORIGIN },
    auth: tokenAuth(store),
    store,
    ...(fetchImpl === undefined ? {} : { fetch: fetchImpl }),
  })
}
