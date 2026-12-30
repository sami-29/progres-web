import { describe, expect, it } from 'vitest'
import { CURRENT_YEAR, PREVIOUS_YEAR, enrollment } from './fixtures'
import { enrollmentGate, scopeGate, yearOptions, type YearScope } from './yearScope'

const scope = (overrides: Partial<YearScope> = {}): YearScope => ({
  enrollments: [enrollment(42, CURRENT_YEAR)],
  currentYearCode: CURRENT_YEAR,
  selected: { diaId: 42, yearCode: CURRENT_YEAR },
  ...overrides,
})

describe('the year the academic screens read', () => {
  it('gates a student with no enrollment', () => {
    const noEnrollment = scope({
      enrollments: [],
      selected: null,
    })
    expect(scopeGate(noEnrollment)).toEqual({ reason: 'no-enrollment' })
    expect(enrollmentGate(noEnrollment)).toEqual({ reason: 'no-enrollment' })
  })

  it('keeps a past year read-only in behaviour, for the screens that hold its results', () => {
    const past = scope({
      enrollments: [enrollment(42, CURRENT_YEAR), enrollment(41, PREVIOUS_YEAR)],
      selected: { diaId: 41, yearCode: PREVIOUS_YEAR },
    })
    expect(scopeGate(past)).toEqual({ reason: 'historical-year' })
    // The timetable and exam schedule are not gated by a past year: they show its rows, or Empty.
    expect(enrollmentGate(past)).toBeNull()
  })

  it('does not gate the current year', () => {
    expect(scopeGate(scope())).toBeNull()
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

  it('names no year at all when there is no enrollment to read', () => {
    expect(yearOptions(scope({ enrollments: [], selected: null }), 'fr')).toEqual([])
  })
})
