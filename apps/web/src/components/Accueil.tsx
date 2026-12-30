import { latestAverage } from '@progres/hooks/grades'
import { nameOf } from './studentName'
import {
  type AcademicYear,
  type Announcement,
  type Enrollment,
  type ExamScheduleEntry,
  type PeriodReport,
  type SessionIdentity,
  type Student,
  type StudentUuid,
  type TimetableSession,
} from '@progres/client'
import {
  browserKeyValueStore,
  createStudentKeys,
  createYearSelectionStore,
  orderEnrollments,
  resolveScreenState,
  resolveYearSelection,
  staleTimeFor,
  type QueryKey,
  type ScreenQueryResult,
  type SessionSource,
  type StudentKeys,
  type YearSelection,
  type YearSelectionStore,
} from '@progres/hooks/cache'
import { formatDate, interpolate, pickLocalized, type Locale } from '@progres/i18n'
import { messages } from '../copy'
import { useEffect, useRef, useState } from 'preact/hooks'
import { keepData, readWebQuery } from './queryState'
import {
  readExamSchedule,
  readTimetable,
  type ExamScheduleReader,
  type TimetableReader,
} from './scheduleQueries'
import { href as screenHref } from '../routes'
import { bootScreen, type Boot } from '../session/boot'
import { useRefetchPolicy } from '../session/useRefetchPolicy'
import type { CguClient } from './CguGate'
import { webQueryCache, type WebQueryCache } from '../session/queryCache'
import { StateView } from './ScreenStates'
import { YearBar, type YearBarEnrollment } from './YearBar'
import { frameFor, SCREEN_CLASS } from './ScreenFrame'
import { Arrow } from '../arrow'
import { AverageBlock } from './Grade'

/** The state contract's set for Accueil (ADR 0006, inventory row 3). */
export const ACCUEIL_STATES = [
  'loading',
  'empty',
  'error',
  'cached',
  'gated',
  'ready',
] as const

/** The reads this screen needs; `ProgresClient` satisfies it. */
export interface AccueilClient
  extends SessionSource, TimetableReader, ExamScheduleReader {
  /** Local only: the identity of a session already signed in, or `null`. */
  restore(): Promise<SessionIdentity | null>
  getStudent(uuid: StudentUuid): Promise<Student>
  getStudentPhoto(uuid: StudentUuid): Promise<string | null>
  getEnrollments(uuid: StudentUuid): Promise<Enrollment[]>
  getCurrentYear(): Promise<AcademicYear | null>
  listAnnouncements(): Promise<Announcement[]>
  /** The transcript's period bilans, read only for the semester average beside the exam. */
  listPeriodReports(uuid: StudentUuid, diaId: number): Promise<PeriodReport[]>
}

export interface AccueilProps {
  locale: Locale
  /** Where a student with no session goes; defaults to this locale's Connexion. */
  signIn?: string
  /** Injected in tests; the page uses the real cookie-auth client. */
  client?: AccueilClient
  /** Injected in tests; the page lets the screen create its own gate client. */
  readonly gateClient?: CguClient | null
  /** Injected in tests; the page uses the web query cache (IndexedDB). */
  cache?: WebQueryCache
  /** Injected in tests; the page uses `localStorage`. */
  store?: YearSelectionStore
  /** Injected in tests; `navigator.onLine` in the browser. */
  isOnline?: () => boolean
  /** Injected in tests; `Date.now` in the browser, and the date the cached banner shows. */
  now?: () => number
  /** Injected in tests; the page lets the browser navigate. */
  onLeave?: (href: string) => void
}

/** Everything the screen paints once the reads resolve. */
interface AccueilData {
  readonly enrollments: readonly Enrollment[]
  readonly currentYearCode: string | null
  readonly student: Student | null
}

type ScheduleComponent = (typeof import('./AccueilSchedule'))['AccueilSchedule']

