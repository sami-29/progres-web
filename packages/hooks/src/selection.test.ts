import { asStudentUuid } from '@progres/client'
import { describe, expect, it } from 'vitest'
import {
  createStudentKeys,
  createYearSelectionStore,
  isHistoricalYear,
  orderEnrollments,
  resolveYearSelection,
  YEAR_SELECTION_STORAGE_KEY,
  type KeyValueStore,
  type SelectableEnrollment,
} from '@progres/hooks'

const UUID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
const OTHER_UUID = '11111111-2222-3333-4444-555555555555'
const STUDENT = asStudentUuid(UUID)
const OTHER_STUDENT = asStudentUuid(OTHER_UUID)

/** The persisted seam: a browser's key-value storage, surviving a reload. */
const memoryStore = (entries = new Map<string, string>()): KeyValueStore & {
  readonly entries: Map<string, string>
} => ({
  entries,
  getItem: (key) => entries.get(key) ?? null,
  setItem: (key, value) => {
    entries.set(key, value)
  },
  removeItem: (key) => {
    entries.delete(key)
  },
})

const enrollment = (id: number, yearCode: string | null): SelectableEnrollment => ({ id, yearCode })

const CURRENT = '2026-2027'
const previous = enrollment(11, '2025-2026')
const current = enrollment(12, CURRENT)
const older = enrollment(10, '2024-2025')

describe('the year selection persists across a reload', () => {
  it('reads back the choice a previous page load wrote', async () => {
    const storage = memoryStore()
    const before = createYearSelectionStore({ store: storage })

    await before.write({ uuid: STUDENT, diaId: 11, yearCode: '2025-2026' })

    const afterReload = createYearSelectionStore({ store: storage })
    await expect(afterReload.read(UUID)).resolves.toEqual({
      uuid: STUDENT,
      diaId: 11,
      yearCode: '2025-2026',
    })
    expect(storage.entries.has(YEAR_SELECTION_STORAGE_KEY)).toBe(true)
  })

  it('keeps one student out of another student’s choice', async () => {
    const storage = memoryStore()
    const store = createYearSelectionStore({ store: storage })
    await store.write({ uuid: STUDENT, diaId: 11, yearCode: '2025-2026' })

    await expect(store.read(OTHER_STUDENT)).resolves.toBeNull()
  })

  it('treats a corrupt or foreign entry as no choice at all', async () => {
    const storage = memoryStore()
    const store = createYearSelectionStore({ store: storage })

    for (const stored of [
      'not json',
      'null',
      JSON.stringify({ uuid: OTHER_UUID, diaId: 11, yearCode: '2025-2026' }),
      JSON.stringify({ uuid: STUDENT, diaId: 'eleven', yearCode: '2025-2026' }),
      JSON.stringify({ uuid: STUDENT, diaId: 11 }),
    ]) {
      await storage.setItem(YEAR_SELECTION_STORAGE_KEY, stored)
      await expect(store.read(UUID)).resolves.toBeNull()
    }
  })

  it('forgets the choice when it is cleared', async () => {
    const storage = memoryStore()
    const store = createYearSelectionStore({ store: storage })
    await store.write({ uuid: STUDENT, diaId: 11, yearCode: '2025-2026' })

    await store.clear()

    await expect(store.read(UUID)).resolves.toBeNull()
  })
})

describe('which enrollment a screen reads', () => {
  const enrollments = [previous, current, older]

  it('selects the current academic year when nothing was chosen', () => {
    expect(
      resolveYearSelection({ uuid: STUDENT, enrollments, currentYearCode: CURRENT, stored: null }),
    ).toEqual({ uuid: STUDENT, diaId: 12, yearCode: CURRENT })
  })

  it('keeps the chosen year while that enrollment still exists', () => {
    const stored = { uuid: STUDENT, diaId: 11, yearCode: '2025-2026' }

    expect(
      resolveYearSelection({ uuid: STUDENT, enrollments, currentYearCode: CURRENT, stored }),
    ).toEqual({ uuid: STUDENT, diaId: 11, yearCode: '2025-2026' })
  })

  it('falls back to the current year when the chosen enrollment is gone', () => {
    const stored = { uuid: STUDENT, diaId: 99, yearCode: '2019-2020' }

    expect(
      resolveYearSelection({ uuid: STUDENT, enrollments, currentYearCode: CURRENT, stored }),
    ).toEqual({ uuid: STUDENT, diaId: 12, yearCode: CURRENT })
  })

  it('falls back to the newest year while the current year is unknown or not enrolled', () => {
    for (const currentYearCode of [null, '2030-2031']) {
      expect(
        resolveYearSelection({ uuid: STUDENT, enrollments, currentYearCode, stored: null }),
        String(currentYearCode),
      ).toEqual({ uuid: STUDENT, diaId: 12, yearCode: CURRENT })
    }
  })

  it('selects nothing when the student has no enrollment', () => {
    expect(
      resolveYearSelection({ uuid: STUDENT, enrollments: [], currentYearCode: CURRENT, stored: null }),
    ).toBeNull()
  })

  it('returns the enrollment’s own year code for the chosen id', () => {
    const stored = { uuid: STUDENT, diaId: 12, yearCode: '1999-2000' }

    expect(
      resolveYearSelection({ uuid: STUDENT, enrollments, currentYearCode: CURRENT, stored }),
    ).toEqual({ uuid: STUDENT, diaId: 12, yearCode: CURRENT })
  })
})

describe('the historical-year rule', () => {
  it('is historical only once the current year is known and differs', () => {
    expect(isHistoricalYear('2024-2025', CURRENT)).toBe(true)
    expect(isHistoricalYear(CURRENT, CURRENT)).toBe(false)
  })

  it('waits for the current year to resolve before calling a year historical', () => {
    expect(isHistoricalYear('2024-2025', null)).toBe(false)
    expect(isHistoricalYear(null, CURRENT)).toBe(false)
  })
})

describe('the order Mes inscriptions lists', () => {
  it('puts the current year first, then past years newest first', () => {
    const unordered = [older, previous, current, enrollment(9, null)]

    expect(orderEnrollments(unordered, CURRENT).map((entry) => entry.id)).toEqual([12, 11, 10, 9])
  })

  it('lists the newest year first when the current year is not enrolled', () => {
    expect(orderEnrollments([older, previous], '2019-2020').map((entry) => entry.id)).toEqual([
      11, 10,
    ])
  })
})

describe('a year switch is a cache miss, not stale data', () => {
  it('builds a different academic key for the previous year and the current one', () => {
    const keys = createStudentKeys(UUID)
    const passYear = resolveYearSelection({
      uuid: STUDENT,
      enrollments: [previous, current],
      currentYearCode: CURRENT,
      stored: null,
    })
    const previousYear = resolveYearSelection({
      uuid: STUDENT,
      enrollments: [previous, current],
      currentYearCode: CURRENT,
      stored: { uuid: STUDENT, diaId: 11, yearCode: '2025-2026' },
    })

    expect(passYear).not.toBeNull()
    expect(previousYear).not.toBeNull()
    const scope = (selection: typeof passYear) => ({
      yearCode: selection?.yearCode ?? null,
      diaId: selection?.diaId ?? 0,
    })
    const now = keys.examGrades(scope(passYear))
    const before = keys.examGrades(scope(previousYear))

    expect(now).not.toEqual(before)
    expect(now).toContain(CURRENT)
    expect(before).toContain('2025-2026')
  })
})
