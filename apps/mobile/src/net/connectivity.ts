import { UpstreamError } from '@progres/client'

/**
 * React Native core has no connectivity API, so the transport's own failures are the phone's
 * only signal: a request that never reached MESRS means there is no usable connection, while an
 * answer MESRS gave (any status) means the connection worked and the data did not.
 */
export function isOfflineFailure(error: unknown): boolean {
  if (error === null || error === undefined) return false
  // A `TypeError` is what `fetch` raises when the request cannot be made at all.
  if (error instanceof UpstreamError) return error.status === null
  return error instanceof TypeError
}
