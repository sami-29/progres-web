import type { ExamScheduleEntry, SessionIdentity } from '@progres/client'
import { formatDate, formatDayHeading, interpolate, pickLocalized, type Locale } from '@progres/i18n'
import { messages } from '../copy'
import { resolveFreshnessTier, staleTimeFor } from '@progres/hooks/freshness'
import type { YearSelectionStore } from '@progres/hooks/selection'
import { resolveScreenState, type ScreenState } from '@progres/hooks/state'
import { href } from '../routes'
import { bootScreen, type Boot } from '../session/boot'
import type { WebQueryCache } from '../session/queryCache'
import type { CguClient } from './CguGate'
import { DataRegion } from './DataRegion'
import { StateView } from './ScreenStates'
import { YearBar, type YearBarEnrollment } from './YearBar'
import { frameFor, SCREEN_CLASS } from './ScreenFrame'
import { fieldLabel, type YearContextClient } from './yearContext'
import { readExamSchedule, type ExamScheduleReader } from './scheduleQueries'
import { useSchedule } from './useSchedule'
import { ModuleDot } from './ModuleDot'
import { moduleSubject } from './moduleColour'

/** The state contract's set for Planning examens (ADR 0006); Saved copy is mobile only. */
export const EXAM_SCHEDULE_STATES = [
  'loading',
  'empty',
  'error',
  'cached',
  'gated',
  'ready',
] as const

export interface ExamScheduleClient extends YearContextClient, ExamScheduleReader {
  restore(): Promise<SessionIdentity | null>
}

export interface ExamScheduleProps {
  locale: Locale
  /** Injected in tests; the page uses the real cookie-auth client. */
  client?: ExamScheduleClient
  /** Injected in tests; the page lets the screen create its own gate client. */
  readonly gateClient?: CguClient | null
  /** Injected in tests; the page uses `localStorage`. */
  store?: YearSelectionStore
  /** Injected in tests; the page uses the web query cache (IndexedDB). */
  cache?: WebQueryCache
  /** Injected in tests; `navigator.onLine` in the browser. */
  isOnline?: () => boolean
  /** Injected in tests; `Date.now` in the browser, and the date the cached banner shows. */
  now?: () => number
  /** Injected in tests; the page lets the browser navigate. */
  onLeave?: (href: string) => void
  /** Where a student without a session goes; defaults to this locale's sign-in. */
  signIn?: string
}

/** One period of one exam day: the second level of the grouping. */
interface PeriodGroup {
  readonly label: string
  readonly entries: readonly ExamScheduleEntry[]
}

/** One exam day, with its periods and the instant it is sorted by. */
interface DateGroup {
  readonly at: number | null
  readonly label: string
  readonly periods: readonly PeriodGroup[]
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

/** The day heading, in the student's locale; a date MESRS sent unreadable is a date not stated. */
const dayLabel = (locale: Locale, date: string, unknown: string, now: number): string => {
  const at = Date.parse(date)
  return Number.isFinite(at) ? formatDayHeading(locale, at, { now }) : unknown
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
  now: number = Date.now(),
): DateGroup[] {
  const byDate = new Map<string, ExamScheduleEntry[]>()
  for (const entry of entries) {
    // Every unreadable date is the same unstated day, so those sittings share one group.
    const key = parsedDate(entry.date) === null ? '' : (entry.date ?? '')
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
    return { at: parsedDate(date), label: dayLabel(locale, date, copy.dateUnknown, now), periods }
  })

  // A date MESRS could not parse sorts last instead of first.
  return groups.sort((a, b) => {
    if (a.at === b.at) return 0
    if (a.at === null) return 1
    if (b.at === null) return -1
    return a.at - b.at
  })
}


function ExamLine(props: { locale: Locale; entry: ExamScheduleEntry; duration: string }) {
  const { entry, locale } = props
  const module = moduleSubject(entry.module, locale)
  return (
    <li data-exam-start={entry.startsAt ?? ''}>
      {module !== null && (
        <span>
          <ModuleDot module={entry.module} />
          {module}
        </span>
      )}
      {entry.startsAt !== null && <span> <bdi dir="ltr">{entry.startsAt}</bdi></span>}
      {entry.durationMinutes !== null && (
        <span> {interpolate(props.duration, { minutes: String(entry.durationMinutes) })}</span>
      )}
      {entry.room !== null && (
        <span>
          {' '}
          <bdi>{entry.room}</bdi>
        </span>
      )}
    </li>
  )
}

