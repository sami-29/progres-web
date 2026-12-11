import type { Enrollment, LocalizedText, Student, StudentUuid } from '@progres/client'
import {
  createStudentKeys,
  orderEnrollments,
  resolveScreenState,
  resolveYearSelection,
  staleTimeFor,
  type ScreenQueryResult,
  type ScreenState,
  type SessionState,
  type YearSelection,
  type YearSelectionStore,
} from '@progres/hooks'
import { formatDate, interpolate, messages, direction, pickLocalized, type Direction, type Locale } from '@progres/i18n'
import { buildCardQrPayloads } from '@progres/hooks'
import { cachedStudentKeys } from '../cache/savedCopy'
import type { MobileRoute } from '../navigation'
import { fullName, initialsOf } from './identity'
import { readThroughCache, type MobileQueryClient } from './read'
import { qrSymbol, type QrSymbol } from '../qr'

/** The reads Accueil needs; `ProgresClient` satisfies it. */
export interface AccueilClient {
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
  readonly reason: 'no-enrolment'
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
  readonly initials: string | null
  readonly photo: string | null
  readonly student: Student | null
  readonly enrollment: Enrollment | null
  readonly enrollmentLevel: string | null
  readonly enrollmentField: string | null
  readonly enrollmentLabel: string
  /** The enrolment code the student card carries, as a scannable symbol. */
  readonly cardQr: QrSymbol | null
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

/** The catalogue key each destination's label comes from (the stack route names differ). */
const LABEL_KEYS: Record<AccueilRoute, keyof Copy['items']> = {
  timetable: 'timetable',
  examSchedule: 'examSchedule',
  notes: 'notes',
  releve: 'transcript',
  situation: 'situation',
  quitus: 'discharge',
  enrollments: 'enrollments',
  transport: 'transport',
  hebergement: 'accommodation',
  cards: 'enrollments',
}

const SHORTCUT_ROUTES: readonly AccueilRoute[] = ['timetable', 'notes', 'cards']

type Copy = (typeof messages)[Locale]['accueil']

const groupsOf = (copy: Copy, locale: Locale): readonly AccueilGroup[] =>
  GROUP_KEYS.map((key) => ({
    key,
    title: copy.groups[key],
    items: ITEM_ROUTES[key].map((route) => ({
      route,
      label:
        route === 'cards'
          ? messages[locale].destinations.cards
          : copy.items[LABEL_KEYS[route]],
    })),
  }))

const shortcutLabel = (copy: Copy, locale: Locale, route: AccueilRoute): string => {
  if (route === 'cards') return messages[locale].destinations.cards
  return copy.items[LABEL_KEYS[route]]
}

const emptyModel = (locale: Locale): AccueilModel => {
  const copy = messages[locale].accueil
  return {
    state: 'loading',
    locale,
    uuid: null,
    dir: direction(locale),
    greeting: copy.greeting,
    name: null,
    initials: null,
    photo: null,
    student: null,
    enrollment: null,
    enrollmentLevel: null,
    enrollmentField: null,
    enrollmentLabel: copy.enrolment.label,
    cardQr: null,
    yearOptions: [],
    currentYearCode: null,
    selected: null,
    gate: null,
    shortcuts: SHORTCUT_ROUTES.map((route) => ({
      route,
      label: shortcutLabel(copy, locale, route),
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
  if (items.length === 0) return view('empty', copy.empty, null)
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

  const noEnrolment = enrollmentsRead.status === 'success' && ordered.length === 0
  const resolved = resolveScreenState<readonly Enrollment[]>({
    query: enrollmentsRead,
    session,
    online,
    now,
    staleTime,
    platform: 'mobile',
    gate: noEnrolment ? { reason: 'no-enrolment' } : null,
  })

  const student = studentRead.data ?? null
  const photo = photoRead.data ?? null
  const name = student === null ? null : fullName(student, locale)
  const initials = name === null ? null : initialsOf(name)

  const cardPayload = buildCardQrPayloads(selected).inscription
  let cardQr: QrSymbol | null = null
  if (cardPayload !== null) {
    try {
      cardQr = qrSymbol(cardPayload)
    } catch {
      cardQr = null
    }
  }

  const gate: AccueilGate | null =
    resolved.kind === 'gated' && resolved.reason === 'no-enrolment'
      ? {
          reason: 'no-enrolment',
          message:
            currentYearCode === null
              ? copy.gates.noEnrolmentNoYear
              : interpolate(copy.gates.noEnrolment, { year: currentYearCode }),
          action: copy.gates.noEnrolmentAction,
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
    initials,
    photo,
    student,
    enrollment: selected,
    selected: selection,
    enrollmentLevel: pickLocalized(selected?.level, locale),
    enrollmentField: pickLocalized(selected?.program.field, locale),
    enrollmentLabel: self.enrolment.label,
    cardQr,
    yearOptions: ordered.map((entry) => ({
      diaId: entry.id,
      yearCode: entry.yearCode,
      label: pickLocalized(entry.program.field, locale) ?? '',
    })),
    currentYearCode,
    gate,
    shortcuts: SHORTCUT_ROUTES.map((route) => ({
      route,
      label: shortcutLabel(self, locale, route),
    })),
    groups: groupsOf(self, locale),
    announcements: announcementView(announcementsRead, locale),
    banner,
    error: resolved.kind === 'error' ? copy.state.error : null,
    retry: resolved.kind === 'error' ? copy.state.retry : null,
  }
}

export interface AccueilController {
  model(): AccueilModel
  subscribe(listener: (model: AccueilModel) => void): () => void
  load(): Promise<AccueilModel>
  /** Writes the one persisted year selection, then re-reads the screen for that enrolment. */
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
    latest = loadAccueil(deps).then((next) => {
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
