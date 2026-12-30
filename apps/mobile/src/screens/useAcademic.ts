import type {
  ExamScheduleEntry,
  OfferId,
  LevelId,
  Period,
  PeriodReport,
  ProgresClient,
  SessionIdentity,
  TimetableSession,
} from '@progres/client'
import {
  createProgresQueryOptions,
  createStudentKeys,
  orderEnrollments,
  resolveFreshnessTier,
  resolveYearSelection,
  useProgresQuery,
  useProgresSession,
  type ScreenQueryResult,
  type SessionState,
  type StudentKeys,
  type YearSelection,
} from '@progres/hooks'
import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { useAppServices, useYearSelection } from '../appContext'
import { cachedStudentKeys } from '../cache/savedCopy'
import { isOfflineFailure } from '../net/connectivity'
import type { NotesData } from './notesModel'
import { scopeGate, type YearScope } from './yearScope'

/** A cache without one attributable student has no live keys; nothing is ever fetched under it. */
const UNATTRIBUTABLE_STUDENT = '00000000-0000-4000-8000-000000000000'

/** The shape `useQuery` returns that a screen state needs; keeps TanStack out of the screens. */
export interface QueryLike<T> {
  readonly data: T | undefined
  readonly error: unknown
  readonly isPending: boolean
  readonly dataUpdatedAt: number
  readonly refetch: () => unknown
}

/** TanStack's result in the contract's terms: one status, its data and the instant it arrived. */
export function toQueryResult<T>(result: QueryLike<T>): ScreenQueryResult<T> {
  const status = result.isPending ? 'pending' : result.error === null || result.error === undefined ? 'success' : 'error'
  return {
    status,
    ...(result.data === undefined ? {} : { data: result.data }),
    ...(result.error === null || result.error === undefined ? {} : { error: result.error }),
    ...(result.dataUpdatedAt > 0 ? { dataUpdatedAt: result.dataUpdatedAt } : {}),
  }
}

/**
 * The whole screen as one query result: a part still in flight is Loading, a failed part is
 * Error, and the data only exists once every part answered — a half-read screen never renders.
 */
export function combineQuery<T>(
  parts: readonly ScreenQueryResult<unknown>[],
  build: () => T,
): ScreenQueryResult<T> {
  const failed = parts.find((part) => part.status === 'error')
  if (failed !== undefined) return { status: 'error', error: failed.error }
  if (parts.some((part) => part.status === 'pending')) return { status: 'pending' }
  const times = parts.map((part) => part.dataUpdatedAt ?? 0)
  return { status: 'success', data: build(), dataUpdatedAt: Math.min(...times) }
}

/** React Native has no connectivity API: a request that never left the phone is the signal. */
export const onlineFrom = (parts: readonly ScreenQueryResult<unknown>[]): boolean =>
  !parts.some((part) => part.status === 'error' && isOfflineFailure(part.error))

/**
 * The session and the year every academic screen reads. A live session asks MESRS (through the
 * cached queries); a Saved copy reads the same keys from the hydrated cache, sending nothing.
 */
export interface AcademicSession {
  readonly session: SessionIdentity | null
  readonly sessionState: SessionState
  readonly keys: StudentKeys
  readonly scope: YearScope
  /** The two reads behind the year: the enrollments and the current academic year. */
  readonly scopeQuery: ScreenQueryResult<ScopeData>
  readonly online: boolean
  readonly chooseYear: (selection: YearSelection) => void
  readonly refetchScope: () => void
}

export interface ScopeData {
  readonly enrollments: YearScope['enrollments']
  readonly currentYearCode: string | null
}

/** No gate before the year is read: an unanswered list of enrollments is not "no enrollment". */
export const knownScopeGate = (academic: AcademicSession) =>
  academic.scope.selected === null && academic.scopeQuery.status !== 'success'
    ? null
    : scopeGate(academic.scope)

/** The schedule's own timestamp and rows survive a failed refresh of either read. */
function scheduleQuery<T>(
  academic: AcademicSession,
  query: ScreenQueryResult<T>,
): ScreenQueryResult<T> {
  if (academic.scopeQuery.status === 'error') {
    return { ...query, status: 'error', error: academic.scopeQuery.error }
  }
  if (academic.scopeQuery.status === 'pending' && academic.scope.selected === null) {
    return { status: 'pending' }
  }
  return query
}

