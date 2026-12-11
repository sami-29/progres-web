import type { LocalizedText } from '@progres/client'
import {
  resolveScreenState,
  type ScreenGate,
  type ScreenQueryResult,
  type ScreenState,
  type SessionState,
} from '@progres/hooks'

/**
 * What every academic screen model is given: the one query result the screen reads, whether a
 * session is still live, the connection, the clock and the freshness tier (ADR 0006).
 */
export interface QueryInput<T> {
  readonly query: ScreenQueryResult<T>
  readonly session: SessionState
  readonly online: boolean
  readonly now: number
  readonly staleTime: number
  readonly gate: ScreenGate | null
}

/** The shared resolver, on the mobile platform, so a Saved copy reads its cached data. */
export const resolveState = <T>(input: QueryInput<T>): ScreenState<T> =>
  resolveScreenState({
    query: input.query,
    session: input.session,
    online: input.online,
    now: input.now,
    staleTime: input.staleTime,
    platform: 'mobile',
    gate: input.gate,
  })

/** The rows a state still renders: ready, cached, saved and gated all keep their data. */
export const stateData = <T>(state: ScreenState<T>): T | null =>
  state.kind === 'ready' ||
  state.kind === 'cached' ||
  state.kind === 'saved-copy' ||
  state.kind === 'gated'
    ? state.data
    : null

