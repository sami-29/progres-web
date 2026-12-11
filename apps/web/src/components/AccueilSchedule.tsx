import type { Enrollment, ExamScheduleEntry, StudentUuid, TimetableSession } from '@progres/client'
import {
  resolveFreshnessTier,
  resolveScreenState,
  staleTimeFor,
  type QueryClient,
  type ScreenQueryResult,
} from '@progres/hooks/cache'
import { formatDayHeading, formatLongDate, type Locale } from '@progres/i18n'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { messages } from '../copy'
import { Icon } from '../icons'
import { useRefetchPolicy } from '../session/useRefetchPolicy'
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
  campusClock,
  sessionStatuses,
  sessionsOfDay,
  SessionLine,
} from './timetableRows'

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
   * Reports the date of the oldest block on screen that a refresh failed to renew, or `null`
   * when every block shown is current. Accueil turns it into its Cached state and notice.
   */
  readonly onCached?: (fetchedAt: number | null) => void
}

const MINUTE = 60
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

function examStart(entry: ExamScheduleEntry): number | null {
  const date = entry.date?.match(/^\d{4}-\d{2}-\d{2}(?=T|$)/u)?.[0]
  const time = entry.startsAt
  if (date === undefined || time === null || !/^([01]\d|2[0-3]):[0-5]\d$/u.test(time)) {
    return null
  }
  const at = Date.parse(`${date}T${time}:00+01:00`)
  if (!Number.isFinite(at)) return null
  // Date.parse can roll out-of-range days over into the next month.
  return new Date(at + ALGIERS_OFFSET_MS).toISOString().startsWith(date) ? at : null
}

/** The time left as the comp shows it: days when there are any, then hours and minutes. */
function Countdown(props: { readonly locale: Locale; readonly seconds: number }) {
  const copy = messages[props.locale].accueil.schedule
  const days = Math.floor(props.seconds / DAY)
  const hours = Math.floor((props.seconds % DAY) / HOUR)
  const minutes = Math.floor((props.seconds % HOUR) / MINUTE)
  const units: readonly (readonly [number, string])[] = [
    ...(days > 0 ? [[days, days === 1 ? copy.day : copy.days] as const] : []),
    [hours, copy.hours],
    [minutes, copy.minutes],
  ]
  return (
    <div class="countdown">
      <span>{copy.startsIn}</span>
      <div class="countdown-units">
        {units.map(([value, label]) => (
          <div key={label}>
            <bdi dir="ltr">{value}</bdi>
            <span>{label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function NextExam(props: {
  readonly locale: Locale
  readonly entry: ExamScheduleEntry
  readonly at: number
  readonly now: number
}) {
  const { locale, entry, at, now } = props
  const copy = messages[locale].accueil.schedule
  const subject = moduleSubject(entry.module, locale)
  const date = formatLongDate(locale, at, 'Africa/Algiers')

  return (
    <section class="exam" aria-labelledby="accueil-next-exam">
      <h2 id="accueil-next-exam">{copy.nextExam}</h2>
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
        <Countdown locale={locale} seconds={Math.max(0, Math.ceil((at - now) / 1000))} />
      </div>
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
    onCached,
  } = props
  const diaId = enrollment.id
  const yearCode = enrollment.yearCode
  const [timetable, setTimetable] = useState<TimetableRead | null>(null)
  const [examRead, setExamRead] = useState<ExamRead | null>(null)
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
  const examStarts = useMemo(
    () => (examData ?? []).flatMap((entry) => {
      const at = examStart(entry)
      return at === null ? [] : [{ entry, at }]
    }).sort((a, b) => a.at - b.at),
    [examData],
  )
  const next = examStarts.find(({ at }) => at > now)
  const hasNextExam = next !== undefined
  const hasTimetable = sessions.length > 0
  useEffect(() => {
    if (!hasNextExam && !hasTimetable) return
    setNow(clockRef.current())
    const timer = window.setInterval(() => setNow(clockRef.current()), hasNextExam ? 1000 : 60_000)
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
  return (
    <>
      {today.length > 0 && (
        <section class="classes" aria-labelledby="accueil-today">
          <div class="section-heading">
            <h2 id="accueil-today">{copy.today}</h2>
            <p>
              <Icon name="calendar-days" />
              <time dateTime={new Date(now + ALGIERS_OFFSET_MS).toISOString().slice(0, 10)}>
                {dayName}
              </time>
            </p>
          </div>
          <ul class="class-list">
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
      {next !== undefined && <NextExam locale={locale} entry={next.entry} at={next.at} now={now} />}
    </>
  )
}
