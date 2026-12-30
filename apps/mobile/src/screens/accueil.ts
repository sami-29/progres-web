import type {
  Enrollment,
  ExamScheduleEntry,
  LocalizedText,
  PeriodReport,
  ProgresClient,
  Student,
  StudentUuid,
  TimetableSession,
} from '@progres/client'
import {
  createStudentKeys,
  NoLiveSessionError,
  orderEnrollments,
  resolveFreshnessTier,
  resolveScreenState,
  resolveYearSelection,
  staleTimeFor,
  type QueryKey,
  type ScreenQueryResult,
  type ScreenState,
  type SessionState,
  type YearSelection,
  type YearSelectionStore,
} from '@progres/hooks'
import { formatDate, interpolate, messages, direction, pickLocalized, type Direction, type Locale } from '@progres/i18n'
import { latestAverage } from '@progres/hooks/grades'
import { cachedStudentKeys } from '../cache/savedCopy'
import type { MobileRoute } from '../navigation'
import { isOfflineFailure } from '../net/connectivity'
import { fullName } from './identity'
import { readThroughCache, type MobileQueryClient } from './read'
import { RELEVE_TIER } from './releve'

/** The reads Accueil needs; `ProgresClient` satisfies it. */
export interface AccueilClient extends Pick<
  ProgresClient,
  'session' | 'getTimetable' | 'getExamSchedule' | 'listPeriodReports'
> {
  getStudent(uuid: StudentUuid): Promise<Student>
  getStudentPhoto(uuid: StudentUuid): Promise<string | null>
  getEnrollments(uuid: StudentUuid): Promise<Enrollment[]>
  getCurrentYear(): Promise<{ readonly code: string | null } | null>
  listAnnouncements(): Promise<readonly AccueilAnnouncementSource[]>
}

/** The two upstream fields the banner renders; `Announcement` fits it. */
export interface AccueilAnnouncementSource {
  readonly id: number | null
  readonly title: LocalizedText
  readonly description: LocalizedText | null
}

/** Every destination Accueil names. Only the shipped ones open; the rest arrive with #49/#50. */
export type AccueilRoute = Extract<
  MobileRoute,
  | 'timetable'
  | 'examSchedule'
  | 'notes'
  | 'releve'
  | 'situation'
  | 'quitus'
  | 'enrollments'
  | 'transport'
  | 'hebergement'
  | 'cards'
>

export interface AccueilShortcut {
  readonly route: AccueilRoute
  readonly label: string
}

export interface AccueilGroup {
  readonly key: 'studies' | 'administration' | 'services'
  readonly title: string
  readonly items: readonly AccueilShortcut[]
}

export interface AccueilYearOption {
  readonly diaId: number
  readonly yearCode: string | null
  readonly label: string
}

export interface AccueilAnnouncement {
  readonly id: number | null
  readonly title: string
  readonly description: string | null
}

export interface AccueilGate {
  readonly reason: 'no-enrollment'
  readonly message: string
  readonly action: string
  readonly route: 'enrollments'
}

export type AccueilModel = {
  readonly state: ScreenState<unknown>['kind']
  readonly locale: Locale
  readonly uuid: StudentUuid | null
  readonly dir: Direction
  readonly greeting: string
  readonly name: string | null
  readonly photo: string | null
  readonly student: Student | null
  readonly enrollment: Enrollment | null
  readonly enrollmentLevel: string | null
  readonly enrollmentField: string | null
  readonly enrollmentLabel: string
  readonly yearOptions: readonly AccueilYearOption[]
  readonly currentYearCode: string | null
  readonly selected: YearSelection | null
  readonly gate: AccueilGate | null
  readonly shortcuts: readonly AccueilShortcut[]
  readonly groups: readonly AccueilGroup[]
  readonly announcements: {
    readonly kind: 'loading' | 'empty' | 'error' | 'ready' | 'cached' | 'saved-copy'
    readonly items: readonly AccueilAnnouncement[]
    readonly message: string | null
    readonly retry: string | null
  }
  readonly banner: string | null
  readonly error: string | null
  readonly retry: string | null
  readonly schedule: {
    readonly classes: readonly TimetableSession[]
    readonly exams: readonly ExamScheduleEntry[]
    readonly average: ReturnType<typeof latestAverage>
  } | null
}

