import type { Platform } from './isolation'

export type QueryStatus = 'pending' | 'success' | 'error'

export interface ScreenQueryResult<T> {
  readonly status: QueryStatus
  readonly data?: T | null
  readonly error?: unknown
  /** `dataUpdatedAt` from TanStack Query; the date the banner shows. */
  readonly dataUpdatedAt?: number
}

/** `saved` is mobile only: the session ended and the cache is a read-only Saved copy. */
export type SessionState = 'live' | 'saved'

export interface ScreenGate {
  readonly reason: string
}

export interface ScreenStateInput<T> {
  readonly query: ScreenQueryResult<T>
  readonly session: SessionState
  readonly online: boolean
  readonly now: number
  readonly staleTime: number
  readonly platform: Platform
  readonly gate?: ScreenGate | null
}

export type ScreenState<T> =
  | { readonly kind: 'loading' }
  | { readonly kind: 'empty' }
  | { readonly kind: 'error'; readonly error: unknown }
  | {
      readonly kind: 'cached'
      readonly data: T
      readonly fetchedAt: number
      readonly reason: 'stale' | 'offline'
    }
  | {
      readonly kind: 'saved-copy'
      readonly data: T | null
      readonly fetchedAt: number | null
    }
  | {
      readonly kind: 'gated'
      readonly reason: string
      readonly data: T | null
      readonly fetchedAt: number | null
    }
  | { readonly kind: 'ready'; readonly data: T; readonly fetchedAt: number }

const hasData = <T>(value: T | null | undefined): value is T => {
  if (value === null || value === undefined) return false
  return !(Array.isArray(value) && value.length === 0)
}

/**
 * One declared state from the query result, the session, connectivity and cache age.
 * Resolution order is Saved copy, Gated, then data: a failed refetch over data stays Cached.
 */
export function resolveScreenState<T>(input: ScreenStateInput<T>): ScreenState<T> {
  const data = input.query.data
  const present = hasData(data)
  const fetchedAt = input.query.dataUpdatedAt ?? 0

  if (input.session === 'saved') {
    // Web keeps no data after a session; only the mobile Saved copy survives.
    if (input.platform !== 'mobile') {
      return { kind: 'gated', reason: 'signed-out', data: null, fetchedAt: null }
    }
    return {
      kind: 'saved-copy',
      data: present ? data : null,
      fetchedAt: present ? fetchedAt : null,
    }
  }

  const gate = input.gate ?? null
  if (gate !== null) {
    return {
      kind: 'gated',
      reason: gate.reason,
      data: present ? data : null,
      fetchedAt: present ? fetchedAt : null,
    }
  }

  if (present) {
    if (!input.online) return { kind: 'cached', reason: 'offline', data, fetchedAt }
    // A failed refetch over data stays Cached, even when the last success is still within its tier.
    if (input.query.status === 'error') return { kind: 'cached', reason: 'stale', data, fetchedAt }
    const hasAge = input.query.dataUpdatedAt !== undefined
    const fresh =
      input.staleTime === Number.POSITIVE_INFINITY || (hasAge && input.now - fetchedAt < input.staleTime)
    if (fresh) return { kind: 'ready', data, fetchedAt }
    return { kind: 'cached', reason: 'stale', data, fetchedAt }
  }

  if (input.query.status === 'pending') return { kind: 'loading' }
  if (input.query.status === 'error') return { kind: 'error', error: input.query.error }
  return { kind: 'empty' }
}

/** Writes are allowed only on a live, online, fresh state; nothing is queued elsewhere. */
export const canWriteInState = (state: ScreenState<unknown>): boolean => state.kind === 'ready'