const keysFor = (
  session: SessionIdentity | null,
  queryClient: ReturnType<typeof useAppServices>['queryClient'],
): StudentKeys => {
  if (session !== null) {
    try {
      return createStudentKeys(session.uuid)
    } catch {
      // An upstream uuid the key factory refuses is not a student this app can read.
    }
  }
  return cachedStudentKeys(queryClient) ?? createStudentKeys(UNATTRIBUTABLE_STUDENT)
}

export function useAcademic(client: ProgresClient): AcademicSession {
  const { queryClient } = useAppServices()
  const yearSelection = useYearSelection()
  const session = useProgresSession(client)
  const keys = useMemo(() => keysFor(session, queryClient), [session, queryClient])
  const studentUuid = keys.uuid === UNATTRIBUTABLE_STUDENT ? null : keys.uuid

  const stored = useSyncExternalStore(
    yearSelection.subscribe,
    () => yearSelection.current(studentUuid),
    () => null,
  )

  useEffect(() => {
    if (studentUuid === null) return
    void yearSelection.load(studentUuid)
  }, [yearSelection, studentUuid])

  const enrollments = useProgresQuery(client, {
    key: keys.enrollments(),
    tier: 'slow',
    fetch: ({ session: live }) => client.getEnrollments(live.uuid),
  })
  const currentYear = useProgresQuery(client, {
    key: keys.currentYear(),
    tier: 'slow',
    fetch: () => client.getCurrentYear(),
  })

  const enrollmentsState = toQueryResult(enrollments)
  const yearState = toQueryResult(currentYear)
  const currentYearCode = currentYear.data?.code ?? null
  const ordered = useMemo(
    () => orderEnrollments(enrollments.data ?? [], currentYearCode),
    [enrollments.data, currentYearCode],
  )
  const selected = resolveYearSelection({
    uuid: keys.uuid,
    enrollments: ordered,
    currentYearCode,
    // A Saved copy still remembers the year this student was reading.
    stored,
  })

  const scopeQuery = combineQuery<ScopeData>([enrollmentsState, yearState], () => ({
    enrollments: ordered,
    currentYearCode,
  }))

  return {
    session,
    sessionState: session === null ? 'saved' : 'live',
    keys,
    scope: { enrollments: ordered, currentYearCode, selected },
    scopeQuery,
    online: onlineFrom([enrollmentsState, yearState]),
    chooseYear: (selection: YearSelection) => {
      void yearSelection.choose({
        uuid: selection.uuid,
        diaId: selection.diaId,
        yearCode: selection.yearCode,
      })
    },
    refetchScope: () => {
      void enrollments.refetch()
      void currentYear.refetch()
    },
  }
}

/** Emploi du temps: one enrollment's week, Slow tier (a published week does not change hourly). */
export function useTimetable(academic: AcademicSession, client: ProgresClient) {
  const diaId = academic.scope.selected?.diaId ?? null
  const tier = resolveFreshnessTier(
    'slow',
    academic.scope.selected?.yearCode ?? null,
    academic.scope.currentYearCode,
  )
  const result = useProgresQuery(client, {
    key: academic.keys.timetable(diaId ?? 0),
    tier,
    fetch: () =>
      diaId === null ? Promise.resolve([] as TimetableSession[]) : client.getTimetable(diaId),
  })
  const query = toQueryResult<readonly TimetableSession[]>(result)
  return {
    query: scheduleQuery(academic, query),
    online: academic.online && onlineFrom([query]),
    refetch: () => {
      academic.refetchScope()
      void result.refetch()
    },
  }
}

/** Planning examens: MESRS addresses the schedule by offer and level, not by enrollment. */
export function useExamSchedule(academic: AcademicSession, client: ProgresClient) {
  const selection = academic.scope.selected
  const enrollment = academic.scope.enrollments.find((entry) => entry.id === selection?.diaId)
  const offerId: OfferId | null = enrollment?.offer.id ?? null
  const levelId: LevelId | null = enrollment?.offer.levelId ?? null
  const tier = resolveFreshnessTier('slow', selection?.yearCode ?? null, academic.scope.currentYearCode)

  const result = useProgresQuery(client, {
    key: academic.keys.examSchedule({
      yearCode: selection?.yearCode ?? null,
      diaId: selection?.diaId ?? 0,
    }),
    tier,
    fetch: () =>
      offerId === null || levelId === null
        ? Promise.resolve([] as ExamScheduleEntry[])
        : client.getExamSchedule(offerId, levelId),
  })
  const query = toQueryResult<readonly ExamScheduleEntry[]>(result)
  return {
    query: scheduleQuery(academic, query),
    online: academic.online && onlineFrom([query]),
    refetch: () => {
      academic.refetchScope()
      void result.refetch()
    },
  }
}