export interface AccueilDeps {
  readonly client: AccueilClient
  /** `null` in a Saved copy: the cache's owner names the student. */
  readonly uuid: StudentUuid | null
  readonly queryClient: MobileQueryClient
  readonly store: YearSelectionStore
  readonly session: SessionState
  readonly locale: Locale
  readonly online?: boolean
  readonly now?: () => number
}

const GROUP_KEYS: readonly AccueilGroup['key'][] = ['studies', 'administration', 'services']

const ITEM_ROUTES: Record<AccueilGroup['key'], readonly AccueilRoute[]> = {
  studies: ['timetable', 'examSchedule', 'notes', 'releve'],
  administration: ['situation', 'quitus', 'enrollments'],
  services: ['transport', 'hebergement'],
}

const SHORTCUT_ROUTES: readonly AccueilRoute[] = ['timetable', 'notes', 'cards']

type Copy = (typeof messages)[Locale]['accueil']

/** Each row and shortcut is named by the title of the screen it opens, as the web's rows are. */
const titleOf = (locale: Locale, route: AccueilRoute): string => {
  const copy = messages[locale]
  const titles: Record<AccueilRoute, string> = {
    timetable: copy.timetable.title,
    examSchedule: copy.examSchedule.title,
    notes: copy.notes.title,
    releve: copy.releve.title,
    situation: copy.situation.title,
    quitus: copy.discharge.title,
    enrollments: copy.enrollments.title,
    transport: copy.transport.title,
    hebergement: copy.hebergement.title,
    cards: copy.destinations.cards,
  }
  return titles[route]
}

const groupsOf = (copy: Copy, locale: Locale): readonly AccueilGroup[] =>
  GROUP_KEYS.map((key) => ({
    key,
    title: copy.groups[key],
    items: ITEM_ROUTES[key].map((route) => ({ route, label: titleOf(locale, route) })),
  }))

const emptyModel = (locale: Locale): AccueilModel => {
  const copy = messages[locale].accueil
  return {
    state: 'loading',
    locale,
    uuid: null,
    dir: direction(locale),
    greeting: copy.greeting,
    name: null,
    photo: null,
    student: null,
    enrollment: null,
    enrollmentLevel: null,
    enrollmentField: null,
    enrollmentLabel: copy.enrollment.label,
    yearOptions: [],
    currentYearCode: null,
    selected: null,
    gate: null,
    shortcuts: SHORTCUT_ROUTES.map((route) => ({
      route,
      label: titleOf(locale, route),
    })),
    groups: groupsOf(copy, locale),
    announcements: {
      kind: 'loading',
      items: [],
      message: copy.announcements.loading,
      retry: null,
    },
    banner: null,
    error: null,
    retry: null,
    schedule: null,
  }
}

/** The skeleton: the same header, card and groups, with no data to print yet. */
export function initialAccueil(locale: Locale): AccueilModel {
  return emptyModel(locale)
}

const announcementView = (
  query: ScreenQueryResult<readonly AccueilAnnouncementSource[]>,
  locale: Locale,
): AccueilModel['announcements'] => {
  const copy = messages[locale].accueil.announcements
  const items = Array.isArray(query.data) ? query.data : []
  const view = (kind: AccueilModel['announcements']['kind'], message: string | null, retry: string | null) => ({
    kind,
    items: items.map((entry) => ({
      id: entry.id,
      title: pickLocalized(entry.title, locale) ?? '',
      description: pickLocalized(entry.description, locale),
    })),
    message,
    retry,
  })

  if (query.status === 'pending') return view('loading', copy.loading, null)
  // A failed banner is non-blocking: the screen keeps everything else, and only the banner
  // offers a retry. Data that already arrived stays shown even if a refetch failed.
  if (query.status === 'error' && items.length === 0) return view('error', copy.error, copy.retry)
  // No announcement is no block at all: nothing to say, heading included (spec 2026-12-09, item 12).
  if (items.length === 0) return view('empty', null, null)
  return view('ready', null, null)
}

