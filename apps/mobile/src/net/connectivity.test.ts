import { RequestTimeoutError, SessionEndedError, UpstreamError } from '@progres/client'
import { describe, expect, it } from 'vitest'
import { isOfflineFailure } from './connectivity'

describe('whether a failure means the phone is offline', () => {
  it('treats a dead connection as offline', () => {
    expect(isOfflineFailure(new TypeError('Network request failed'))).toBe(true)
    expect(isOfflineFailure(new RequestTimeoutError())).toBe(true)
    // A request that never reached MESRS carries no status.
    expect(isOfflineFailure(new UpstreamError(null))).toBe(true)
  })

  it('does not blame the connection for an answer MESRS gave', () => {
    expect(isOfflineFailure(new UpstreamError(500))).toBe(false)
    expect(isOfflineFailure(new UpstreamError(403))).toBe(false)
    expect(isOfflineFailure(new SessionEndedError())).toBe(false)
  })

  it('does not call a successful read offline', () => {
    expect(isOfflineFailure(undefined)).toBe(false)
    expect(isOfflineFailure(null)).toBe(false)
  })
})
