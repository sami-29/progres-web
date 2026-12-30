import type { ScreenState } from '@progres/hooks'
import { interpolate, messages, type Locale } from '@progres/i18n'
import { formatDate } from '@progres/i18n'
import { notSavedText } from './model'

/** The state contract's one declared state per screen (ADR 0006, inventory). */
export type ScreenKind =
  | 'loading'
  | 'empty'
  | 'error'
  | 'cached'
  | 'saved-copy'
  | 'gated'
  | 'ready'

/** The four catalogue strings every academic screen words its own way. */
export interface ChromeCopy {
  readonly title: string
  readonly errorDetail: string
  readonly offlineDetail: string
  readonly cachedStale: string
}

/**
 * What the shared chrome of a screen renders: the title, the dated banner of Cached data, the
 * plain cause and retry of Error, the gate's reason and what an Empty names. The Saved copy
 * banner is not here: the shell mounts it once above the tabs (ADR 0004).
 */
export interface ScreenChrome {
  readonly kind: ScreenKind
  readonly title: string
  readonly banner: string | null
  readonly cause: string | null
  readonly retry: string | null
  readonly gate: string | null
  readonly empty: string | null
}

export interface ChromeInput {
  /** The resolved state, which decides the banner, the cause and the retry. */
  readonly state: ScreenState<unknown>
  /** The state the screen shows: `empty` also covers a ready screen with no rows. */
  readonly kind: ScreenKind
  readonly locale: Locale
  readonly online: boolean
  readonly copy: ChromeCopy
  readonly emptyText?: string | null
  readonly gateText?: string | null
}

/**
 * One wording for the states every screen shares. Nothing here reads the upstream body: a cause
 * is always the catalogue's own sentence, and an Empty never offers a retry.
 */
export function screenChrome(input: ChromeInput): ScreenChrome {
  const copy = messages[input.locale]
  const { state } = input
  const banner =
    state.kind === 'cached'
      ? interpolate(
          state.reason === 'offline' ? copy.banner.offline : input.copy.cachedStale,
          { date: formatDate(input.locale, state.fetchedAt) },
        )
      : null
  const failed = state.kind === 'error'
  const gate = notSavedText(state, input.locale) ?? input.gateText ?? null

  return {
    kind: input.kind,
    title: input.copy.title,
    banner: input.kind === 'cached' ? banner : null,
    cause: failed ? (input.online ? input.copy.errorDetail : input.copy.offlineDetail) : null,
    retry: failed ? copy.state.retry : null,
    gate: input.kind === 'gated' ? gate : null,
    empty: input.kind === 'empty' ? (input.emptyText ?? null) : null,
  }
}
