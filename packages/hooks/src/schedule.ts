import type { ExamScheduleEntry, TimetableSession } from '@progres/client'

// MESRS supplies a campus date and a wall-clock time. Algeria uses UTC+01 year-round.
export const ALGIERS_OFFSET_MS = 60 * 60 * 1000

/** The weekday (0 = Sunday) and the `HH:MM` that Algiers reads at an instant. */
export function campusClock(at: number): { readonly day: number; readonly time: string } {
  const local = new Date(at + ALGIERS_OFFSET_MS)
  return { day: local.getUTCDay(), time: local.toISOString().slice(11, 16) }
}

/** Only a clock time can be placed against now; anything else MESRS sent is shown as sent. */
const CLOCK_TIME = /^([01]\d|2[0-3]):([0-5]\d)$/u

/** Minutes since midnight for a clean `HH:MM`, or `null` for a time MESRS did not write cleanly. */
export function clockMinutes(time: string | null): number | null {
  const match = time === null ? null : CLOCK_TIME.exec(time)
  return match === null ? null : Number(match[1]) * 60 + Number(match[2])
}

export const byStartTime = (a: TimetableSession, b: TimetableSession): number =>
  (a.startsAt ?? '').localeCompare(b.startsAt ?? '')

export const sessionsOfDay = (
  sessions: readonly TimetableSession[],
  day: number,
): TimetableSession[] => sessions.filter((session) => session.day === day).sort(byStartTime)

export type SessionStatus = 'now' | 'next'

/**
 * The classes in progress at an instant, and the one or ones that start soonest after it within
 * the coming week. A class that already ended today is not next, even when nothing else follows.
 */
export function sessionStatuses(
  sessions: readonly TimetableSession[],
  at: number,
): ReadonlyMap<TimetableSession, SessionStatus> {
  const { day, time } = campusClock(at)
  const statuses = new Map<TimetableSession, SessionStatus>()
  const upcoming: (readonly [string, TimetableSession])[] = []
  for (const session of sessions) {
    const { startsAt, endsAt } = session
    if (session.day === null || startsAt === null || clockMinutes(startsAt) === null) continue
    const daysAhead = (session.day - day + 7) % 7
    if (daysAhead > 0 || startsAt > time) upcoming.push([`${daysAhead} ${startsAt}`, session])
    else if (endsAt !== null && clockMinutes(endsAt) !== null && time < endsAt) statuses.set(session, 'now')
  }
  const soonest = upcoming.map(([when]) => when).sort()[0]
  for (const [when, session] of upcoming) if (when === soonest) statuses.set(session, 'next')
  return statuses
}

/**
 * The class that leads the timetable's field: the one in progress, or else the next one. The
 * statuses mark the whole week, so the next class can wrap to next Sunday; only the remaining days
 * of the current week can lead.
 */
export function weekLead<T extends TimetableSession>(
  sessions: readonly T[],
  statuses: ReadonlyMap<TimetableSession, SessionStatus>,
  at: number,
): { readonly session: T; readonly status: SessionStatus } | undefined {
  const current = sessions.find((session) => statuses.get(session) === 'now')
  if (current !== undefined) return { session: current, status: 'now' }
  const next = sessions.find((session) => statuses.get(session) === 'next')
  return next !== undefined && next.day !== null && next.day >= campusClock(at).day
    ? { session: next, status: 'next' }
    : undefined
}

export type SessionProgress =
  | { readonly kind: 'running'; readonly share: number; readonly minutesLeft: number }
  | { readonly kind: 'until'; readonly minutes: number }

/**
 * How far into today's class the clock is, or how long until today's next one starts. Only for a
 * session on today's campus day; `null` when a time is malformed, the class has ended or its start
 * has passed.
 */
export function sessionProgress(
  session: Pick<TimetableSession, 'startsAt' | 'endsAt'>,
  status: SessionStatus,
  at: number,
): SessionProgress | null {
  const clock = clockMinutes(campusClock(at).time)
  const start = clockMinutes(session.startsAt)
  if (clock === null || start === null) return null
  if (status === 'next') return start > clock ? { kind: 'until', minutes: start - clock } : null
  const end = clockMinutes(session.endsAt)
  if (end === null || end <= start || clock >= end) return null
  return {
    kind: 'running',
    share: Math.min(1, Math.max(0, (clock - start) / (end - start))),
    minutesLeft: end - clock,
  }
}

/** "32 min", "2 h", "1 h 20": a span in the countdown's own units, which the caller words. */
export function formatSpan(
  minutes: number,
  units: { readonly hours: string; readonly minutes: string },
): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} ${units.minutes}`
  return rest === 0 ? `${hours} ${units.hours}` : `${hours} ${units.hours} ${rest}`
}

const dayOf = (entry: ExamScheduleEntry): string | undefined =>
  entry.date?.match(/^\d{4}-\d{2}-\d{2}(?=T|$)/u)?.[0]

function examStart(entry: ExamScheduleEntry): number | null {
  const date = dayOf(entry)
  const time = entry.startsAt
  if (date === undefined || time === null || clockMinutes(time) === null) {
    return null
  }
  const at = Date.parse(`${date}T${time}:00+01:00`)
  if (!Number.isFinite(at)) return null
  // Date.parse can roll out-of-range days over into the next month.
  return new Date(at + ALGIERS_OFFSET_MS).toISOString().startsWith(date) ? at : null
}

/** Dated sittings in start order on the Algiers clock, shared by both schedule views. */
export function examStartsOf(entries: readonly ExamScheduleEntry[]) {
  return entries
    .flatMap((entry) => {
      const at = examStart(entry)
      return at === null ? [] : [{ entry, at }]
    })
    .sort((a, b) => a.at - b.at)
}

/** The first sitting from today on that has a day but no usable time, so nothing to count down to. */
export function untimedExamFrom(entries: readonly ExamScheduleEntry[], now: number) {
  const today = new Date(now + ALGIERS_OFFSET_MS).toISOString().slice(0, 10)
  return entries
    .flatMap((entry) => {
      const day = dayOf(entry)
      if (day === undefined || day < today || examStart(entry) !== null) return []
      const at = Date.parse(`${day}T12:00:00+01:00`)
      return Number.isFinite(at) ? [{ entry, at }] : []
    })
    .sort((a, b) => a.at - b.at)[0]
}

const MINUTE = 60
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** The countdown uses whole days, hours and minutes on both platforms. */
export function examCountdown(at: number, now: number) {
  const seconds = Math.max(0, Math.ceil((at - now) / 1000))
  return {
    days: Math.floor(seconds / DAY),
    hours: Math.floor((seconds % DAY) / HOUR),
    minutes: Math.floor((seconds % HOUR) / MINUTE),
  }
}

/**
 * Room kinds MESRS writes before a room's number ("Salle 12", "Amphi A", "مدرج 2"). A room that
 * already names its kind keeps its own wording; only a bare code ("B12") gets the label.
 */
const ROOM_KINDS = ['salle', 'amphi', 'labo', 'atelier', 'biblio', 'قاعة', 'مدرج', 'مخبر']

/** Whether a room needs `label` ("Salle") before it: only a bare code ("B12") does. */
export const needsRoomLabel = (room: string, label: string): boolean => {
  const start = room.trimStart().toLowerCase()
  return ![...ROOM_KINDS, label.toLowerCase()].some((kind) => start.startsWith(kind))
}
