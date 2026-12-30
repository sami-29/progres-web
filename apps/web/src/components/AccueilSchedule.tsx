import type { Enrollment, ExamScheduleEntry, StudentUuid, TimetableSession } from '@progres/client'
import {
  resolveFreshnessTier,
  resolveScreenState,
  staleTimeFor,
  type QueryClient,
  type ScreenQueryResult,
} from '@progres/hooks/cache'
import { formatDayHeading, formatLongDate, pickLocalized, type Locale } from '@progres/i18n'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { messages } from '../copy'
import { Icon } from '../icons'
import { useRefetchPolicy } from '../session/useRefetchPolicy'
import { LiveExamCountdown } from './ExamCountdown'
import { moduleSubject } from './moduleColour'
import { ModuleDot } from './ModuleDot'
import {
  readExamSchedule,
  readTimetable,
  type ExamScheduleReader,
  type TimetableReader,
} from './scheduleQueries'
import {
  ALGIERS_OFFSET_MS,
  examStartsOf,
  campusClock,
  formatSpan,
  sessionProgress,
  sessionStatuses,
  sessionsOfDay,
  type SessionStatus,
} from '@progres/hooks/schedule'
import { SessionLine } from './timetableRows'

type TimetableRead = ScreenQueryResult<readonly TimetableSession[]>
type ExamRead = ScreenQueryResult<readonly ExamScheduleEntry[]>

interface AccueilScheduleProps {
  readonly locale: Locale
  readonly client: TimetableReader & ExamScheduleReader
  readonly queryClient: QueryClient
  readonly uuid: StudentUuid
  readonly enrollment: Enrollment
  readonly currentYearCode: string | null
  readonly online: boolean
  readonly clock: () => number
  readonly initialTimetable?: Promise<TimetableRead>
  readonly initialExams?: Promise<ExamRead>
  /**
   * The same two reads when Accueil already holds their results, so the first render shows the
   * day and the next exam instead of an empty frame that fills in a moment later.
   */
  readonly settled?: { readonly timetable: TimetableRead | null; readonly exams: ExamRead | null }
  /**
   * Reports the date of the oldest block on screen that a refresh failed to renew, or `null`
   * when every block shown is current. Accueil turns it into its Cached state and notice.
   */
  readonly onCached?: (fetchedAt: number | null) => void
}

function NextExam(props: {
  readonly locale: Locale
  readonly entry: ExamScheduleEntry
  readonly at: number
  readonly clock: () => number
  readonly onStarted: () => void
}) {
  const { locale, entry, at } = props
  const copy = messages[locale].accueil.schedule
  const subject = moduleSubject(entry.module, locale)
  const date = formatLongDate(locale, at, 'Africa/Algiers')

  return (
    <section class="exam guide-exam" aria-labelledby="accueil-next-exam">
      <h2 id="accueil-next-exam" class="sr-only">
        {copy.nextExam}
      </h2>
      <div class="exam-panel">
        <div class="exam-info">
          {subject !== null && (
            <strong>
              <ModuleDot module={entry.module} />
              {subject}
            </strong>
          )}
          <p>
            <Icon name="calendar-days" />
            <time dateTime={new Date(at).toISOString()}>
              {date} <bdi dir="ltr">{entry.startsAt}</bdi>
            </time>
          </p>
          {entry.room !== null && (
            <p>
              <Icon name="graduation-cap" />
              <bdi>{entry.room}</bdi>
            </p>
          )}
        </div>
        <LiveExamCountdown locale={locale} at={at} clock={props.clock} onStarted={props.onStarted} />
      </div>
    </section>
  )
}

/**
 * The class that matters now, set large: the one in progress with how much of it is left, or
 * else today's next one with how long until it starts. The room rides beside it, because the
 * room is what a student checks on the way.
 */
function NowClass(props: {
  readonly locale: Locale
  readonly session: TimetableSession
  readonly status: SessionStatus
  readonly now: number
}) {
  const { locale, session, status, now } = props
  const copy = messages[locale]
  const module = moduleSubject(session.module, locale) ?? copy.timetable[status]
  const period = pickLocalized(session.period, locale)
  const progress = sessionProgress(session, status, now)
  const running = progress?.kind === 'running'
  const share = running ? progress.share : 0
  const units = copy.accueil.schedule
  const until =
    progress?.kind === 'until' ? `${units.startsIn} ${formatSpan(progress.minutes, units)}` : null
  const left = running ? `${units.remaining} ${formatSpan(progress.minutesLeft, units)}` : null

  return (
    <section class="now guide-field-content" data-status={status} aria-labelledby="accueil-now">
      <h2 id="accueil-now" class="guide-display">
        {module}
      </h2>
      <p class="now-meta">
        <span class="now-status guide-capsule" data-status={status}>
          {copy.timetable[status]}
        </span>
        {session.room !== null && (
          <span class="guide-capsule" data-tone="room">
            <span>{copy.accueil.schedule.room}</span> <bdi>{session.room}</bdi>
          </span>
        )}
        {period !== null && (
          <span class="guide-capsule" data-tone="kind">
            {period}
          </span>
        )}
        {until !== null && <span class="now-until">{until}</span>}
      </p>
      {running && (
        <div class="now-track">
          <div
            class="now-bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(share * 100)}
            aria-valuetext={left ?? undefined}
            aria-label={module}
            style={`--share:${share.toFixed(3)}`}
          >
            <span />
          </div>
          <div class="now-times">
            <bdi dir="ltr">{session.startsAt}</bdi>
            <strong>{left}</strong>
            <bdi dir="ltr">{session.endsAt}</bdi>
          </div>
        </div>
      )}
    </section>
  )
}

