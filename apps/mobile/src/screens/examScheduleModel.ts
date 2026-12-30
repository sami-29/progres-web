import type { ExamScheduleEntry } from '@progres/client'
import { examStartsOf, untimedExamFrom } from '@progres/hooks/schedule'
import { formatLongDate, interpolate, messages, pickLocalized, type Locale } from '@progres/i18n'
import { moduleHue } from '@progres/hooks/grades'
import { screenChrome, type ScreenChrome } from './chrome'
import { resolveState, stateData, type QueryInput } from './model'

/** One period of one exam day: the second level of the grouping. */
export interface PeriodGroup {
  readonly label: string
  readonly entries: readonly ExamScheduleEntry[]
}

/** One exam day, with its periods and the instant it is sorted by. */
export interface DateGroup {
  readonly at: number | null
  readonly label: string
  readonly periods: readonly PeriodGroup[]
}

/** One sitting as the screen renders it: the module, its time, its duration and the room. */
export interface ExamRow {
  readonly key: string
  readonly module: string | null
  /** The module's hue in the colour key; `null` for a sitting with no module. */
  readonly hue: number | null
  readonly time: string | null
  readonly duration: string | null
  readonly room: string | null
}

export interface ExamPeriodView {
  readonly label: string
  readonly entries: readonly ExamRow[]
}

export interface ExamDayView {
  readonly label: string
  readonly periods: readonly ExamPeriodView[]
}

export interface ExamScheduleModel extends ScreenChrome {
  readonly days: readonly ExamDayView[]
  readonly lead: ExamLead | null
}

export interface ExamLead {
  readonly module: string
  readonly date: string
  readonly time: string | null
  readonly room: string | null
  readonly countdownAt: number | null
}

export function examLead(
  entries: readonly ExamScheduleEntry[],
  locale: Locale,
  now: number,
  includeUntimed = false,
): ExamLead | null {
  const next = examStartsOf(entries).find(({ at }) => at > now)
  const lead = next ?? (includeUntimed ? untimedExamFrom(entries, now) : undefined)
  if (lead === undefined) return null
  return {
    module: pickLocalized(lead.entry.module, locale) ?? messages[locale].accueil.schedule.nextExam,
    date: formatLongDate(locale, lead.at, 'Africa/Algiers'),
    time: next?.entry.startsAt ?? null,
    room: lead.entry.room,
    countdownAt: next?.at ?? null,
  }
}

export type ExamScheduleInput = QueryInput<readonly ExamScheduleEntry[]> & {
  readonly locale: Locale
}

const byStartTime = (a: ExamScheduleEntry, b: ExamScheduleEntry): number =>
  (a.startsAt ?? '').localeCompare(b.startsAt ?? '')

/** The first time of day a group starts at; an empty string sorts before any real time. */
const earliestStart = (rows: readonly ExamScheduleEntry[]): string =>
  rows.reduce((earliest, row) => {
    const at = row.startsAt ?? ''
    if (at === '') return earliest
    return earliest === '' || at < earliest ? at : earliest
  }, '')

/** The day heading, in the student's locale; an unreadable date stays as MESRS sent it. */
const dayLabel = (locale: Locale, date: string, unknown: string): string => {
  if (date === '') return unknown
  const at = Date.parse(date)
  if (!Number.isFinite(at)) return date
  return formatLongDate(locale, at)
}

const parsedDate = (date: string | null): number | null => {
  if (date === null) return null
  const at = Date.parse(date)
  return Number.isFinite(at) ? at : null
}

/**
 * Grouped by date, then by period within that date (inventory, Planning examens). Both levels
 * are ordered by when they start, so MESRS's row order never decides what the student reads first.
 */
export function groupExams(
  entries: readonly ExamScheduleEntry[],
  locale: Locale,
  copy: { readonly periodUnknown: string; readonly dateUnknown: string },
): DateGroup[] {
  const byDate = new Map<string, ExamScheduleEntry[]>()
  for (const entry of entries) {
    const key = entry.date ?? ''
    byDate.set(key, [...(byDate.get(key) ?? []), entry])
  }

  const groups: DateGroup[] = [...byDate.entries()].map(([date, rows]) => {
    const byPeriod = new Map<string, ExamScheduleEntry[]>()
    for (const row of rows) {
      const label = pickLocalized(row.period, locale) ?? copy.periodUnknown
      byPeriod.set(label, [...(byPeriod.get(label) ?? []), row])
    }
    const periods: PeriodGroup[] = [...byPeriod.entries()]
      .map(([label, periodRows]) => ({
        label,
        entries: [...periodRows].sort(byStartTime),
        startsAt: earliestStart(periodRows),
      }))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .map(({ label, entries }) => ({ label, entries }))
    return { at: parsedDate(date), label: dayLabel(locale, date, copy.dateUnknown), periods }
  })

  // A date MESRS could not parse sorts last instead of first.
  return groups.sort((a, b) => {
    if (a.at === b.at) return 0
    if (a.at === null) return 1
    if (b.at === null) return -1
    return a.at - b.at
  })
}

/**
 * Planning examens: every sitting grouped by date, then by period, read from the offer and level
 * the selected enrollment belongs to. A past year is read-only, with one way back to this year.
 */
export function examScheduleModel(input: ExamScheduleInput): ExamScheduleModel {
  const self = messages[input.locale].examSchedule
  const state = resolveState(input)
  const exams = stateData(state) ?? []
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
  if (exams.length === 0) return { ...chrome, days: [], lead: null }

  const days = groupExams(exams, input.locale, {
    periodUnknown: self.periodUnknown,
    dateUnknown: self.dateUnknown,
  }).map((group) => ({
    label: group.label,
    periods: group.periods.map((period) => ({
      label: period.label,
      entries: period.entries.map((entry, index): ExamRow => ({
        key: `${group.label}-${period.label}-${entry.module.fr ?? index}`,
        module: pickLocalized(entry.module, input.locale),
        hue: moduleHue(entry.module),
        time: entry.startsAt,
        duration:
          entry.durationMinutes === null
            ? null
            : interpolate(self.duration, { minutes: String(entry.durationMinutes) }),
        room: entry.room,
      })),
    })),
  }))

  return { ...chrome, days, lead: examLead(exams, input.locale, input.now, true) }
}
