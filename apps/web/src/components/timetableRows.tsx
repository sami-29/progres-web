import type { TimetableSession } from '@progres/client'
import { needsRoomLabel, type SessionStatus } from '@progres/hooks/schedule'
import { formatWeekday, pickLocalized, type Locale } from '@progres/i18n'
import { messages } from '../copy'
import { ModuleDot } from './ModuleDot'
import { moduleSubject } from './moduleColour'

const CLOCK = /^\d{2}:\d{2}$/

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
