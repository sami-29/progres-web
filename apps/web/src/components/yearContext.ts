import type { AcademicYear, Enrollment, StudentUuid } from '@progres/client'
import {
  createStudentKeys,
  orderEnrollments,
  resolveYearSelection,
  staleTimeFor,
  type QueryClient,
  type YearSelection,
  type YearSelectionStore,
} from '@progres/hooks/cache'
import { pickLocalized, type Locale } from '@progres/i18n'
import { readWebQuery } from './queryState'

/** The three reads every academic screen needs before it can address its own query. */
export interface YearContextClient {
  getEnrollments(uuid: StudentUuid): Promise<Enrollment[]>
  getCurrentYear(): Promise<AcademicYear | null>
}

/** The year the screen reads, resolved once and then written by the year bar (t35). */
export interface YearContext {
  /** Current year first, then the past years newest first (see `orderEnrollments`). */
  readonly enrollments: readonly Enrollment[]
  readonly currentYearCode: string | null
  readonly selected: YearSelection | null
}

/**
 * The whole-screen selection, not the bar's: a student with no enrollment has no year to read, so
 * `selected` is `null` and the screen renders the no-enrollment gate instead of a query.
 *
 * Both reads go through the query cache under the keys Accueil uses, so a reopen with no
 * connection still finds the enrollments and the year the last live session persisted (ADR 0004).
 * A failed read over cached data resolves from that data; with nothing cached, it is the error.
 */
export async function loadYearContext(input: {
  readonly client: YearContextClient
  readonly queryClient: QueryClient
  readonly store: YearSelectionStore
  readonly uuid: StudentUuid
  /** The student asked to read again: go to MESRS now rather than trust a day-old answer. */
  readonly refresh?: boolean
}): Promise<YearContext> {
  const keys = createStudentKeys(input.uuid)
  const staleTime = input.refresh === true ? 0 : staleTimeFor('slow')
  const [enrollmentsRead, yearRead] = await Promise.all([
    readWebQuery(
      input.queryClient,
      keys.enrollments(),
      () => input.client.getEnrollments(input.uuid),
      staleTime,
    ),
    readWebQuery(input.queryClient, keys.currentYear(), () => input.client.getCurrentYear(), staleTime),
  ])
  for (const read of [enrollmentsRead, yearRead]) {
    if (read.status === 'error' && read.data === undefined) throw read.error
  }

  const currentYearCode = yearRead.data?.code ?? null
  const ordered = orderEnrollments(enrollmentsRead.data ?? [], currentYearCode)
  const stored = await input.store.read(input.uuid)
  return {
    enrollments: ordered,
    currentYearCode,
    selected: resolveYearSelection({
      uuid: input.uuid,
      enrollments: ordered,
      currentYearCode,
      stored,
    }),
  }
}

/** The student's own label for the enrollment; MESRS ships French and Arabic, never English. */
export const fieldLabel = (entry: Enrollment, locale: Locale): string => {
  return pickLocalized(entry.program.field, locale) ?? ''
}