/** Builds the whole screen once, from the reads the state contract names. */
export async function loadAccueil(deps: AccueilDeps): Promise<AccueilModel> {
  const { client, uuid, queryClient, store, session, locale } = deps
  const online = deps.online ?? true
  const now = deps.now?.() ?? Date.now()
  const copy = messages[locale]
  const self = copy.accueil
  const keys = uuid === null ? cachedStudentKeys(queryClient) : createStudentKeys(uuid)
  if (keys === null) {
    return { ...emptyModel(locale), state: 'error', error: copy.state.error, retry: copy.state.retry }
  }
  const studentUuid = keys.uuid
  const staleTime = staleTimeFor('slow')

  const enrollmentsRead = await readThroughCache<Enrollment[]>({
    queryClient,
    key: keys.enrollments(),
    session,
    fetch: () => client.getEnrollments(studentUuid),
    staleTime,
  })
  const [yearRead, studentRead, photoRead, announcementsRead] = await Promise.all([
    readThroughCache<{ readonly code: string | null } | null>({
      queryClient,
      key: keys.currentYear(),
      session,
      fetch: () => client.getCurrentYear(),
      staleTime,
    }),
    readThroughCache<Student>({
      queryClient,
      key: keys.profile(),
      session,
      fetch: () => client.getStudent(studentUuid),
      staleTime,
    }),
    readThroughCache<string | null>({
      queryClient,
      key: keys.photo(),
      session,
      fetch: () => client.getStudentPhoto(studentUuid),
      staleTime,
    }),
    readThroughCache<readonly AccueilAnnouncementSource[]>({
      queryClient,
      key: keys.announcements(),
      session,
      fetch: () => client.listAnnouncements(),
      staleTime,
    }),
  ])

  const enrollments = Array.isArray(enrollmentsRead.data) ? enrollmentsRead.data : []
  const currentYearCode = yearRead.data?.code ?? null
  const ordered = orderEnrollments(enrollments, currentYearCode)
  const stored = await store.read(studentUuid)
  const selection = resolveYearSelection({
    uuid: studentUuid,
    enrollments: ordered,
    currentYearCode,
    stored,
  })
  const selected =
    selection === null ? null : (ordered.find((entry) => entry.id === selection.diaId) ?? null)

  const noEnrollment = enrollmentsRead.status === 'success' && ordered.length === 0
  const resolved = resolveScreenState<readonly Enrollment[]>({
    query: enrollmentsRead,
    session,
    online,
    now,
    staleTime,
    platform: 'mobile',
    gate: noEnrollment ? { reason: 'no-enrollment' } : null,
  })

  const student = studentRead.data ?? null
  const photo = photoRead.data ?? null
  const name = student === null ? null : fullName(student, locale)

  const gate: AccueilGate | null =
    resolved.kind === 'gated' && resolved.reason === 'no-enrollment'
      ? {
          reason: 'no-enrollment',
          message:
            currentYearCode === null
              ? copy.gates.noEnrollmentNoYear
              : interpolate(copy.gates.noEnrollment, { year: currentYearCode }),
          action: copy.gates.noEnrollmentAction,
          route: 'enrollments',
        }
      : null

  const banner =
    resolved.kind === 'cached'
      ? interpolate(copy.banner.offline, { date: formatDate(locale, resolved.fetchedAt) })
      : null

  return {
    state: resolved.kind,
    locale,
    uuid: studentUuid,
    dir: direction(locale),
    greeting: self.greeting,
    name,
    photo,
    student,
    enrollment: selected,
    selected: selection,
    enrollmentLevel: pickLocalized(selected?.level, locale),
    enrollmentField: pickLocalized(selected?.program.field, locale),
    enrollmentLabel: self.enrollment.label,
    yearOptions: ordered.map((entry) => ({
      diaId: entry.id,
      yearCode: entry.yearCode,
      label: pickLocalized(entry.program.field, locale) ?? '',
    })),
    currentYearCode,
    gate,
    shortcuts: SHORTCUT_ROUTES.map((route) => ({
      route,
      label: titleOf(locale, route),
    })),
    groups: groupsOf(self, locale),
    announcements: announcementView(announcementsRead, locale),
    banner,
    error: resolved.kind === 'error' ? copy.state.error : null,
    retry: resolved.kind === 'error' ? copy.state.retry : null,
    schedule: null,
  }
}

