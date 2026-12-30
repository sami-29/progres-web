import { asStudentUuid, isStudentUuid, type StudentUuid } from '@progres/client'
import { normaliseStudentUuid } from './keys'
import type { KeyValueStore } from './persistence'

/** The one persisted value behind every academic screen (ADR 0006). */
export const YEAR_SELECTION_STORAGE_KEY = 'progres.year-selection'

/** The year a student is reading. `diaId` is the enrollment; `yearCode` is what keys carry. */
export interface YearSelection {
  readonly uuid: StudentUuid
  readonly diaId: number
  readonly yearCode: string | null
}

/** The per-enrollment facts a selection needs; `Enrollment` fits this. */
export interface SelectableEnrollment {
  readonly id: number
  readonly yearCode: string | null
}

export interface YearSelectionInput {
  readonly uuid: StudentUuid
  readonly enrollments: readonly SelectableEnrollment[]
  readonly currentYearCode: string | null
  readonly stored: YearSelection | null
}

const isCurrentYear = (entry: SelectableEnrollment, currentYearCode: string | null): boolean =>
  currentYearCode !== null && entry.yearCode === currentYearCode

/** Newer year first; an enrollment whose year did not come back sorts last, never first. */
const byYearDescending = (a: SelectableEnrollment, b: SelectableEnrollment): number => {
  if (a.yearCode === b.yearCode) return 0
  if (a.yearCode === null) return 1
  if (b.yearCode === null) return -1
  return a.yearCode < b.yearCode ? 1 : -1
}

/**
 * The order Mes inscriptions lists: the current year first, then the past years newest first.
 * The same order answers "which enrollment does a screen default to".
 */
export function orderEnrollments<T extends SelectableEnrollment>(
  enrollments: readonly T[],
  currentYearCode: string | null,
): T[] {
  return [...enrollments].sort((a, b) => {
    if (isCurrentYear(a, currentYearCode) !== isCurrentYear(b, currentYearCode)) {
      return isCurrentYear(a, currentYearCode) ? -1 : 1
    }
    return byYearDescending(a, b)
  })
}

/**
 * The enrollment the screens read: the student's own choice while it still exists, otherwise the
 * current academic year, otherwise the newest year. `null` when nothing is enrolled.
 */
export function resolveYearSelection(input: YearSelectionInput): YearSelection | null {
  const ordered = orderEnrollments(input.enrollments, input.currentYearCode)
  const stored = input.stored
  const chosen =
    stored === null ? undefined : ordered.find((entry) => entry.id === stored.diaId)
  const picked = chosen ?? ordered[0]
  if (picked === undefined) return null
  return { uuid: input.uuid, diaId: picked.id, yearCode: picked.yearCode }
}

/**
 * A year that is not the current academic year cannot change, so its screens are read-only.
 * The answer waits for the current year: until it resolves, no year is called historical.
 */
export const isHistoricalYear = (
  yearCode: string | null,
  currentYearCode: string | null,
): boolean => {
  if (yearCode === null || currentYearCode === null) return false
  return yearCode !== currentYearCode
}

/** One value per origin, read back on the next page load. */
export interface YearSelectionStore {
  /** The choice made by this student, or `null`; another student's choice is never returned. */
  read(uuid: string): Promise<YearSelection | null>
  write(selection: YearSelection): Promise<void>
  clear(): Promise<void>
}

export interface YearSelectionStoreOptions {
  readonly store: KeyValueStore
  readonly key?: string
}

const parseSelection = (raw: string): YearSelection | null => {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null) return null
  const { uuid, diaId, yearCode } = parsed as Record<string, unknown>
  if (typeof uuid !== 'string' || !isStudentUuid(uuid)) return null
  if (typeof diaId !== 'number' || !Number.isInteger(diaId) || diaId <= 0) return null
  if (yearCode !== null && typeof yearCode !== 'string') return null
  return { uuid: asStudentUuid(uuid.toLowerCase()), diaId, yearCode }
}

/**
 * The selection survives a reload because it is written where the browser keeps it, and it is
 * never shared: a stored entry that names another student reads back as no choice.
 */
export function createYearSelectionStore(options: YearSelectionStoreOptions): YearSelectionStore {
  const key = options.key ?? YEAR_SELECTION_STORAGE_KEY
  return {
    read: async (uuid) => {
      const student = normaliseStudentUuid(uuid)
      const raw = await options.store.getItem(key)
      if (raw === null) return null
      const stored = parseSelection(raw)
      return stored !== null && stored.uuid === student ? stored : null
    },
    write: async (selection) => {
      const stored: YearSelection = {
        uuid: normaliseStudentUuid(selection.uuid),
        diaId: selection.diaId,
        yearCode: selection.yearCode,
      }
      await options.store.setItem(key, JSON.stringify(stored))
    },
    clear: async () => {
      await options.store.removeItem(key)
    },
  }
}

/** `2026/2027` and `2026-2027` name the same year; compare the digits only. */
const yearDigits = (year: string): string => year.replace(/\D/gu, '')

/**
 * The selected year's entries, for a record MESRS lists every year of in one answer (Hébergement); a row with no year cannot be
 * attributed to another one, so it stays rather than vanish.
 */
export const forYear = <T extends { readonly year: string | null }>(
  rows: readonly T[],
  yearCode: string | null,
): readonly T[] =>
  yearCode === null
    ? rows
    : rows.filter((row) => row.year === null || yearDigits(row.year) === yearDigits(yearCode))