/** The period bilans the averages on Notes come from, under the key Relevé and Home also read. */
export function useBilans(academic: AcademicSession, client: ProgresClient) {
  const selection = academic.scope.selected
  const diaId = selection?.diaId ?? null

  return useProgresQuery(client, {
    key: academic.keys.bilan({ yearCode: selection?.yearCode ?? null, diaId: diaId ?? 0 }),
    tier: resolveFreshnessTier('live', selection?.yearCode ?? null, academic.scope.currentYearCode),
    fetch: ({ session }) =>
      diaId === null
        ? Promise.resolve([] as PeriodReport[])
        : client.listPeriodReports(session.uuid, diaId),
  })
}

/**
 * One enrollment's grades: its level's periods, then both segments. The periods are read once and
 * shared by the two grade queries, so the notes list and the grade detail behind it hit the same
 * cached entries instead of asking MESRS again.
 */
export function useGrades(academic: AcademicSession, client: ProgresClient) {
  const { queryClient } = useAppServices()
  const selection = academic.scope.selected
  const enrollment = academic.scope.enrollments.find((entry) => entry.id === selection?.diaId)
  const diaId = selection?.diaId ?? null
  const levelId = enrollment?.offer.levelId ?? null
  const scope = { yearCode: selection?.yearCode ?? null, diaId: diaId ?? 0 }
  const tier = resolveFreshnessTier('live', selection?.yearCode ?? null, academic.scope.currentYearCode)

  const periods = useProgresQuery(client, {
    key: academic.keys.periods(diaId ?? 0),
    tier: 'slow',
    fetch: () => (levelId === null ? Promise.resolve([] as Period[]) : client.getPeriods(levelId)),
  })
  const periodsState = toQueryResult<readonly Period[]>(periods)

  // The exam rows resolve their `idPeriode` through the periods query. Read that query
  // through the cache so a cold Notes start shares its one in-flight request instead of
  // sending the period list a second time.
  const loadPeriods = (): Promise<readonly Period[]> => {
    if (periods.data !== undefined) return Promise.resolve(periods.data)
    return queryClient.fetchQuery(
      createProgresQueryOptions(client, {
        key: academic.keys.periods(diaId ?? 0),
        tier: 'slow',
        fetch: () =>
          levelId === null ? Promise.resolve([] as Period[]) : client.getPeriods(levelId),
      }),
    )
  }

  const exam = useProgresQuery(client, {
    key: academic.keys.examGrades(scope),
    tier,
    fetch: async () => (diaId === null ? [] : client.getExamGrades(diaId, await loadPeriods())),
  })
  const cc = useProgresQuery(client, {
    key: academic.keys.ccGrades(scope),
    tier,
    fetch: async () => (diaId === null ? [] : client.getCcGrades(diaId)),
  })

  const examState = toQueryResult<readonly NotesData['exam'][number][]>(exam)
  const ccState = toQueryResult<readonly NotesData['cc'][number][]>(cc)

  const data = (): NotesData => ({
    enrollments: academic.scope.enrollments,
    currentYearCode: academic.scope.currentYearCode,
    periods: periods.data ?? [],
    exam: exam.data ?? [],
    cc: cc.data ?? [],
  })

  const read = combineQuery<NotesData>([periodsState, examState, ccState], data)
  // Grades already held survive a failed refetch: the screen dates them instead of dropping them.
  const held: ScreenQueryResult<NotesData> =
    read.status === 'error' && exam.data !== undefined && cc.data !== undefined
      ? {
          ...read,
          data: data(),
          dataUpdatedAt: Math.min(exam.dataUpdatedAt, cc.dataUpdatedAt),
        }
      : read
  const { scopeQuery } = academic

  return {
    // With no year read at all there is nothing to hold: the failure is the screen.
    query:
      academic.scope.selected === null && scopeQuery.status === 'error'
        ? { status: 'error' as const, error: scopeQuery.error }
        : scheduleQuery(academic, held),
    online: academic.online && onlineFrom([examState, ccState]),
    refetch: () => {
      academic.refetchScope()
      void periods.refetch()
      void exam.refetch()
      void cc.refetch()
    },
  }
}
