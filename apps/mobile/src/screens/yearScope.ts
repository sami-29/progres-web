import type { Enrollment } from '@progres/client'
import { isHistoricalYear, orderEnrollments, type ScreenGate } from '@progres/hooks'
import { pickLocalized, type Locale } from '@progres/i18n'


/**
 * The year every academic screen reads: the enrolled years the cache or MESRS gave, the current
 * academic year, and the one enrollment the student is reading (ADR 0006, ticket #35).
 */
export interface YearScope {
  readonly enrollments: readonly Enrollment[]
  readonly currentYearCode: string | null
  readonly selected: { readonly diaId: number; readonly yearCode: string | null } | null
}

/** One enrollment as the year bar offers it: the year, and the student's own filière label. */
export interface YearOption {
  readonly diaId: number
  readonly yearCode: string | null
  readonly label: string
}

/** No enrollment is the year bar's gate, not an empty screen: nothing was asked of MESRS. */
export const enrollmentGate = (scope: YearScope): ScreenGate | null =>
  scope.enrollments.length === 0 ? { reason: 'no-enrollment' } : null

/**
 * The gate for screens that hold a past year's results (Notes, grade detail, the appeal): a past
 * year is never refetched and files no appeal (ADR 0006). It is behaviour only: no screen words it.
 */
export const scopeGate = (scope: YearScope): ScreenGate | null => {
  const enrollment = enrollmentGate(scope)
  if (enrollment !== null) return enrollment
  if (scope.selected !== null && isHistoricalYear(scope.selected.yearCode, scope.currentYearCode)) {
    return { reason: 'historical-year' }
  }
  return null
}

/**
 * The years the selector offers: the current one first, then the past years newest first. In a
 * Saved copy these are exactly the cached enrollments, and nothing is fetched to extend them.
 */
export function yearOptions(scope: YearScope, locale: Locale): readonly YearOption[] {
  return orderEnrollments(scope.enrollments, scope.currentYearCode).map((entry) => ({
    diaId: entry.id,
    yearCode: entry.yearCode,
    label: pickLocalized(entry.program.field, locale) ?? '',
  }))
}
