import type { Enrollment, Group, StudentUuid } from '@progres/client'
import {
  createStudentKeys,
  orderEnrollments,
  resolveYearSelection,
  shouldRetryQuery,
  staleTimeFor,
  type SessionState,
  type StudentKeys,
  type YearSelection,
  type YearSelectionStore,
} from '@progres/hooks'
import { direction, formatDate, groupLine, interpolate, messages, pickLocalized, type Direction, type Locale } from '@progres/i18n'
import { cachedStudentKeys } from '../cache/savedCopy'

import { notSavedText, resolveState } from './model'
import { readThroughCache, type MobileQueryClient } from './read'

/** The three reads Mes inscriptions makes; `ProgresClient` satisfies it. */
export interface EnrollmentsClient {
  getEnrollments(uuid: StudentUuid): Promise<Enrollment[]>
  getGroups(diaId: number): Promise<Group[]>
  getCurrentYear(): Promise<{ readonly code: string | null } | null>
}

export interface EnrollmentRow {
  readonly id: number
  readonly yearCode: string | null
  readonly field: string
  readonly current: boolean
  readonly selected: boolean
  /** Each group as one line, "Groupe 1 Section A", its words said once. */
  readonly groups: readonly string[]
  /** The one selection value this row writes when chosen. */
  readonly selection: YearSelection
}

export interface EnrollmentsYearOption {
  readonly diaId: number
  readonly yearCode: string | null
  readonly label: string
}

/** The current year's enrollment as the field states it. */
export interface EnrollmentStanding {
  readonly headline: string
  /** The year and level; `null` when the headline is already the whole sentence. */
  readonly detail: string | null
}

export type EnrollmentsModel = {
  readonly state: 'loading' | 'empty' | 'error' | 'cached' | 'saved-copy' | 'ready'
  readonly locale: Locale
  readonly dir: Direction
  readonly title: string
  readonly groupMissing: string
  readonly selectLabel: string
  readonly rows: readonly EnrollmentRow[]
  readonly standing: EnrollmentStanding | null
  readonly yearOptions: readonly EnrollmentsYearOption[]
  readonly currentYearCode: string | null
  readonly selected: YearSelection | null
  /** Switching the year writes the persisted selection; a Saved copy hides the control. */
  readonly canSelect: boolean
  readonly banner: string | null
  readonly error: string | null
  readonly retry: string
  readonly empty: string | null
}

export interface EnrollmentsDeps {
  readonly client: EnrollmentsClient
  /** `null` in a Saved copy: the cache's owner names the student. */
  readonly uuid: StudentUuid | null
  readonly queryClient: MobileQueryClient
  readonly store: YearSelectionStore
  readonly session: SessionState
  readonly locale: Locale
  readonly online?: boolean
  readonly now?: () => number
}

const emptyModel = (locale: Locale): EnrollmentsModel => {
  const copy = messages[locale]
  return {
    state: 'loading',
    locale,
    dir: direction(locale),
    title: copy.enrollments.title,
    groupMissing: copy.enrollments.groupMissing,
    selectLabel: copy.enrollments.select,
    rows: [],
    standing: null,
    yearOptions: [],
    currentYearCode: null,
    selected: null,
    canSelect: false,
    banner: null,
    error: null,
    retry: copy.state.retry,
    empty: null,
  }
}

/**
 * The current year's enrollment, whichever year is being read. With no current year published it
 * is the latest one, and the year beside it says which.
 */
const standingOf = (
  ordered: readonly Enrollment[],
  currentYearCode: string | null,
  locale: Locale,
): EnrollmentStanding | null => {
  if (ordered.length === 0) return null
  const current =
    currentYearCode === null ? ordered[0] : ordered.find((entry) => entry.yearCode === currentYearCode)
  if (current === undefined) {
    return {
      headline: interpolate(messages[locale].gates.noEnrollment, { year: currentYearCode ?? '' }),
      detail: null,
    }
  }
  const detail = [current.yearCode, pickLocalized(current.level, locale)]
    .filter((part): part is string => part !== null && part !== '')
    .join(' · ')
  return { headline: pickLocalized(current.program.field, locale) ?? current.yearCode ?? '', detail }
}

/** The skeleton: the title and two placeholder rows, so the layout does not jump. */
export function initialEnrollments(locale: Locale): EnrollmentsModel {
  return emptyModel(locale)
}

