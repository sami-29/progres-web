import type { ExamScheduleEntry, SessionIdentity } from '@progres/client'
import { formatDate, formatDayHeading, formatLongDate, interpolate, pickLocalized, type Locale } from '@progres/i18n'
import { useEffect, useMemo, useState } from 'preact/hooks'
import { messages } from '../copy'
import { resolveFreshnessTier, staleTimeFor } from '@progres/hooks/freshness'
import type { YearSelectionStore } from '@progres/hooks/selection'
import { resolveScreenState, type ScreenState } from '@progres/hooks/state'
import { href } from '../routes'
import { bootScreen, type Boot } from '../session/boot'
import type { WebQueryCache } from '../session/queryCache'
import type { CguClient } from './CguGate'
import { DataRegion } from './DataRegion'
import { examStartsOf, untimedExamFrom } from '@progres/hooks/schedule'
import { LiveExamCountdown } from './ExamCountdown'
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
    <li class="exam-row guide-exam" data-exam-start={entry.startsAt ?? ''}>
      {module !== null && (
        <span class="exam-module">
          <ModuleDot module={entry.module} />
          {module}
        </span>
      )}
      {entry.startsAt !== null && <bdi class="exam-start" dir="ltr">{entry.startsAt}</bdi>}
      {entry.durationMinutes !== null && (
        <span class="exam-duration">
          {interpolate(props.duration, { minutes: String(entry.durationMinutes) })}
        </span>
      )}
      {entry.room !== null && (
        <bdi class="exam-room guide-capsule" data-tone="room">{entry.room}</bdi>
      )}
    </li>
  )
}

/**
 * Planning examens: every sitting grouped by date, then by period, read from the offer and level
 * the selected enrollment belongs to. A past year reads like any other.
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
  const now = (props.now ?? Date.now)()
  const [, setTick] = useState(0)

  const online = props.boot.online
  const { scope, query, choose, retry } = useSchedule<ExamScheduleClient, readonly ExamScheduleEntry[]>(
    props,
    readExamSchedule,
  )

  const resolved: ScreenState<readonly ExamScheduleEntry[]> = resolveScreenState({
    query,
    session: 'live',
    online,
    now,
    staleTime: staleTimeFor(
      resolveFreshnessTier('slow', scope?.selected?.yearCode ?? null, scope?.currentYearCode ?? null),
    ),
    platform: 'web',
    gate:
      scope !== null && scope.enrollments.length === 0 ? { reason: 'no-enrollment' } : null,
  })

  const data =
    resolved.kind === 'ready' || resolved.kind === 'cached' || resolved.kind === 'gated'
      ? resolved.data
      : null
  const exams = data ?? []
  const starts = useMemo(() => examStartsOf(data ?? []), [data])
  const next = starts.find(({ at }) => at > now)
  const lead = next ?? untimedExamFrom(exams, now)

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
        }, now)

  return (
    <main
      class={SCREEN_CLASS.examSchedule}
      data-state={resolved.kind}
      data-states={EXAM_SCHEDULE_STATES.join(' ')}
      aria-busy={resolved.kind === 'loading'}
    >
      <h1 class="sr-only">{self.title}</h1>

      {scope !== null ? (
        <YearBar
          locale={props.locale}
          uuid={scope.uuid}
          enrollments={options}
          currentYearCode={scope.currentYearCode}
          selected={scope.selected}
          onSelect={choose}
          enrollmentsHref={href(props.locale, 'enrollments')}
        />
      ) : resolved.kind === 'loading' ? (
        <span class="screen-skeleton-bar" aria-hidden="true" />
      ) : null}

      {banner !== null && <p class="guide-cached" role="status">{banner}</p>}

      <DataRegion
        locale={props.locale}
        busy={resolved.kind === 'loading'}
        placeholder={
          <>
            <div class="guide-skeleton-field" aria-hidden="true" />
            <StateView kind="loading" rows={4} />
          </>
        }
      >
        {lead === undefined && (data !== null || resolved.kind === 'empty') && (
          <div class="exam-lead guide-field-content">
            <p class="guide-display">{self.noUpcoming}</p>
          </div>
        )}

        {cause !== null && (
          <StateView
            kind="error"
            message={cause}
            retryLabel={copy.state.retry}
            onRetry={retry}
          />
        )}

        {resolved.kind === 'empty' && <StateView kind="empty" message={self.empty} />}

        {lead !== undefined && (
          <div class="exam-lead guide-field-content">
            <p class="guide-display">
              {moduleSubject(lead.entry.module, props.locale) ?? copy.accueil.schedule.nextExam}
            </p>
            <p class="exam-lead-meta">
              <time dateTime={next === undefined ? lead.entry.date ?? '' : new Date(lead.at).toISOString()}>
                {formatLongDate(props.locale, lead.at, 'Africa/Algiers')}
                {next !== undefined && <> <bdi dir="ltr">{next.entry.startsAt}</bdi></>}
              </time>
              {lead.entry.room !== null && (
                <bdi class="guide-capsule" data-tone="room">{lead.entry.room}</bdi>
              )}
            </p>
            {next !== undefined && (
              <LiveExamCountdown
                locale={props.locale}
                at={next.at}
                clock={props.now ?? Date.now}
                // The exam began: redraw once so the field moves on to the next sitting.
                onStarted={() => setTick((tick) => tick + 1)}
              />
            )}
          </div>
        )}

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