interface ScheduleReads {
  readonly diaId: Enrollment['id']
  readonly timetable: Promise<ScreenQueryResult<readonly TimetableSession[]>>
  readonly exams: Promise<ScreenQueryResult<readonly ExamScheduleEntry[]>>
  /** Their results when they came back before the field was revealed. */
  readonly settled?: {
    readonly timetable: ScreenQueryResult<readonly TimetableSession[]> | null
    readonly exams: ScreenQueryResult<readonly ExamScheduleEntry[]> | null
  }
}

/**
 * How long the field waits for the schedule, the average and the announcements so it can show
 * them in one paint. A read slower than this shows up on its own when it lands.
 */
export const FIELD_SETTLE_MS = 700

/** A read's result, or `null` when it failed: waiting on it never throws. */
const settleOf = <T,>(read: Promise<T>): Promise<T | null> => read.then((value) => value, () => null)

/** The card, the profile and the year are Slow (ADR 0004): 24 hours, then Cached with its date. */
const STALE_TIME = staleTimeFor('slow')

/**
 * Accueil on the Guide Map: the title and the year, the student on the field (name, programme and
 * institution, with the way to Cartes), the class in progress, the next exam, the semester
 * average, today's classes and the announcements when there are any. Every read is its own query,
 * so a failed banner leaves the panel and the grid working (inventory row 3).
 */
export function Accueil(props: AccueilProps) {
  const frame = frameFor('accueil', 'home', messages[props.locale].destinations.home)
  return bootScreen<AccueilClient>(props, { frame }, (boot) => (
    <AccueilBody {...props} boot={boot} />
  ))
}