/**
 * Planning examens: every sitting grouped by date, then by period, read from the offer and level
 * the selected enrolment belongs to. A past year reads like any other.
 */
export function ExamSchedule(props: ExamScheduleProps) {
  const frame = frameFor('examSchedule', 'list', messages[props.locale].examSchedule.title)
  return bootScreen<ExamScheduleClient>(props, { frame }, (boot) => (
    <ExamScheduleBody {...props} boot={boot} />
  ))
}

function ExamScheduleBody(props: ExamScheduleProps & { readonly boot: Boot<ExamScheduleClient> }) {
  const copy = messages[props.locale]
  const self = copy.examSchedule
  const clock = props.now ?? Date.now

  const online = props.boot.online
  const { scope, query, choose, retry } = useSchedule<ExamScheduleClient, readonly ExamScheduleEntry[]>(
    props,
    readExamSchedule,
  )

  const resolved: ScreenState<readonly ExamScheduleEntry[]> = resolveScreenState({
    query,
    session: 'live',
    online,
    now: clock(),
    staleTime: staleTimeFor(
      resolveFreshnessTier('slow', scope?.selected?.yearCode ?? null, scope?.currentYearCode ?? null),
    ),
    platform: 'web',
    gate:
      scope !== null && scope.enrollments.length === 0 ? { reason: 'no-enrolment' } : null,
  })

  const data =
    resolved.kind === 'ready' || resolved.kind === 'cached' || resolved.kind === 'gated'
      ? resolved.data
      : null
  const exams = data ?? []

  const cause =
    resolved.kind !== 'error' ? null : online ? self.errorDetail : self.offlineDetail
  const banner =
    resolved.kind !== 'cached'
      ? null
      : interpolate(resolved.reason === 'offline' ? copy.banner.offline : self.cachedStale, {
          date: formatDate(props.locale, resolved.fetchedAt),
        })

  const options: YearBarEnrollment[] =
    scope === null
      ? []
      : scope.enrollments.map((entry) => ({
          diaId: entry.id,
          yearCode: entry.yearCode,
          label: fieldLabel(entry, props.locale),
        }))

  const groups =
    exams.length === 0
      ? []
      : groupExams(exams, props.locale, {
          periodUnknown: self.periodUnknown,
          dateUnknown: self.dateUnknown,
        }, clock())

  return (
    <main
      class={SCREEN_CLASS.examSchedule}
      data-state={resolved.kind}
      data-states={EXAM_SCHEDULE_STATES.join(' ')}
      aria-busy={resolved.kind === 'loading'}
    >
      <h1>{self.title}</h1>

      {scope !== null && (
        <YearBar
          locale={props.locale}
          uuid={scope.uuid}
          enrollments={options}
          currentYearCode={scope.currentYearCode}
          selected={scope.selected}
          onSelect={choose}
          enrollmentsHref={href(props.locale, 'enrollments')}
        />
      )}

      {banner !== null && <p role="status">{banner}</p>}

      <DataRegion
        locale={props.locale}
        busy={resolved.kind === 'loading'}
        placeholder={<StateView kind="loading" rows={4} />}
      >
        {cause !== null && (
          <StateView
            kind="error"
            message={cause}
            retryLabel={copy.state.retry}
            onRetry={retry}
          />
        )}

        {resolved.kind === 'empty' && <StateView kind="empty" message={self.empty} />}

        {groups.length > 0 && (
          <div data-view="dates">
            {groups.map((group) => (
              <section key={group.label} data-exam-date={group.label}>
                <h2>{group.label}</h2>
                {group.periods.map((period) => (
                  <section key={`${group.label}-${period.label}`} data-exam-period={period.label}>
                    <h3>{period.label}</h3>
                    <ul>
                      {period.entries.map((entry, index) => (
                        <ExamLine
                          key={`${group.label}-${period.label}-${entry.module.fr ?? index}`}
                          locale={props.locale}
                          entry={entry}
                          duration={self.duration}
                        />
                      ))}
                    </ul>
                  </section>
                ))}
              </section>
            ))}
          </div>
        )}
      </DataRegion>
    </main>
  )
}
