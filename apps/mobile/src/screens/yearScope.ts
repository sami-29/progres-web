import type { Enrollment } from '@progres/client'
import { isHistoricalYear, orderEnrollments, type ScreenGate } from '@progres/hooks'
import { interpolate, messages, pickLocalized, type Locale } from '@progres/i18n'


/**
 * The year every academic screen reads: the enrolled years the cache or MESRS gave, the current
 * academic year, and the one enrolment the student is reading (ADR 0006, ticket #35).
 */
export interface YearScope {
  readonly enrollments: readonly Enrollment[]
  readonly currentYearCode: string | null
  readonly selected: { readonly diaId: number; readonly yearCode: string | null } | null
}

export interface GateView {
  readonly reason: string
  readonly action: string | null
}

/** One enrolment as the year bar offers it: the year, and the student's own filière label. */
export interface YearOption {
  readonly diaId: number
  readonly yearCode: string | null
  readonly label: string
}

/** No enrolment is the year bar's gate, not an empty screen: nothing was asked of MESRS. */
export const scopeGate = (scope: YearScope): ScreenGate | null => {
  if (scope.enrollments.length === 0) return { reason: 'no-enrolment' }
  if (scope.selected !== null && isHistoricalYear(scope.selected.yearCode, scope.currentYearCode)) {
    return { reason: 'historical-year' }
  }
  return null
}

/** The gate's own copy: always a reason, and the one action that leaves it. */
export function gateView(scope: YearScope, locale: Locale): GateView | null {
  const gate = scopeGate(scope)
  if (gate === null) return null
  const copy = messages[locale].gates

  if (gate.reason === 'no-enrolment') {
    return {
      reason:
        scope.currentYearCode === null
          ? copy.noEnrolmentNoYear
          : interpolate(copy.noEnrolment, { year: scope.currentYearCode }),
      action: copy.noEnrolmentAction,
    }
  }

  const current = scope.enrollments.some((entry) => entry.yearCode === scope.currentYearCode)
  return {
    reason: interpolate(copy.historicalYear, { year: scope.selected?.yearCode ?? '' }),
    action: current ? copy.historicalYearAction : null,
  }
}

/**
 * The years the selector offers: the current one first, then the past years newest first. In a
 * Saved copy these are exactly the cached enrolments, and nothing is fetched to extend them.
 */
export function yearOptions(scope: YearScope, locale: Locale): readonly YearOption[] {
  return orderEnrollments(scope.enrollments, scope.currentYearCode).map((entry) => ({
    diaId: entry.id,
    yearCode: entry.yearCode,
    label: pickLocalized(entry.program.field, locale) ?? '',
  }))
}

export const yearChooserNeeded = (scope: YearScope): boolean =>
  scope.enrollments.length > 1

/**
 * A student with one enrolment sees a fixed label, never a picker (inventory, ticket #35).
 * `null` when there is nothing to name, or when a picker is the right control instead.
 */
export function yearLabel(scope: YearScope, locale: Locale): string | null {
  const options = yearOptions(scope, locale)
  const only = options.length === 1 ? options[0] : undefined
  if (only === undefined) return null
  const parts = [messages[locale].yearSelector.label, only.yearCode ?? '']
  if (only.label !== '') parts.push(only.label)
  return parts.join(' ').trim()
}