function AccueilBody(props: AccueilProps & { readonly boot: Boot<AccueilClient> }) {
  const clock = props.now ?? Date.now
  const copy = messages[props.locale]
  const self = copy.accueil

  const createdCache = useRef<WebQueryCache | null>(null)
  const cache = (): WebQueryCache => {
    if (props.cache !== undefined) return props.cache
    createdCache.current ??= webQueryCache()
    return createdCache.current
  }

  const createdStore = useRef<YearSelectionStore | null>(null)
  const selectionStore = (): YearSelectionStore => {
    if (props.store !== undefined) return props.store
    createdStore.current ??= createYearSelectionStore({ store: browserKeyValueStore() })
    return createdStore.current
  }

  const [query, setQuery] = useState<ScreenQueryResult<AccueilData>>({ status: 'pending' })
  const [announcements, setAnnouncements] = useState<ScreenQueryResult<Announcement[]>>({
    status: 'pending',
  })
  const [session, setSession] = useState<SessionIdentity | null>(null)
  const [selection, setSelection] = useState<YearSelection | null>(null)
  const [Schedule, setSchedule] = useState<ScheduleComponent | null>(null)
  const [scheduleReads, setScheduleReads] = useState<ScheduleReads | null>(null)
  const [scheduleCachedAt, setScheduleCachedAt] = useState<number | null>(null)
  const [average, setAverage] = useState<{ diaId: number; reports: readonly PeriodReport[] } | null>(null)
  const scheduleModule = useRef<Promise<ScheduleComponent | null> | null>(null)
  /** Past the settle wait, the announcements no longer hold the field back. */
  const [waitOver, setWaitOver] = useState(false)
  const online = props.boot.online

  const keys = useRef<StudentKeys | null>(null)
  const started = useRef(false)

  const readQuery = <T,>(key: QueryKey, queryFn: () => Promise<T>) =>
    readWebQuery(cache().queryClient, key, queryFn, STALE_TIME)

  const loadAnnouncements = async (studentKeys: StudentKeys): Promise<void> => {
    setAnnouncements((previous) => ({ status: 'pending', ...keepData(previous) }))
    const read = await readQuery(studentKeys.announcements(), () =>
      props.boot.client.listAnnouncements(),
    )
    setAnnouncements(read)
  }

  const loadScreen = async (): Promise<void> => {
    setQuery((previous) => ({ status: 'pending', ...keepData(previous) }))
    const current = props.boot.identity
    setSession(current)

    try {
      if (!started.current) {
        // Wipe-before-hydrate, then the persisted copy is readable (#34).
        started.current = true
        await cache().start(props.boot.client)
      }
    } catch {
      // A cache that cannot start is not the screen's failure: the reads below still run.
    }

    const studentKeys = createStudentKeys(current.uuid)
    keys.current = studentKeys
    // The CGU gate already read the profile on this load: the card shows that read, not a second.
    const gateStudent = props.boot.student
    if (gateStudent !== null) cache().queryClient.setQueryData(studentKeys.profile(), gateStudent)

    const enrollmentsRead = await readQuery(studentKeys.enrollments(), () =>
      props.boot.client.getEnrollments(current.uuid),
    )

    if (enrollmentsRead.status === 'error' && enrollmentsRead.data === undefined) {
      setQuery({ status: 'error', error: enrollmentsRead.error })
      await loadAnnouncements(studentKeys)
      return
    }

    const [yearRead, studentRead] = await Promise.all([
      readQuery(studentKeys.currentYear(), () => props.boot.client.getCurrentYear()),
      readQuery(studentKeys.profile(), () => props.boot.client.getStudent(current.uuid)),
    ])

    const list = Array.isArray(enrollmentsRead.data) ? enrollmentsRead.data : []
    const currentYearCode = yearRead.data?.code ?? null
    const ordered = orderEnrollments(list, currentYearCode)
    const stored = await selectionStore().read(current.uuid)
    setSelection(
      resolveYearSelection({
        uuid: current.uuid,
        enrollments: ordered,
        currentYearCode,
        stored,
      }),
    )
    setQuery({
      status: enrollmentsRead.status === 'error' ? 'error' : 'success',
      data: {
        enrollments: ordered,
        currentYearCode,
        student: studentRead.data ?? null,
      },
      dataUpdatedAt: clock(),
      ...(enrollmentsRead.status === 'error' ? { error: enrollmentsRead.error } : {}),
    })

    await loadAnnouncements(studentKeys)
  }

  const latestLoad = useRef(loadScreen)
  latestLoad.current = loadScreen

  useEffect(() => {
    void latestLoad.current()
  }, [])

  useRefetchPolicy(online, () => void latestLoad.current())

  useEffect(() => {
    const timer = setTimeout(() => setWaitOver(true), FIELD_SETTLE_MS)
    return () => clearTimeout(timer)
  }, [])

  const data = query.data ?? null
  const enrollments = data?.enrollments ?? []
  const selected =
    selection === null
      ? (enrollments[0] ?? null)
      : (enrollments.find((entry) => entry.id === selection.diaId) ?? enrollments[0] ?? null)

  useEffect(() => {
    if (selected === null || data === null) return
    let active = true
    scheduleModule.current ??= import('./AccueilSchedule').then(
      (mod) => mod.AccueilSchedule,
      () => null,
    )
    const chunk = scheduleModule.current
    // The same two reads the schedule screens make, so the first load and a refresh agree.
    const request = {
      queryClient: cache().queryClient,
      client: props.boot.client,
      selection: {
        uuid: props.boot.identity.uuid,
        diaId: selected.id,
        yearCode: selected.yearCode,
      },
      currentYearCode: data.currentYearCode,
      enrollment: selected,
    }
    const diaId = selected.id
    const timetable = readTimetable(request)
    const exams = readExamSchedule(request)
    // The average is a nicety: a failed read leaves the day on its own.
    const client = props.boot.client
    const uuid = props.boot.identity.uuid
    const averageRead = readQuery(createStudentKeys(uuid).bilan({ yearCode: selected.yearCode, diaId }), () =>
      client.listPeriodReports(uuid, diaId),
    )

    // Everything lands in one render when it is back in time; past the wait, each part on its own.
    let revealed = false
    const revealEach = (): void => {
      if (!active || revealed) return
      revealed = true
      setScheduleReads({ diaId, timetable, exams })
      void chunk.then((component) => {
        if (active && component !== null) setSchedule(() => component)
      })
      void averageRead.then((read) => {
        if (active && Array.isArray(read.data)) setAverage({ diaId, reports: read.data })
      })
    }
    const timer = setTimeout(revealEach, FIELD_SETTLE_MS)
    void Promise.all([chunk, settleOf(timetable), settleOf(exams), settleOf(averageRead)]).then(
      ([component, timetableRead, examRead, read]) => {
        if (!active || revealed) return
        revealed = true
        clearTimeout(timer)
        if (component !== null) setSchedule(() => component)
        setScheduleReads({ diaId, timetable, exams, settled: { timetable: timetableRead, exams: examRead } })
        if (read !== null && Array.isArray(read.data)) setAverage({ diaId, reports: read.data })
      },
    )
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [
    selected?.id,
    selected?.yearCode,
    selected?.offer.id,
    selected?.offer.levelId,
    data?.currentYearCode,
  ])

  const choose = (next: YearSelection): void => {
    setSelection(next)
    void selectionStore().write(next)
  }

  const resolved = resolveScreenState({
    query,
    // Accueil only renders under a live session: no session sends the student to sign in.
    session: 'live',
    online,
    now: clock(),
    staleTime: STALE_TIME,
    platform: 'web',
    gate:
      data !== null && enrollments.length === 0 ? { reason: 'no-enrollment' } : null,
  })

  const announcementState = resolveScreenState({
    query: announcements,
    session: 'live',
    online,
    now: clock(),
    staleTime: STALE_TIME,
    platform: 'web',
  })

  const student = data?.student ?? null
  const name = student === null ? null : nameOf(student, props.locale)
  // The blocks under the name show together once they are in, so a late one never pushes another.
  // Once shown for an enrollment they stay: a refresh in the background never hides them again.
  const shownFor = useRef<number | null>(null)
  const fieldReady =
    (selected !== null && shownFor.current === selected.id) ||
    ((selected === null || scheduleReads?.diaId === selected.id) &&
      (announcementState.kind !== 'loading' || waitOver))
  if (fieldReady && selected !== null) shownFor.current = selected.id

  const yearOptions: YearBarEnrollment[] = enrollments.map((entry) => ({
    diaId: entry.id,
    yearCode: entry.yearCode,
    label: pickLocalized(entry.program.field, props.locale) ?? '',
  }))

  // A block that could not be renewed makes the whole screen Cached, with that block's date.
  const kind =
    resolved.kind === 'ready' && scheduleCachedAt !== null ? 'cached' : resolved.kind
  const banner =
    resolved.kind === 'cached'
      ? interpolate(copy.banner.offline, {
          date: formatDate(props.locale, resolved.fetchedAt),
        })
      : scheduleCachedAt === null
        ? null
        : interpolate(copy.banner.stale, { date: formatDate(props.locale, scheduleCachedAt) })

  const announcementList =
    announcementState.kind === 'ready' || announcementState.kind === 'cached'
      ? announcementState.data
      : []

  const join = (parts: readonly (string | null | undefined)[]): string =>
    parts.filter((part): part is string => part !== null && part !== undefined && part !== '').join(' · ')
  /** What the student studies, then where and in which year. */
  const programme =
    selected === null
      ? ''
      : join([pickLocalized(selected.level, props.locale), pickLocalized(selected.program.field, props.locale)])
  const standing =
    selected === null ? '' : join([pickLocalized(selected.institution, props.locale), selected.yearCode])

  const closed =
    average === null || selected === null || average.diaId !== selected.id
      ? null
      : latestAverage(average.reports)
  const averageBlock =
    closed === null ? null : (
      <AverageBlock
        locale={props.locale}
        average={closed.average}
        class="average"
        labelledBy="accueil-average"
        title={
          <h2 id="accueil-average">
            <span>{self.schedule.average}</span>
            <span class="average-period">{pickLocalized(closed.period, props.locale)}</span>
          </h2>
        }
      >
        <a class="average-link guide-capsule" href={screenHref(props.locale, 'notes')}>
          <span>{copy.destinations.notes}</span>
          <Arrow />
        </a>
      </AverageBlock>
    )

  // Beside today's classes when the student's sheet is up; on its own otherwise.
  const announcementsBlock =
    announcementState.kind === 'error' || announcementList.length > 0 ? (
          <section
            class="accueil-announcements guide-sheet"
            aria-labelledby="accueil-announcements"
            data-announcements={announcementState.kind}
          >
            <h2 id="accueil-announcements">{self.announcements.title}</h2>
            {announcementState.kind === 'error' && (
              <StateView
                kind="error"
                message={self.announcements.error}
                retryLabel={self.announcements.retry}
                onRetry={() => {
                  const studentKeys = keys.current
                  if (studentKeys !== null) void loadAnnouncements(studentKeys)
                }}
              />
            )}
            {announcementList.length > 0 && (
              <ul>
                {announcementList.map((entry) => {
                  const title = pickLocalized(entry.title, props.locale)
                  const description = pickLocalized(entry.description, props.locale)
                  return (
                    <li key={entry.id ?? title ?? ''}>
                      {title === null ? null : <strong>{title}</strong>}{
                        description === null ? null : <span>{description}</span>
                      }
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        ) : null

  return (
    <main
      class={SCREEN_CLASS.accueil}
      data-state={kind}
      data-states={ACCUEIL_STATES.join(' ')}
      data-announcements={announcementState.kind}
      data-field={name !== null && name !== '' && !fieldReady ? 'settling' : undefined}
      aria-busy={resolved.kind === 'loading' || announcementState.kind === 'loading'}
    >
      <div class="home-heading">
        <h1>{copy.destinations.home}</h1>
        {data !== null && session !== null ? (
          <YearBar
            locale={props.locale}
            uuid={session.uuid}
            enrollments={yearOptions}
            currentYearCode={data.currentYearCode}
            selected={selection}
            onSelect={choose}
            enrollmentsHref={screenHref(props.locale, 'enrollments')}
          />
        ) : resolved.kind === 'loading' ? (
          <span class="accueil-year-placeholder" data-placeholder="" aria-hidden="true" />
        ) : null}
      </div>

      {banner === null ? null : (
        <p class="guide-cached" role="status">
          {banner}
        </p>
      )}

      {resolved.kind === 'error' && (
        <StateView
          kind="error"
          message={copy.state.error}
          retryLabel={copy.state.retry}
          onRetry={() => void loadScreen()}
        />
      )}

      {name !== null && name !== '' ? (
        <section class="today" aria-labelledby="accueil-today-name">
          {/* One frank line: who this is, what they study, and the way to their cards. */}
          <div class="today-who">
            <h2 class="today-name" id="accueil-today-name">
              {name}
            </h2>
            <span class="today-where">
              {programme === '' ? null : <span>{programme}</span>}
              {standing === '' ? null : <span>{standing}</span>}
            </span>
            <a
              class="today-cards guide-capsule"
              data-tone="neutral"
              href={screenHref(props.locale, 'cards')}
            >
              <span>{copy.destinations.cards}</span>
              <Arrow />
            </a>
          </div>

          {fieldReady &&
            Schedule !== null &&
            selected !== null &&
            data !== null &&
            scheduleReads?.diaId === selected.id && (
              <Schedule
                key={selected.id}
                locale={props.locale}
                client={props.boot.client}
                queryClient={cache().queryClient}
                uuid={props.boot.identity.uuid}
                enrollment={selected}
                currentYearCode={data.currentYearCode}
                online={online}
                clock={clock}
                initialTimetable={scheduleReads.timetable}
                initialExams={scheduleReads.exams}
                settled={scheduleReads.settled}
                onCached={setScheduleCachedAt}
              />
            )}
          {fieldReady && averageBlock}
          {fieldReady && announcementsBlock}
        </section>
      ) : resolved.kind === 'loading' ? (
        <span
          class="identity-placeholder guide-skeleton-field"
          data-placeholder=""
          aria-hidden="true"
        />
      ) : null}

      {name !== null && name !== '' ? null : announcementsBlock}

    </main>
  )
}
