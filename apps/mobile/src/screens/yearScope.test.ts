import { interpolate, messages, type Locale } from '@progres/i18n'
import { describe, expect, it } from 'vitest'
import { CURRENT_YEAR, PREVIOUS_YEAR, enrollment } from './fixtures'
import {
  gateView,
  scopeGate,
  yearChooserNeeded,
  yearLabel,
  yearOptions,
  type YearScope,
} from './yearScope'

const scope = (overrides: Partial<YearScope> = {}): YearScope => ({
  enrollments: [enrollment(42, CURRENT_YEAR)],
  currentYearCode: CURRENT_YEAR,
  selected: { diaId: 42, yearCode: CURRENT_YEAR },
  ...overrides,
})

describe('the year the academic screens read', () => {
  it('gates a student with no enrolment, naming the current year and offering the way out', () => {
    for (const locale of ['fr', 'ar', 'en'] as Locale[]) {
      const noEnrolment = scope({
        enrollments: [],
        selected: null,
      })
      expect(scopeGate(noEnrolment)).toEqual({ reason: 'no-enrolment' })
      const view = gateView(noEnrolment, locale)
      expect(view?.reason, locale).toBe(
        interpolate(messages[locale].gates.noEnrolment, { year: CURRENT_YEAR }),
      )
      expect(view?.action, locale).toBe(messages[locale].gates.noEnrolmentAction)
    }
  })

  it('does not name a year it has not resolved yet', () => {
    const view = gateView(scope({ enrollments: [], selected: null, currentYearCode: null }), 'fr')
    expect(view?.reason).toBe(messages.fr.gates.noEnrolmentNoYear)
  })

  it('gates a past year read-only, with one action back to the current year', () => {
    const past = scope({
      enrollments: [enrollment(42, CURRENT_YEAR), enrollment(41, PREVIOUS_YEAR)],
      selected: { diaId: 41, yearCode: PREVIOUS_YEAR },
    })
    expect(scopeGate(past)).toEqual({ reason: 'historical-year' })
    for (const locale of ['fr', 'ar', 'en'] as Locale[]) {
      const view = gateView(past, locale)
      expect(view?.reason, locale).toBe(
        interpolate(messages[locale].gates.historicalYear, { year: PREVIOUS_YEAR }),
      )
      expect(view?.action, locale).toBe(messages[locale].gates.historicalYearAction)
    }
  })

  it('does not gate the current year', () => {
    expect(scopeGate(scope())).toBeNull()
    expect(gateView(scope(), 'fr')).toBeNull()
  })

  it('offers the cached years only, current year first and the newest past year next', () => {
    const twoYears = scope({
      enrollments: [enrollment(41, PREVIOUS_YEAR), enrollment(42, CURRENT_YEAR)],
    })
    expect(yearOptions(twoYears, 'fr')).toEqual([
      { diaId: 42, yearCode: CURRENT_YEAR, label: 'Informatique' },
      { diaId: 41, yearCode: PREVIOUS_YEAR, label: 'Informatique' },
    ])
    expect(yearOptions(twoYears, 'ar')[0]?.label).toBe('الإعلام الآلي')
  })

  it('is a fixed label, not a picker, for a student with one enrolment', () => {
    expect(yearChooserNeeded(scope())).toBe(false)
    expect(yearLabel(scope(), 'fr')).toBe(
      interpolate(messages.fr.yearSelector.label, {}) + ' ' + CURRENT_YEAR + ' Informatique',
    )
    const twoYears = scope({
      enrollments: [enrollment(42, CURRENT_YEAR), enrollment(41, PREVIOUS_YEAR)],
    })
    expect(yearChooserNeeded(twoYears)).toBe(true)
    expect(yearLabel(twoYears, 'fr')).toBeNull()
  })

  it('names no year at all when there is no enrolment to read', () => {
    expect(yearLabel(scope({ enrollments: [], selected: null }), 'fr')).toBeNull()
    expect(yearOptions(scope({ enrollments: [], selected: null }), 'fr')).toEqual([])
  })
})
