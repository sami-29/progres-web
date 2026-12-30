import type { TimetableSession, SessionIdentity } from '@progres/client'
import { formatDate, formatWeekday, interpolate, type Locale } from '@progres/i18n'
import { messages } from '../copy'
import { resolveFreshnessTier, staleTimeFor } from '@progres/hooks/freshness'
import type { YearSelectionStore } from '@progres/hooks/selection'
import { resolveScreenState, type ScreenState } from '@progres/hooks/state'
import { useEffect, useState } from 'preact/hooks'
import { href } from '../routes'
import { bootScreen, type Boot } from '../session/boot'
import type { WebQueryCache } from '../session/queryCache'
import type { CguClient } from './CguGate'
import { frameFor, SCREEN_CLASS } from './ScreenFrame'
import { DataRegion } from './DataRegion'
import { StateView } from './ScreenStates'
import { YearBar, type YearBarEnrollment } from './YearBar'
import { moduleSubject } from './moduleColour'
import { fieldLabel, type YearContextClient } from './yearContext'
import { readTimetable, type TimetableReader } from './scheduleQueries'
import { useSchedule } from './useSchedule'
import { TimetableDays, WEEK } from './TimetableDays'
import { byStartTime, campusClock, sessionStatuses, weekLead } from '@progres/hooks/schedule'
import { SessionLine } from './timetableRows'

/** The state contract's set for Emploi du temps (ADR 0006); Saved copy is mobile only. */
export const TIMETABLE_STATES = [
  'loading',
  'empty',
  'error',
  'cached',
  'gated',
  'ready',
] as const

export interface TimetableClient extends YearContextClient, TimetableReader {
  restore(): Promise<SessionIdentity | null>
}

export interface TimetableProps {
  locale: Locale
  /** Injected in tests; the page uses the real cookie-auth client. */
  client?: TimetableClient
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

/** How long an open screen may lag the minute a class starts or ends. */
const TICK_MS = 30_000

const inWeekOrder = (sessions: readonly TimetableSession[]): TimetableSession[] =>
  [...sessions].sort(
    (a, b) => (a.day ?? WEEK.length) - (b.day ?? WEEK.length) || byStartTime(a, b),
  )

/**
 * Emploi du temps: the week by day, opening on today, or as one list, both read from the
 * selected enrollment. A past year reads like any other; it just never refetches.
 */
export function Timetable(props: TimetableProps) {
  const frame = frameFor('timetable', 'list', messages[props.locale].timetable.title)
  return bootScreen<TimetableClient>(props, { frame }, (boot) => (
    <TimetableBody {...props} boot={boot} />
  ))
}

function TimetableBody(props: TimetableProps & { readonly boot: Boot<TimetableClient> }) {
  const copy = messages[props.locale]
  const self = copy.timetable
  const clock = props.now ?? Date.now

  const online = props.boot.online
  const { scope, query, choose, retry } = useSchedule<TimetableClient, readonly TimetableSession[]>(
    props,
    readTimetable,
  )
  const [view, setView] = useState<'day' | 'list'>('day')
  const [picked, setPicked] = useState<number | null>(null)
  const [, setTick] = useState(0)
  useEffect(() => {
    const timer = window.setInterval(() => setTick((tick) => tick + 1), TICK_MS)
    return () => window.clearInterval(timer)
  }, [])
  const at = clock()

  const resolved: ScreenState<readonly TimetableSession[]> = resolveScreenState({
    query,
    // Only a live session renders this screen: a session end sends the student to sign in.
    session: 'live',
    online,
    now: at,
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
  const sessions = data ?? []
  const withContent = sessions.length > 0
  const running =
    scope !== null &&
    (scope.currentYearCode === null || scope.selected?.yearCode === scope.currentYearCode)
  const today = campusClock(at).day
  const statuses = sessionStatuses(running ? sessions : [], at)
  const field = weekLead(sessions, statuses, at)
  const lead = field?.session
  const leadStatus = field?.status ?? 'next'
  const subject = lead === undefined ? null : moduleSubject(lead.module, props.locale)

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

  const exportIcs = async (): Promise<void> => {
    const { buildTimetableIcs, downloadTimetableIcs } = await import('./timetableIcs')
    const ics = buildTimetableIcs(sessions, {
      locale: props.locale,
      now: at,
      yearCode: scope?.currentYearCode ?? null,
    })
    downloadTimetableIcs(ics)
  }

  return (
    <main
      class={SCREEN_CLASS.timetable}
      data-state={resolved.kind}
      data-states={TIMETABLE_STATES.join(' ')}
      aria-busy={resolved.kind === 'loading'}
    >
      <h1>{self.title}</h1>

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

      {banner !== null && (
        <p class="guide-cached" role="status">
          {banner}
        </p>
      )}

      <DataRegion
        locale={props.locale}
        busy={resolved.kind === 'loading'}
        placeholder={
          <>
            <div class="guide-skeleton-field" aria-hidden="true" />
            <StateView kind="loading" rows={WEEK.length} />
          </>
        }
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

        {withContent && (
          <>
            {running && (
              <div class="timetable-lead guide-field-content">
                <p class="guide-display">
                  {lead === undefined ? self.weekFinished : (subject ?? self[leadStatus])}
                </p>
                {lead !== undefined && (
                  <p class="timetable-lead-meta">
                    {subject !== null && (
                      <span class="guide-capsule" data-tone="neutral">
                        {self[leadStatus]}
                      </span>
                    )}
                    {lead.day !== null && lead.day !== today && (
                      <span class="timetable-lead-day">
                        {formatWeekday(props.locale, lead.day)}
                      </span>
                    )}
                    <bdi dir="ltr">
                      {lead.startsAt}
                      {lead.endsAt === null ? '' : `–${lead.endsAt}`}
                    </bdi>
                    {lead.room !== null && (
                      <bdi class="guide-capsule" data-tone="room">
                        {lead.room}
                      </bdi>
                    )}
                  </p>
                )}
              </div>
            )}
            <div class="toolbar">
              <div role="group" aria-label={self.title}>
                <button
                  type="button"
                  aria-pressed={view === 'day'}
                  onClick={() => setView('day')}
                >
                  {self.viewDay}
                </button>
                <button
                  type="button"
                  aria-pressed={view === 'list'}
                  onClick={() => setView('list')}
                >
                  {self.viewList}
                </button>
              </div>
              <button
                type="button"
                data-action="export-ics"
                data-secondary=""
                onClick={() => void exportIcs()}
              >
                {self.exportIcs}
              </button>
            </div>

            {view === 'day' ? (
              <TimetableDays
                locale={props.locale}
                sessions={sessions}
                today={today}
                statuses={statuses}
                picked={picked}
                onPick={setPicked}
              />
            ) : (
              <ol class="guide-sheet guide-ruled guide-session-list" data-view="list">
                {inWeekOrder(sessions).map((session, index) => (
                  <SessionLine
                    key={`list-${session.id ?? index}`}
                    locale={props.locale}
                    session={session}
                    noDay={self.dayUnknown}
                    status={statuses.get(session)}
                    roomLabel={copy.accueil.schedule.room}
                  />
                ))}
              </ol>
            )}
          </>
        )}
      </DataRegion>
    </main>
  )
}
