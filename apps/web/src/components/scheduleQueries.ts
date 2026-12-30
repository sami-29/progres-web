import type { Enrollment, ProgresClient } from '@progres/client'
import {
  createStudentKeys,
  resolveFreshnessTier,
  staleTimeFor,
  type QueryClient,
  type YearSelection,
} from '@progres/hooks/cache'
import { readWebQuery } from './queryState'

export type TimetableReader = Pick<ProgresClient, 'getTimetable'>
export type ExamScheduleReader = Pick<ProgresClient, 'getExamSchedule'>

/**
 * Everything one schedule read needs, kept together: the cache and the client it reads through,
 * the enrollment and its selection, the current year that sets the freshness tier, and whether
 * the student asked for a refresh. Accueil and the two schedule screens read through the same
 * two functions below, so their keys and their freshness policy cannot drift apart.
 */
export interface ScheduleRead<C> {
  readonly queryClient: QueryClient
  readonly client: C
  readonly selection: YearSelection
  readonly currentYearCode: string | null
  readonly enrollment: Enrollment
  readonly refresh?: boolean
}

const scheduleStaleTime = ({ selection, currentYearCode, refresh }: ScheduleRead<unknown>): number => {
  const tier = resolveFreshnessTier('slow', selection.yearCode, currentYearCode)
  return refresh === true && tier !== 'settled' ? 0 : staleTimeFor(tier)
}

export const readTimetable = (input: ScheduleRead<TimetableReader>) =>
  readWebQuery(
    input.queryClient,
    createStudentKeys(input.selection.uuid).timetable(input.selection.diaId),
    () => input.client.getTimetable(input.selection.diaId),
    scheduleStaleTime(input),
  )

export const readExamSchedule = async (input: ScheduleRead<ExamScheduleReader>) => {
  const { id: offerId, levelId } = input.enrollment.offer
  if (offerId === null || levelId === null) return { status: 'success' as const, data: [] }

  return readWebQuery(
    input.queryClient,
    createStudentKeys(input.selection.uuid).examSchedule(input.selection),
    () => input.client.getExamSchedule(offerId, levelId),
    scheduleStaleTime(input),
  )
}