/** Keyed by enrollment so a switch discards both blocks before loading the next pair. */
export function AccueilSchedule(props: AccueilScheduleProps) {
  const {
    locale,
    client,
    queryClient,
    uuid,
    enrollment,
    currentYearCode,
    online,
    clock,
    initialTimetable,
    initialExams,
    settled,
    onCached,
  } = props
  const diaId = enrollment.id
  const yearCode = enrollment.yearCode
  const [timetable, setTimetable] = useState<TimetableRead | null>(settled?.timetable ?? null)
  const [examRead, setExamRead] = useState<ExamRead | null>(settled?.exams ?? null)
  const clockRef = useRef(clock)
  clockRef.current = clock
  const [now, setNow] = useState(clock)
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let active = true
    const request = {
      queryClient,
      selection: { uuid, diaId, yearCode },
      currentYearCode,
      enrollment,
      refresh: refresh > 0,
    }
    const timetableRead =
      refresh === 0 && initialTimetable !== undefined
        ? initialTimetable
        : readTimetable({ ...request, client })
    const examsRead =
      refresh === 0 && initialExams !== undefined
        ? initialExams
        : readExamSchedule({ ...request, client })
    void timetableRead.then((result) => {
      if (active) setTimetable(result)
    })
    void examsRead.then((result) => {
      if (active) setExamRead(result)
    })
    return () => { active = false }
  }, [
    client,
    queryClient,
    uuid,
    diaId,
    yearCode,
    enrollment.offer.id,
    enrollment.offer.levelId,
    currentYearCode,
    refresh,
    initialTimetable,
    initialExams,
  ])
  useRefetchPolicy(online, () => setRefresh((value) => value + 1))

  const sessions = timetable?.data ?? []
  const examData = examRead?.data
  const examStarts = useMemo(() => examStartsOf(examData ?? []), [examData])
  const next = examStarts.find(({ at }) => at > now)
  const hasNextExam = next !== undefined
  const hasTimetable = sessions.length > 0
  // The countdown keeps its own one-second clock; the classes only need the minute.
  useEffect(() => {
    if (!hasNextExam && !hasTimetable) return
    setNow(clockRef.current())
    const timer = window.setInterval(() => setNow(clockRef.current()), 60_000)
    return () => window.clearInterval(timer)
  }, [hasNextExam, hasTimetable])

  const today = sessionsOfDay(sessions, campusClock(now).day)
  // The row happening now and the one after it keep their state wherever the student looks.
  const statuses = sessionStatuses(sessions, now)

  // A block that is on screen but could not be renewed is Cached, with the date its data was read.
  const staleTime = staleTimeFor(resolveFreshnessTier('slow', yearCode, currentYearCode))
  const cachedAtOf = <T,>(read: ScreenQueryResult<T> | null): number[] => {
    if (read === null) return []
    const state = resolveScreenState({
      query: read,
      session: 'live',
      online,
      now,
      staleTime,
      platform: 'web',
    })
    return state.kind === 'cached' ? [state.fetchedAt] : []
  }
  const cachedAt = [
    ...(today.length > 0 ? cachedAtOf(timetable) : []),
    ...(hasNextExam ? cachedAtOf(examRead) : []),
  ]
  const oldest = cachedAt.length === 0 ? null : Math.min(...cachedAt)
  const onCachedRef = useRef(onCached)
  onCachedRef.current = onCached
  useEffect(() => {
    onCachedRef.current?.(oldest)
    return () => onCachedRef.current?.(null)
  }, [oldest])

  const copy = messages[locale].accueil.schedule
  const dayName = formatDayHeading(locale, now, { now, timeZone: 'Africa/Algiers' })
  // The class in progress leads; with none, today's next one does. A finished day leads with none.
  const lead =
    today.find((session) => statuses.get(session) === 'now') ??
    today.find((session) => statuses.get(session) === 'next')
  const leadStatus = lead === undefined ? undefined : statuses.get(lead)
  return (
    <>
      {lead !== undefined && leadStatus !== undefined && (
        <NowClass locale={locale} session={lead} status={leadStatus} now={now} />
      )}
      {today.length > 0 && (
        <section class="classes guide-sheet" aria-labelledby="accueil-today">
          <div class="section-heading">
            <h2 id="accueil-today">{copy.today}</h2>
            <p>
              <Icon name="calendar-days" />
              <time dateTime={new Date(now + ALGIERS_OFFSET_MS).toISOString().slice(0, 10)}>
                {dayName}
              </time>
            </p>
          </div>
          <ul class="guide-ruled guide-session-list">
            {today.map((session, index) => (
              <SessionLine
                key={`${session.id ?? ''}-${index}`}
                locale={locale}
                session={session}
                status={statuses.get(session)}
                roomLabel={copy.room}
              />
            ))}
          </ul>
        </section>
      )}
      {next !== undefined && (
        <NextExam
          locale={locale}
          entry={next.entry}
          at={next.at}
          clock={() => clockRef.current()}
          onStarted={() => setNow(clockRef.current())}
        />
      )}
    </>
  )
}
