import type { TimetableSession } from '@progres/client'
import { documentAttributes, formatWeekday, type Locale } from '@progres/i18n'
import { messages } from '../copy'
import { sessionsOfDay, type SessionStatus } from '@progres/hooks/schedule'
import { SessionLine } from './timetableRows'

// MESRS numbers the day 0 = Sunday; the week runs Sunday to Saturday.
export const WEEK = [0, 1, 2, 3, 4, 5, 6] as const

const PANEL_ID = 'timetable-day'
const tabId = (day: number): string => `timetable-tab-${day}`

/** Today when it has classes, else the next day that has some, wrapping into next week. */
const openingDay = (sessions: readonly TimetableSession[], today: number): number =>
  WEEK.map((ahead) => (today + ahead) % WEEK.length).find((day) =>
    sessions.some((session) => session.day === day),
  ) ?? today

export interface TimetableDaysProps {
  readonly locale: Locale
  readonly sessions: readonly TimetableSession[]
  /** The campus weekday, 0 = Sunday. */
  readonly today: number
  readonly statuses: ReadonlyMap<TimetableSession, SessionStatus>
  /** The day the student chose; `null` until they choose, so the opening day follows today. */
  readonly picked: number | null
  readonly onPick: (day: number) => void
}

/**
 * The week as day tabs and the open day's classes: a WAI-ARIA tab list with automatic
 * activation. The arrows follow the reading direction, so they mirror in Arabic.
 */
export function TimetableDays(props: TimetableDaysProps) {
  const { locale, sessions, today } = props
  const copy = messages[locale]
  const self = copy.timetable
  const selected = props.picked ?? openingDay(sessions, today)
  const rows = sessionsOfDay(sessions, selected)
  const forward = documentAttributes(locale).dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight'
  const backward = forward === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft'

  const onKeyDown = (event: KeyboardEvent): void => {
    const targets: Record<string, number> = {
      [forward]: (selected + 1) % WEEK.length,
      [backward]: (selected + WEEK.length - 1) % WEEK.length,
      Home: 0,
      End: WEEK.length - 1,
    }
    const day = targets[event.key]
    if (day === undefined) return
    event.preventDefault()
    props.onPick(day)
    ;(event.currentTarget as HTMLElement).querySelector<HTMLElement>(`#${tabId(day)}`)?.focus()
  }

  return (
    <div data-view="day">
      <div role="tablist" aria-label={self.days} onKeyDown={onKeyDown}>
        {WEEK.map((day) => (
          <button
            key={day}
            type="button"
            role="tab"
            id={tabId(day)}
            aria-label={formatWeekday(locale, day)}
            aria-selected={day === selected}
            aria-controls={day === selected ? PANEL_ID : undefined}
            aria-current={day === today ? 'date' : undefined}
            data-empty={sessions.some((session) => session.day === day) ? undefined : ''}
            tabIndex={day === selected ? 0 : -1}
            onClick={() => props.onPick(day)}
          >
            {formatWeekday(locale, day, 'short').replace(/\.$/u, '')}
          </button>
        ))}
      </div>
      <div
        class="guide-sheet"
        role="tabpanel"
        id={PANEL_ID}
        aria-labelledby={tabId(selected)}
        tabIndex={0}
      >
        <h2>{formatWeekday(locale, selected)}</h2>
        {rows.length === 0 ? (
          <p>{self.noSession}</p>
        ) : (
          <ul class="guide-ruled guide-session-list">
            {rows.map((session, index) => (
              <SessionLine
                key={`${selected}-${session.id ?? index}`}
                locale={locale}
                session={session}
                status={props.statuses.get(session)}
                roomLabel={copy.accueil.schedule.room}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
