import { describe, expect, it } from 'vitest'
import {
  createStudentKeys,
  InvalidStudentUuidError,
  isNoStudentKey,
  NO_STUDENT,
  noStudentKey,
  QUERY_KEY_PREFIX,
} from '@progres/hooks'

const UUID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
const UPPER_UUID = 'AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE'

describe('query keys', () => {
  it('starts every key with the shared prefix and the student uuid (ADR 0004)', () => {
    const keys = createStudentKeys(UUID)

    const built = [
      keys.profile(),
      keys.photo(),
      keys.logo(2),
      keys.enrollments(),
      keys.currentYear(),
      keys.periods(12),
      keys.groups(12),
      keys.timetable(12),
      keys.coefficients(12, 3),
      keys.transport(12),
      keys.accommodation(12),
      keys.discharge(),
      keys.situation({ yearCode: '2025-2026', diaId: 12 }),
      keys.examGrades({ yearCode: '2025-2026', diaId: 12, periodId: 3 }),
      keys.ccGrades({ yearCode: '2025-2026', diaId: 12, periodId: 3 }),
      keys.bilan({ yearCode: '2025-2026', diaId: 12 }),
      keys.annualReport({ yearCode: '2025-2026', diaId: 12 }),
      keys.examSchedule({ yearCode: '2025-2026', diaId: 12 }),
      keys.announcements(),
      keys.absences(12),
      keys.exclusions(12),
      keys.conges(12),
      keys.debts(12),
      keys.transportRequest(12),
      keys.transportWilaya(12),
    ]

    for (const key of built) {
      expect(key.slice(0, 2)).toEqual([QUERY_KEY_PREFIX, UUID])
    }
    expect(QUERY_KEY_PREFIX).toBe('progres')
  })

  it('builds the disabled placeholder key from the factory, with a sentinel no uuid can be', () => {
    const key = noStudentKey('enrollments')

    expect(key).toEqual([QUERY_KEY_PREFIX, NO_STUDENT, 'enrollments'])
    expect(isNoStudentKey(key)).toBe(true)
    expect(isNoStudentKey(createStudentKeys(UUID).enrollments())).toBe(false)
    expect(() => createStudentKeys(NO_STUDENT)).toThrow(InvalidStudentUuidError)
  })

  it('normalises an uppercase uuid so the two cases share one cache entry', () => {
    const lower = createStudentKeys(UUID)
    const upper = createStudentKeys(UPPER_UUID)

    expect(upper.all).toEqual(lower.all)
    expect(upper.examGrades({ yearCode: '2025-2026', diaId: 12 })).toEqual(
      lower.examGrades({ yearCode: '2025-2026', diaId: 12 }),
    )
  })

  it('rejects a malformed uuid rather than caching under it', () => {
    for (const malformed of ['', 'not-a-uuid', '12345678-1234-1234-1234', ' aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee']) {
      expect(() => createStudentKeys(malformed)).toThrow(InvalidStudentUuidError)
    }
  })

  it('puts the selected year and period in every academic key', () => {
    const keys = createStudentKeys(UUID)
    const first = keys.examGrades({ yearCode: '2025-2026', diaId: 12, periodId: 1 })
    const otherYear = keys.examGrades({ yearCode: '2024-2025', diaId: 12, periodId: 1 })
    const otherPeriod = keys.examGrades({ yearCode: '2025-2026', diaId: 12, periodId: 2 })

    expect(first).not.toEqual(otherYear)
    expect(first).not.toEqual(otherPeriod)
    expect(keys.enrollments()).not.toContain('2025-2026')
  })
})
