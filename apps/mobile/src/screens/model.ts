import type { LocalizedText } from '@progres/client'
import {
  resolveScreenState,
  type ScreenGate,
  type ScreenQueryResult,
  type ScreenState,
  type SessionState,
} from '@progres/hooks'
import { messages, type Locale } from '@progres/i18n'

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

/** The gate on a screen the student never opened while signed in: the Saved copy does not hold it. */
export const NOT_SAVED = 'not-saved'

/**
 * The shared resolver, on the mobile platform, so a Saved copy reads its cached data. A Saved copy
 * with nothing to show has to say why: MESRS had answered "nothing" (Empty), or the screen was
 * never read before the session ended (Gated on `NOT_SAVED`).
 */
export const resolveState = <T>(input: QueryInput<T>): ScreenState<T> => {
  const state = resolveScreenState({
    query: input.query,
    session: input.session,
    online: input.online,
    now: input.now,
    staleTime: input.staleTime,
    platform: 'mobile',
    gate: input.gate,
  })
  if (state.kind !== 'saved-copy' || state.data !== null) return state
  // An answer is dated. `readThroughCache` calls a cache miss a success too, with no date on it.
  const { status, data, dataUpdatedAt } = input.query
  const answered = status === 'success' && data !== undefined && dataUpdatedAt !== undefined
  return answered
    ? { kind: 'empty' }
    : { kind: 'gated', reason: NOT_SAVED, data: null, fetchedAt: null }
}

/** The words for a screen the Saved copy does not hold; `null` for every other state. */
export const notSavedText = (state: ScreenState<unknown>, locale: Locale): string | null =>
  state.kind === 'gated' && state.reason === NOT_SAVED ? messages[locale].savedCopy.notSaved : null

/** A state that shows MESRS's own answer, so an answer with no rows in it is an Empty. */
export const showsAnswer = (state: ScreenState<unknown>): boolean =>
  state.kind === 'ready' || state.kind === 'cached' || state.kind === 'saved-copy'

/** The rows a state still renders: ready, cached, saved and gated all keep their data. */
export const stateData = <T>(state: ScreenState<T>): T | null =>
  state.kind === 'ready' ||
  state.kind === 'cached' ||
  state.kind === 'saved-copy' ||
  state.kind === 'gated'
    ? state.data
    : null

