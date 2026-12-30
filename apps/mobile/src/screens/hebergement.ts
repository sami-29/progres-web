import type { Accommodation } from '@progres/client'
import { messages, type Locale } from '@progres/i18n'
import type { FreshnessTier } from '@progres/hooks'
import { SCREEN_STATES, type ScreenKind } from './academic'

/** Read-only, with no action: the contract's set plus the enrollment gate. */
export const HEBERGEMENT_STATES: readonly ScreenKind[] = SCREEN_STATES

/** The residence record is Slow: it changes when MESRS records a new year (ADR 0004). */
export const HEBERGEMENT_TIER: FreshnessTier = 'slow'

export interface HebergementText {
  readonly title: string
  readonly empty: string
}

export const hebergementText = (locale: Locale): HebergementText => ({
  title: messages[locale].hebergement.title,
  empty: messages[locale].hebergement.empty,
})

export interface HebergementLabels {
  readonly year: string
  readonly provider: string
  readonly residence: string
  readonly pavilion: string
}

export interface HebergementRow {
  readonly year: string
  readonly provider: string
  readonly residence: string
  readonly pavilion: string
}

export interface HebergementView {
  readonly labels: HebergementLabels
  readonly onRecord: string
  readonly rows: readonly HebergementRow[]
}

/**
 * The accommodation record as MESRS holds it, and nothing more: the renewal POST is out of scope
 * (spec #25, Excluded), so neither state of this screen carries an action.
 */
export function hebergementView(locale: Locale, rows: readonly Accommodation[]): HebergementView {
  const copy = messages[locale].hebergement
  const label = (value: string | null): string => value ?? copy.notProvided

  return {
    onRecord: copy.onRecord,
    labels: {
      year: copy.year,
      provider: copy.provider,
      residence: copy.residence,
      pavilion: copy.pavilion,
    },
    rows: rows.map((row) => ({
      year: label(row.year),
      provider: label(row.provider),
      residence: label(row.residence),
      pavilion: label(row.pavilion),
    })),
  }
}