/** Use the same enrollment keys as the three full screens, including when reading a Saved copy. */
async function loadSchedule(deps: AccueilDeps, model: AccueilModel): Promise<AccueilModel> {
  const { enrollment, uuid, currentYearCode } = model
  if (enrollment === null || uuid === null) return model
  const { client, queryClient, session, locale } = deps
  const copy = messages[locale]
  const keys = createStudentKeys(uuid)
  const { id: diaId, yearCode, offer } = enrollment
  const scope = { diaId, yearCode }
  const staleTime = staleTimeFor(resolveFreshnessTier('slow', yearCode, currentYearCode))
  const reportsStaleTime = staleTimeFor(resolveFreshnessTier(RELEVE_TIER, yearCode, currentYearCode))

  const read = <T>(key: QueryKey, fetch: () => Promise<T>, freshness = staleTime) =>
    readThroughCache({
      key,
      queryClient,
      session,
      staleTime: freshness,
      fetch: () => {
        if (client.session()?.uuid.toLowerCase() !== keys.uuid) throw new NoLiveSessionError()
        return fetch()
      },
    })

  const [classes, exams, reports] = await Promise.all([
    read(keys.timetable(diaId), () => client.getTimetable(diaId)),
    read(keys.examSchedule(scope), () => {
      const { id, levelId } = offer
      return id === null || levelId === null ? Promise.resolve([]) : client.getExamSchedule(id, levelId)
    }),
    read(keys.bilan(scope), () => client.listPeriodReports(uuid, diaId), reportsStaleTime),
  ])

  const stale = [classes, exams].filter((read) => read.status === 'error' && read.data?.length)
  const offline = stale.some(({ error }) => isOfflineFailure(error))
  const fetchedAt = stale.length > 0 ? Math.min(...stale.map((read) => read.dataUpdatedAt ?? 0)) : null
  const banner = fetchedAt === null
    ? null
    : interpolate(offline ? copy.banner.offline : copy.banner.stale, {
        date: formatDate(locale, fetchedAt),
      })

  return {
    ...model,
    state: banner !== null && model.state === 'ready' ? 'cached' : model.state,
    banner: model.banner ?? banner,
    schedule: {
      classes: classes.data ?? [],
      exams: exams.data ?? [],
      average: latestAverage(reports.data ?? []),
    },
  }
}

export interface AccueilController {
  model(): AccueilModel
  subscribe(listener: (model: AccueilModel) => void): () => void
  load(): Promise<AccueilModel>
  /** Writes the one persisted year selection, then re-reads the screen for that enrollment. */
  selectYear(diaId: number): Promise<AccueilModel>
}

/** The screen's small lifecycle, so a year switch is one call in the component. */
export function createAccueil(deps: AccueilDeps): AccueilController {
  let model = initialAccueil(deps.locale)
  const listeners = new Set<(model: AccueilModel) => void>()

  const set = (next: AccueilModel): void => {
    model = next
    for (const listener of [...listeners]) listener(next)
  }

  // Loads are numbered: only the newest one may write the model, so a slower earlier read
  // cannot put an older year back on screen.
  let started = 0
  let latest: Promise<AccueilModel> = Promise.resolve(model)

  const load = (): Promise<AccueilModel> => {
    const mine = (started += 1)
    latest = loadAccueil(deps).then(async (base) => {
      if (mine !== started) return model
      if (base.enrollment === null) {
        set(base)
        return model
      }
      set({
        ...base,
        schedule: model.enrollment?.id === base.enrollment.id ? model.schedule : null,
      })
      const next = await loadSchedule(deps, base)
      if (mine === started) set(next)
      return model
    })
    return latest
  }

  return {
    model: () => model,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    load,
    selectYear: async (diaId) => {
      const current = model.selected !== null || model.yearOptions.length > 0 ? model : await load()
      const option = current.yearOptions.find((entry) => entry.diaId === diaId)
      if (option === undefined) return current
      const uuid = current.uuid
      if (uuid === null) return current
      const before = started
      await deps.store.write({ uuid, diaId: option.diaId, yearCode: option.yearCode })
      // A reactive store announces the write and the screen has already started that reload;
      // only a store nobody listens to needs this call to read the new year.
      return started === before ? load() : latest
    },
  }
}