/**
 * Mes inscriptions: the current and previous enrollments with the group and section each one
 * carries, and the one place where the year selection is written. The selection is the same
 * persisted value every academic screen reads, so a switch here is a cache miss there.
 */
export async function loadEnrollments(deps: EnrollmentsDeps): Promise<EnrollmentsModel> {
  const { client, queryClient, store, session, locale } = deps
  const online = deps.online ?? true
  const now = deps.now?.() ?? Date.now()
  const copy = messages[locale]
  const staleTime = staleTimeFor('slow')

  const keys: StudentKeys | null =
    deps.uuid === null ? cachedStudentKeys(queryClient) : createStudentKeys(deps.uuid)
  if (keys === null) {
    return { ...emptyModel(locale), state: 'error', error: copy.state.error, retry: copy.state.retry }
  }

  const read = async <T,>(key: ReturnType<StudentKeys['profile']>, fetch: () => Promise<T>) =>
    readThroughCache<T>({ queryClient, key, session, fetch, staleTime })

  const [listRead, yearRead] = await Promise.all([
    read<readonly Enrollment[]>(keys.enrollments(), () => client.getEnrollments(keys.uuid)),
    read<{ readonly code: string | null } | null>(keys.currentYear(), () => client.getCurrentYear()),
  ])

  const enrollments = Array.isArray(listRead.data) ? listRead.data : []
  const currentYearCode = yearRead.data?.code ?? null
  const ordered = orderEnrollments([...enrollments], currentYearCode)
  const stored = await store.read(keys.uuid)
  const selection = resolveYearSelection({
    uuid: keys.uuid,
    enrollments: ordered,
    currentYearCode,
    stored,
  })

  // One request per enrollment — and one that fails leaves only that row on what is already held.
  const groups = await Promise.all(
    ordered.map(async (entry) => {
      const queryKey = keys.groups(entry.id)
      if (session === 'saved') {
        return queryClient.getQueryData<readonly Group[]>(queryKey) ?? []
      }
      try {
        return await queryClient.fetchQuery({
          queryKey,
          queryFn: () => client.getGroups(entry.id),
          staleTime,
          retry: shouldRetryQuery,
        })
      } catch {
        return queryClient.getQueryData<readonly Group[]>(queryKey) ?? []
      }
    }),
  )

  const rows: readonly EnrollmentRow[] = ordered.map((entry, index) => ({
    id: entry.id,
    yearCode: entry.yearCode,
    field: pickLocalized(entry.program.field, locale) ?? '',
    current: currentYearCode !== null && entry.yearCode === currentYearCode,
    selected: selection?.diaId === entry.id,
    groups: (groups[index] ?? []).flatMap((group) => {
      const line = groupLine(group, copy.enrollments)
      return line === null ? [] : [line]
    }),
    selection: { uuid: keys.uuid, diaId: entry.id, yearCode: entry.yearCode },
  }))

  const resolved = resolveState<readonly Enrollment[]>({
    query: listRead,
    session,
    online,
    now,
    staleTime,
    gate: null,
  })
  const notSaved = notSavedText(resolved, locale)

  const banner =
    resolved.kind === 'cached'
      ? interpolate(copy.banner.offline, { date: formatDate(locale, resolved.fetchedAt) })
      : null

  return {
    standing: standingOf(ordered, currentYearCode, locale),
    // Mes inscriptions has no gate of its own: a gated answer is a list the Saved copy never held.
    state: resolved.kind === 'gated' ? 'empty' : resolved.kind,
    locale,
    dir: direction(locale),
    title: copy.enrollments.title,
    groupMissing: copy.enrollments.groupMissing,
    selectLabel: copy.enrollments.select,
    rows,
    yearOptions: ordered.map((entry) => ({
      diaId: entry.id,
      yearCode: entry.yearCode,
      label: pickLocalized(entry.program.field, locale) ?? '',
    })),
    currentYearCode,
    selected: selection,
    canSelect: session === 'live',
    banner,
    error: resolved.kind === 'error' ? copy.state.error : null,
    retry: copy.state.retry,
    empty: notSaved ?? (resolved.kind === 'empty' ? copy.enrollments.empty : null),
  }
}

/** The one write this screen has: the global, persisted year selection. */
export async function selectEnrollmentYear(
  store: YearSelectionStore,
  selection: YearSelection,
): Promise<void> {
  await store.write(selection)
}
