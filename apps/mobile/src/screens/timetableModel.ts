import type { TimetableSession } from '@progres/client'
import { formatWeekday, messages, pickLocalized, type Locale } from '@progres/i18n'
import { screenChrome, type ScreenChrome } from './chrome'
import { resolveState, stateData, type QueryInput } from './model'

/** MESRS numbers the day 0 = Sunday; the week runs Sunday to Saturday. */
export const WEEK = [0, 1, 2, 3, 4, 5, 6] as const

/** One session as one line: the times, the module, its period and the room. */
export interface TimetableRow {
  readonly key: string
  readonly time: string | null
  readonly module: string | null
  readonly period: string | null
  readonly room: string | null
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
  readonly gridLabel: string
  readonly listLabel: string
}

export type TimetableView = 'grid' | 'list'
export type TimetableInput = QueryInput<readonly TimetableSession[]> & { readonly locale: Locale }

const byStartTime = (a: TimetableSession, b: TimetableSession): number =>
  (a.startsAt ?? '').localeCompare(b.startsAt ?? '')

/** A session with no readable day keeps its place in the list, after the placed ones. */
const inWeekOrder = (sessions: readonly TimetableSession[]): TimetableSession[] =>
  [...sessions].sort(
    (a, b) => (a.day ?? WEEK.length) - (b.day ?? WEEK.length) || byStartTime(a, b),
  )

const rowOf = (session: TimetableSession, locale: Locale, key: string): TimetableRow => ({
  key,
  time:
    session.startsAt === null
      ? null
      : session.endsAt === null
        ? session.startsAt
        : `${session.startsAt}–${session.endsAt}`,
  module: pickLocalized(session.module, locale),
  period: pickLocalized(session.period, locale),
  room: session.room,
})

/**
 * Emploi du temps: the week as a grid or as a list, both read from the selected enrolment. The
 * grid is the whole week, Sunday first, and a day with no session says so; the list carries the
 * weekday of each session, and names the one session MESRS could not place.
 */
export function timetableModel(input: TimetableInput): TimetableModel {
  const self = messages[input.locale].timetable
  const state = resolveState(input)
  const sessions = stateData(state) ?? []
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
  const withContent = sessions.length > 0 && (state.kind === 'ready' || state.kind === 'cached' || state.kind === 'saved-copy' || state.kind === 'gated')

  const days: TimetableDay[] = withContent
    ? WEEK.map((day) => {
        const rows = sessions
          .filter((session) => session.day === day)
          .sort(byStartTime)
          .map((session, index) => rowOf(session, input.locale, `${day}-${session.id ?? index}`))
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
        ...rowOf(session, input.locale, `list-${session.id ?? index}`),
        day:
          session.day === null ? self.dayUnknown : formatWeekday(input.locale, session.day),
      }))
    : []

  return {
    ...chrome,
    days,
    list,
    showsViewSwitch: withContent,
    gridLabel: self.viewGrid,
    listLabel: self.viewList,
  }
}
