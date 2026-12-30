import type { TimetableSession } from '@progres/client'
import { moduleHue } from '@progres/hooks/grades'
import {
  byStartTime,
  campusClock,
  needsRoomLabel,
  sessionStatuses,
  sessionsOfDay,
  weekLead,
  type SessionStatus,
} from '@progres/hooks/schedule'
import { formatWeekday, messages, pickLocalized, type Locale } from '@progres/i18n'
import { screenChrome, type ScreenChrome } from './chrome'
import { resolveState, stateData, type QueryInput } from './model'

/** MESRS numbers the day 0 = Sunday; the week runs Sunday to Saturday. */
export const WEEK = [0, 1, 2, 3, 4, 5, 6] as const

/** One session as one line: the times, the module, its period and the room. */
export interface TimetableRow {
  readonly key: string
  readonly time: string | null
  readonly startsAt: string | null
  readonly endsAt: string | null
  readonly module: string | null
  /** The module's hue in the colour key, 1 to 6; `null` for a class with no module. */
  readonly hue: number | null
  readonly period: string | null
  readonly room: string | null
  /** "Salle", said before a bare room code ("B12"); `null` when the room names its own kind. */
  readonly roomLabel: string | null
  readonly status: SessionStatus | null
}

export interface TimetableDay {
  readonly day: number
  readonly label: string
  readonly rows: readonly TimetableRow[]
  readonly noSession: string | null
}

export interface TimetableModel extends ScreenChrome {
  readonly days: readonly TimetableDay[]
  readonly list: readonly (TimetableRow & { readonly day: string })[]
  readonly showsViewSwitch: boolean
  /** The one-day view's name, the web's: "Par jour". */
  readonly dayLabel: string
  readonly listLabel: string
  readonly today: number
  readonly openingDay: number
  readonly lead: (TimetableRow & { readonly day: number | null }) | null
}

export type TimetableView = 'day' | 'list'
export type TimetableInput = QueryInput<readonly TimetableSession[]> & {
  readonly locale: Locale
  readonly currentYear?: boolean
}

/** A session with no readable day keeps its place in the list, after the placed ones. */
const inWeekOrder = (sessions: readonly TimetableSession[]): TimetableSession[] =>
  [...sessions].sort((a, b) => (a.day ?? WEEK.length) - (b.day ?? WEEK.length) || byStartTime(a, b))

const roomLabelOf = (room: string | null, locale: Locale): string | null => {
  const label = messages[locale].accueil.schedule.room
  return room !== null && needsRoomLabel(room, label) ? label : null
}

export const timetableRow = (
  session: TimetableSession,
  locale: Locale,
  key: string,
  status: SessionStatus | undefined,
): TimetableRow => ({
  key,
  time:
    session.startsAt === null
      ? null
      : session.endsAt === null
        ? session.startsAt
        : `${session.startsAt}–${session.endsAt}`,
  startsAt: session.startsAt,
  endsAt: session.endsAt,
  module: pickLocalized(session.module, locale),
  hue: moduleHue(session.module),
  period: pickLocalized(session.period, locale),
  room: session.room,
  roomLabel: roomLabelOf(session.room, locale),
  status: status ?? null,
})

/**
 * Emploi du temps: the week one day at a time or as a list, both read from the selected enrollment. The
 * day view reads the whole week, Sunday first, and a day with no session says so; the list carries the
 * weekday of each session, and names the one session MESRS could not place.
 */
export function timetableModel(input: TimetableInput): TimetableModel {
  const self = messages[input.locale].timetable
  const state = resolveState(input)
  const sessions = stateData(state) ?? []
  const today = campusClock(input.now).day
  const statuses = sessionStatuses(input.currentYear === false ? [] : sessions, input.now)
  const lead = weekLead(sessions, statuses, input.now)?.session
  const chrome = screenChrome({
    state,
    kind: state.kind,
    locale: input.locale,
    online: input.online,
    copy: {
      title: self.title,
      errorDetail: self.errorDetail,
      offlineDetail: self.offlineDetail,
      cachedStale: self.cachedStale,
    },
    emptyText: self.empty,
  })
  const withContent = sessions.length > 0

  const days: TimetableDay[] = withContent
    ? WEEK.map((day) => {
        const rows = sessionsOfDay(sessions, day).map((session, index) =>
          timetableRow(
            session,
            input.locale,
            `${day}-${session.id ?? index}`,
            statuses.get(session),
          ),
        )
        return {
          day,
          label: formatWeekday(input.locale, day),
          rows,
          noSession: rows.length === 0 ? self.noSession : null,
        }
      })
    : []

  const list = withContent
    ? inWeekOrder(sessions).map((session, index) => ({
        ...timetableRow(
          session,
          input.locale,
          `list-${session.id ?? index}`,
          statuses.get(session),
        ),
        day: session.day === null ? self.dayUnknown : formatWeekday(input.locale, session.day),
      }))
    : []

  return {
    ...chrome,
    days,
    list,
    showsViewSwitch: withContent,
    dayLabel: self.viewDay,
    listLabel: self.viewList,
    today,
    openingDay:
      WEEK.map((ahead) => (today + ahead) % WEEK.length).find((day) => days[day]?.rows.length) ??
      today,
    lead:
      lead === undefined
        ? null
        : {
            ...timetableRow(lead, input.locale, 'lead', statuses.get(lead)),
            day: lead.day,
          },
  }
}
