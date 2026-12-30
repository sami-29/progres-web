import { asStudentUuid, isStudentUuid, type ProgresClient, type StudentUuid } from '@progres/client'
import {
  createStudentKeys,
  useProgresQuery,
  useProgresSession,
  type StudentKeys,
  type ScreenQueryResult,
  type SessionState,
} from '@progres/hooks'
import type { Locale } from '@progres/i18n'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import { useYearSelection } from '../appContext'
import { cachedStudent } from '../cache/savedCopy'
import {
  academicFrameOf,
  frameQuery,
  noEnrollmentFrame,
  noStudentKey,
  onlineFrom,
  queryPart,
  type AcademicFrame,
  type ScreenQueryPart,
  type YearEntry,
} from './academic'

/** The slice of the query client this hook reads, so the Saved copy can be attributed. */
type ProgresQueryClient = ReturnType<typeof useQueryClient>

/** A Saved copy has no live session, so the cache is the only student the screens can read. */
const studentOf = (queryClient: ProgresQueryClient): StudentUuid | null => {
  try {
    const student = cachedStudent(queryClient)
    return student !== null && isStudentUuid(student) ? asStudentUuid(student) : null
  } catch {
    return null
  }
}

export interface AcademicFrameState {
  readonly frame: AcademicFrame
  /** The key factory of the student the screen reads; `null` when nothing is attributable. */
  readonly keys: StudentKeys | null
  /** `saved` is the mobile Saved copy: the session ended and the cache is read-only. */
  readonly session: SessionState
  /** Offline when a read could not reach MESRS; React Native ships no connectivity API. */
  readonly online: boolean
  /** The enrollment and current-year reads, as the state a screen reports before its own data. */
  readonly context: ScreenQueryResult<true>
  /** Reads the enrollment and the current year again: the Error state's one retry. */
  readonly refresh: () => void
  readonly currentYearCode: string | null
  /** When the oldest of those two reads was answered; `null` while either has no answer held. */
  readonly heldAt: number | null
  /** Writes the persisted year selection; every academic key is built from it. */
  readonly select: (entry: YearEntry) => void
}

/**
 * The enrollment, the year and the session every pushed academic screen reads. On a live session
 * the enrollments and the current year are fetched (Slow tier); in a Saved copy the very same
 * queries are disabled and answer from the hydrated cache, so a signed-out phone sends nothing.
 */
export function useAcademicFrame(client: ProgresClient, locale: Locale): AcademicFrameState {
  const queryClient = useQueryClient()
  const yearSelection = useYearSelection()
  const session = useProgresSession(client)
  const student = session?.uuid ?? studentOf(queryClient)
  const keys = useMemo(
    () => (student === null ? null : createStudentKeys(student)),
    [student],
  )

  const enrollments = useProgresQuery(client, {
    key: keys?.enrollments() ?? noStudentKey('enrollments'),
    tier: 'slow',
    fetch: ({ session: active }) => client.getEnrollments(active.uuid),
  })
  const year = useProgresQuery(client, {
    key: keys?.currentYear() ?? noStudentKey('current-year'),
    tier: 'slow',
    fetch: () => client.getCurrentYear(),
  })

  const stored = useSyncExternalStore(
    yearSelection.subscribe,
    () => yearSelection.current(student),
    () => null,
  )

  useEffect(() => {
    if (student === null) return
    void yearSelection.load(student)
  }, [student, yearSelection])

  const currentYearCode = year.data?.code ?? null
  const frame = useMemo(() => {
    if (student === null) return noEnrollmentFrame(null)
    return academicFrameOf({
      uuid: student,
      enrollments: enrollments.data ?? [],
      currentYearCode,
      stored,
      locale,
    })
  }, [student, enrollments.data, currentYearCode, stored, locale])

  const select = useCallback(
    (entry: YearEntry) => {
      if (student === null) return
      void yearSelection.choose({
        uuid: student,
        diaId: entry.diaId,
        yearCode: entry.yearCode,
      })
    },
    [student, yearSelection],
  )

  const parts: readonly ScreenQueryPart[] = [queryPart(enrollments), queryPart(year)]

  return {
    frame,
    keys,
    session: session === null ? 'saved' : 'live',
    online: onlineFrom(parts),
    context: frameQuery(parts),
    refresh: () => {
      void enrollments.refetch()
      void year.refetch()
    },
    currentYearCode,
    heldAt:
      enrollments.data === undefined || year.data === undefined
        ? null
        : Math.min(enrollments.dataUpdatedAt, year.dataUpdatedAt),
    select,
  }
}
