import type { Discharge, DischargeStatus } from '@progres/client'
import { messages, type Locale } from '@progres/i18n'
import type { FreshnessTier } from '@progres/hooks'
import { overallDischarge } from '@progres/hooks/discharge'
import { SCREEN_STATES, type ScreenKind } from './academic'

/** The certificate has no write and no data gate: the contract's set plus the enrollment gate. */
export const QUITUS_STATES: readonly ScreenKind[] = SCREEN_STATES

/** The discharge is Slow: it changes on administrative action, not within a session. */
export const QUITUS_TIER: FreshnessTier = 'slow'

/** The five upstream `sit_*` levels, in the order the inventory names them. */
export const DISCHARGE_LEVELS = [
  'department',
  'faculty',
  'library',
  'residence',
  'scholarship',
] as const

export type DischargeLevelName = (typeof DISCHARGE_LEVELS)[number]

export interface QuitusRow {
  readonly level: DischargeLevelName
  readonly label: string
  readonly status: string
  /** A cleared level is only its name; the two others carry their status on a capsule. */
  readonly state: DischargeStatus
  /** The rejection motif is upstream data: shown as sent, in its own script. */
  readonly reason: string | null
}

export interface QuitusView {
  readonly reasonLabel: string
  /** The certificate as a whole, in one sentence. */
  readonly standing: string
  readonly rows: readonly QuitusRow[]
}

export interface QuitusText {
  readonly title: string
  readonly empty: string
}

export const quitusText = (locale: Locale): QuitusText => ({
  title: messages[locale].discharge.title,
  empty: messages[locale].discharge.empty,
})

/**
 * The certificate the client hands back, one row per level. `/quitus` answers an array of at most
 * one element and the client reads its first element before this view sees it, so all five
 * `sit_*` statuses and their `sit_*_motif_rejet` reasons are present here.
 */
export function quitusView(locale: Locale, discharge: Discharge): QuitusView {
  const copy = messages[locale].discharge
  const statusOf = (status: DischargeStatus): string => copy[status]
  const overall = overallDischarge(discharge)

  return {
    reasonLabel: copy.reason,
    // "Cleared" is a sentence of its own; the other two need the title.
    standing: overall === 'cleared' ? copy.cleared : `${copy.title}\n${copy[overall]}`,
    rows: DISCHARGE_LEVELS.map((level) => ({
      level,
      label: copy[level],
      status: statusOf(discharge[level].status),
      state: discharge[level].status,
      reason: discharge[level].rejectionReason,
    })),
  }
}
