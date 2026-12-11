import { QueryClient, type QueryFunctionContext } from '@tanstack/query-core'
import {
  RequestTimeoutError,
  SessionEndedError,
  UpstreamError,
  type SessionIdentity,
} from '@progres/client'
import { staleTimeFor, type FreshnessTier } from './freshness'
import type { QueryKey } from './keys'

/** The persisted cache keeps 30 days of query data (ADR 0004). */
export const QUERY_CACHE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000

/** The slice of the client the query layer reads; the rest of `ProgresClient` fits it too. */
export interface SessionSource {
  session(): SessionIdentity | null
  onSessionEnded(listener: (identity: SessionIdentity) => void): () => void
}

/** Raised inside a query function when the session has gone; it never reaches a request. */
export class NoLiveSessionError extends Error {
  constructor() {
    super('No live session')
    this.name = 'NoLiveSessionError'
  }
}

/**
 * Only network failures and 5xx are retried, at most twice. A session end, a timeout, a 4xx or
 * a malformed request is never repeated (ADR 0004, ADR 0003).
 */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= 2) return false
  if (error instanceof SessionEndedError || error instanceof RequestTimeoutError) return false
  if (error instanceof NoLiveSessionError) return false
  if (error instanceof UpstreamError) return error.status === null || error.status >= 500
  return false
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        networkMode: 'offlineFirst',
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
        refetchInterval: false,
        // `gcTime` cannot hold 30 days: setTimeout overflows above 2^31-1 ms and would collect
        // the entry at once. Keep entries for the session; persistence enforces the 30-day age.
        gcTime: Number.POSITIVE_INFINITY,
        retry: shouldRetryQuery,
      },
    },
  })
}

export interface ProgresQuerySpec<T> {
  readonly key: QueryKey
  readonly tier: FreshnessTier
  readonly fetch: (context: {
    readonly session: SessionIdentity
    readonly signal: AbortSignal
  }) => Promise<T>
}

export interface ProgresQueryOptions<T> {
  readonly queryKey: QueryKey
  readonly queryFn: (context: QueryFunctionContext<QueryKey>) => Promise<T>
  readonly staleTime: number
  readonly enabled: boolean
}

/**
 * A query reads only under a live session: `enabled` keeps React from starting it, and the
 * query function re-checks at execution time so a session that ended in between sends nothing.
 */
export function createProgresQueryOptions<T>(
  client: SessionSource,
  spec: ProgresQuerySpec<T>,
): ProgresQueryOptions<T> {
  const session = client.session()
  const liveStudent = session === null ? null : session.uuid.toLowerCase()
  return {
    queryKey: spec.key,
    staleTime: staleTimeFor(spec.tier),
    enabled: liveStudent !== null && spec.key[1] === liveStudent,
    queryFn: async ({ signal }) => {
      const current = client.session()
      if (current === null) throw new NoLiveSessionError()
      // A key factory held from an earlier student must not fetch under the live student.
      if (spec.key[1] !== current.uuid.toLowerCase()) throw new NoLiveSessionError()
      return spec.fetch({ session: current, signal })
    },
  }
}
