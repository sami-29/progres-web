/** Every failure the client raises is one of these, so callers never match on message text. */
export class ProgresClientError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'ProgresClientError'
  }
}

/** A wrong password and a rejected second factor are deliberately the same error (ADR 0003). */
export class InvalidCredentialsError extends ProgresClientError {
  constructor() {
    super('MESRS rejected the credentials')
    this.name = 'InvalidCredentialsError'
  }
}

export class TooManyAttemptsError extends ProgresClientError {
  readonly retryAfterSeconds: number | null

  constructor(retryAfterSeconds: number | null = null) {
    super('Too many sign-in attempts')
    this.name = 'TooManyAttemptsError'
    this.retryAfterSeconds = retryAfterSeconds
  }
}

export class UpstreamError extends ProgresClientError {
  readonly status: number | null

  constructor(status: number | null, options?: { cause?: unknown }) {
    super(status === null ? 'MESRS could not be reached' : `MESRS answered ${status}`, options)
    this.name = 'UpstreamError'
    this.status = status
  }
}

export class SessionEndedError extends ProgresClientError {
  constructor() {
    super('The session ended')
    this.name = 'SessionEndedError'
  }
}

/** A hung request is cancelled, never retried automatically (spec, retries). */
export class RequestTimeoutError extends UpstreamError {
  constructor() {
    super(null)
    this.name = 'RequestTimeoutError'
    this.message = 'MESRS did not answer in time'
  }
}
