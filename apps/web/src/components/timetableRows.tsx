import type { TimetableSession } from '@progres/client'
import { formatWeekday, pickLocalized, type Locale } from '@progres/i18n'
import { messages } from '../copy'
import { ModuleDot } from './ModuleDot'
import { moduleSubject } from './moduleColour'

// MESRS supplies a campus date and a wall-clock time. Algeria uses UTC+01 year-round.
export const ALGIERS_OFFSET_MS = 60 * 60 * 1000

/** The weekday (0 = Sunday) and the `HH:MM` that Algiers reads at an instant. */
export function campusClock(at: number): { readonly day: number; readonly time: string } {
  const local = new Date(at + ALGIERS_OFFSET_MS)
  return { day: local.getUTCDay(), time: local.toISOString().slice(11, 16) }
}

/** Only a clock time can be placed against now; anything else MESRS sent is shown as sent. */
const CLOCK = /^\d{2}:\d{2}$/

export const byStartTime = (a: TimetableSession, b: TimetableSession): number =>
  (a.startsAt ?? '').localeCompare(b.startsAt ?? '')

export const sessionsOfDay = (sessions: readonly TimetableSession[], day: number): TimetableSession[] =>
  sessions.filter((session) => session.day === day).sort(byStartTime)

export type SessionStatus = 'now' | 'next'

/**
 * Room kinds MESRS writes before a room's number ("Salle 12", "Amphi A", "مدرج 2"). A room that
 * already names its kind keeps its own wording; only a bare code ("B12") gets the label.
 */
const ROOM_KINDS = ['salle', 'amphi', 'labo', 'atelier', 'biblio', 'قاعة', 'مدرج', 'مخبر']

const needsRoomLabel = (room: string, label: string): boolean => {
  const start = room.trimStart().toLowerCase()
  return ![...ROOM_KINDS, label.toLowerCase()].some((kind) => start.startsWith(kind))
}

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
    if (session.day === null || startsAt === null || !CLOCK.test(startsAt)) continue
    const daysAhead = (session.day - day + 7) % 7
    if (daysAhead > 0 || startsAt > time) upcoming.push([`${daysAhead} ${startsAt}`, session])
    else if (endsAt !== null && CLOCK.test(endsAt) && time < endsAt) statuses.set(session, 'now')
  }
  const soonest = upcoming.map(([when]) => when).sort()[0]
  for (const [when, session] of upcoming) if (when === soonest) statuses.set(session, 'next')
  return statuses
}

/**
 * One class as a row: the time on one line, the start bold and the end lighter; the module by its
 * subject, marked with its colour; the room on its chip. It styles itself through the
 * `session-*` classes (`sessionRowCss`), so any list on any screen can carry it.
 */
export function SessionLine(props: {
  locale: Locale
  session: TimetableSession
  /** Names the weekday on the row, and says this when MESRS published none. */
  noDay?: string
  status?: SessionStatus
  /** A room that is a bare code ("B12") takes this word ahead of it; one that names its kind keeps its own. */
  roomLabel?: string
}) {
  const { session, locale, noDay, status, roomLabel } = props
  const { startsAt, endsAt, room } = session
  const module = moduleSubject(session.module, locale)
  const period = pickLocalized(session.period, locale)

  return (
    <li
      class="session-row"
      data-session-id={session.id ?? ''}
      aria-current={status === 'now' ? 'time' : undefined}
    >
      {startsAt !== null && (
        <bdi dir="ltr" class="session-time" data-clock={CLOCK.test(startsAt) ? '' : undefined}>
          <strong>{startsAt}</strong>
          {endsAt !== null && <span>–{endsAt}</span>}
        </bdi>
      )}
      <div class="session-info">
        {noDay !== undefined && (
          <span class="session-day">
            {session.day === null ? noDay : formatWeekday(locale, session.day)}{' '}
          </span>
        )}
        {status !== undefined && (
          <span class="session-status" data-status={status}>
            {messages[locale].timetable[status]}{' '}
          </span>
        )}
        {module !== null && (
          <span class="session-module">
            <ModuleDot module={session.module} />
            {module}{' '}
          </span>
        )}
        {period !== null && <span class="session-kind">{period}</span>}
      </div>
      {room !== null && (
        <span class="session-room">
          {roomLabel !== undefined && needsRoomLabel(room, roomLabel) && <span>{roomLabel}</span>}
          <bdi>{room}</bdi>
        </span>
      )}
    </li>
  )
}
