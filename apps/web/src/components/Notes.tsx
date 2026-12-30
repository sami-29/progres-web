import {
  type AcademicYear,
  type CcGrade,
  type Enrollment,
  type ExamGrade,
  type LevelId,
  type LocalizedText,
  type Period,
  type PeriodReport,
  type SessionIdentity,
  type StudentUuid,
} from '@progres/client'
import { formatDate, interpolate, pickLocalized, type Locale } from '@progres/i18n'
import { messages } from '../copy'
import { browserKeyValueStore } from '@progres/hooks/persistence'
import {
  createYearSelectionStore,
  isHistoricalYear,
  orderEnrollments,
  resolveYearSelection,
  type YearSelection,
  type YearSelectionStore,
} from '@progres/hooks/selection'
import { staleTimeFor } from '@progres/hooks/freshness'
import {
  resolveScreenState,
  type ScreenGate,
  type ScreenQueryResult,
  type ScreenState,
} from '@progres/hooks/state'
import { Fragment, type ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { Arrow } from '../arrow'
import { href } from '../routes'
import { bootScreen, type Boot } from '../session/boot'
import { useRefetchPolicy } from '../session/useRefetchPolicy'
import type { CguClient } from './CguGate'
import { frameFor, SCREEN_CLASS } from './ScreenFrame'
import { AverageBlock, Grade, Mark } from './Grade'
import { ModuleDot } from './ModuleDot'
import { moduleSubject } from './moduleColour'
import { joinModuleGrades } from '@progres/hooks/moduleGrades'
import { PickerFrame } from './PickerFrame'
import { DataRegion } from './DataRegion'
import { StateView } from './ScreenStates'
import { YearBar, type YearBarEnrollment } from './YearBar'

/**
 * The state contract's set for Notes (ADR 0006, inventory): the two gates are the year bar's
 * no-enrollment and historical-year gates. Saved copy exists on mobile only.
 */
export const NOTES_STATES = ['loading', 'empty', 'error', 'cached', 'ready', 'gated'] as const

/** The reads the screen needs; `ProgresClient` satisfies it. */
export interface NotesClient {
  /** Local only: the identity of a session already signed in, or `null`. */
  restore(): Promise<SessionIdentity | null>
  getEnrollments(uuid: StudentUuid): Promise<Enrollment[]>
  getCurrentYear(): Promise<AcademicYear | null>
  getPeriods(levelId: LevelId): Promise<Period[]>
  getExamGrades(diaId: number, periods: readonly Period[]): Promise<ExamGrade[]>
  getCcGrades(diaId: number): Promise<CcGrade[]>
  /** The transcript's period bilans, read only for the semester average on top. */
  listPeriodReports(uuid: StudentUuid, diaId: number): Promise<PeriodReport[]>
}

export interface NotesProps {
  locale: Locale
  /** Injected in tests; the page uses the real cookie-auth client. */
  client?: NotesClient
  /** Injected in tests; the page lets the screen create its own gate client. */
  readonly gateClient?: CguClient | null
  /** Injected in tests; the page uses `localStorage`. */
  store?: YearSelectionStore
  /** Injected in tests; `navigator.onLine` in the browser. */
  isOnline?: () => boolean
  /** Injected in tests; `Date.now` in the browser. */
  now?: () => number
  /** Injected in tests; the page lets the browser navigate. */
  onLeave?: (href: string) => void
  /** Where a student without a session goes; defaults to this locale's sign-in. */
  signIn?: string
}

/** One enrollment's year, and the grades of the enrollment the student is reading. */
interface NotesData {
  readonly enrollments: readonly Enrollment[]
  readonly currentYearCode: string | null
  readonly periods: readonly Period[]
  readonly exam: readonly ExamGrade[]
  readonly cc: readonly CcGrade[]
  /** The period bilans the semester average comes from; empty when MESRS gave none. */
  readonly reports: readonly PeriodReport[]
}

/** Grades are current-year data (ADR 0004): live for 15 minutes, then Cached with its date. */
const STALE_TIME = staleTimeFor('live')

/** The student's own filière label, as the year bar shows it. */
const fieldLabel = (entry: Enrollment, locale: Locale): string =>
  pickLocalized(entry.program.field, locale) ?? ''

interface PeriodOption {
  readonly key: string
  readonly label: LocalizedText
}

/**
 * The periods the selector offers. The level's list is authoritative; when MESRS publishes no
 * list, the labels the rows themselves carry are the only periods there are.
 */
const periodOptions = (
  periods: readonly Period[],
  exam: readonly ExamGrade[],
  cc: readonly CcGrade[],
  locale: Locale,
): PeriodOption[] => {
  if (periods.length > 0) {
    return periods.flatMap((period, index) => {
      // A period with no label would render as an empty period; it is not offered at all.
      if (pickLocalized(period.label, locale) === null) return []
      return [
        {
          key: period.id !== null ? String(period.id) : `at:${index}`,
          label: period.label,
        },
      ]
    })
  }
  const seen = new Set<string>()
  const derived: PeriodOption[] = []
  for (const label of [...exam.map((row) => row.period), ...cc.map((row) => row.period)]) {
    const text = pickLocalized(label, locale)
    if (label === null || text === null || seen.has(text)) continue
    seen.add(text)
    derived.push({ key: `label:${text}`, label })
  }
  return derived
}

/**
 * Notes: one year's results, one row per module with its exam and continuous-assessment marks
 * side by side. The period selector exists only when the year has more than one period, and the
 * whole row is the link to the module's grade detail — no hidden gesture, no double tap.
 */
export function Notes(props: NotesProps) {
  const frame = frameFor('notes', 'list', messages[props.locale].notes.title)
  return bootScreen<NotesClient>(props, { frame }, (boot) => (
    <NotesBody {...props} boot={boot} />
  ))
}

function NotesBody(props: NotesProps & { readonly boot: Boot<NotesClient> }) {
  const copy = messages[props.locale]
  const self = copy.notes
  const clock = props.now ?? Date.now

  const selectionStore = useRef<YearSelectionStore | null>(null)
  const store = (): YearSelectionStore => {
    if (props.store !== undefined) return props.store
    selectionStore.current ??= createYearSelectionStore({ store: browserKeyValueStore() })
    return selectionStore.current
  }

  const [uuid, setUuid] = useState<StudentUuid | null>(null)
  const [selected, setSelected] = useState<YearSelection | null>(null)
  const [query, setQuery] = useState<ScreenQueryResult<NotesData>>({ status: 'pending' })
  const online = props.boot.online
  const [periodKey, setPeriodKey] = useState<string | null>(null)
  /** The year list outlives a year switch, so the picker never disappears while a read runs. */
  const context = useRef<Pick<NotesData, 'enrollments' | 'currentYearCode'> | null>(null)
  /** The last period reports read, by enrollment, so a failed refetch keeps the average. */
  const heldReports = useRef<{
    readonly diaId: number
    readonly reports: readonly PeriodReport[]
  } | null>(null)
  /**
   * Reads are never cancelled, so each one takes a number and only the latest may write: an older
   * read that answers last must not put its year, or its average, back on screen.
   */
  const lastRead = useRef(0)
  const startRead = (): (() => boolean) => {
    const read = ++lastRead.current
    return () => read === lastRead.current
  }

  /** One enrollment's whole read: its level's periods, then both grade segments. */
  const readNotes = async (
    enrollments: readonly Enrollment[],
    currentYearCode: string | null,
    selection: YearSelection,
    isLatest: () => boolean,
  ): Promise<NotesData> => {
    const entry = enrollments.find((candidate) => candidate.id === selection.diaId)
    const levelId = entry?.offer.levelId ?? null
    const periods = levelId === null ? [] : await props.boot.client.getPeriods(levelId)
    const [exam, cc, reports] = await Promise.all([
      props.boot.client.getExamGrades(selection.diaId, periods),
      props.boot.client.getCcGrades(selection.diaId),
      // The average is a nicety: a failed first read leaves the grades on their own, and a failed
      // refetch keeps the average this year already showed.
      props.boot.client.listPeriodReports(selection.uuid, selection.diaId).catch(() =>
        heldReports.current?.diaId === selection.diaId ? heldReports.current.reports : [],
      ),
    ])
    if (isLatest()) heldReports.current = { diaId: selection.diaId, reports }
    return { enrollments, currentYearCode, periods, exam, cc, reports }
  }

  const keep = (
    previous: ScreenQueryResult<NotesData>,
  ): Partial<ScreenQueryResult<NotesData>> => ({
    ...(previous.data === undefined ? {} : { data: previous.data }),
    ...(previous.dataUpdatedAt === undefined ? {} : { dataUpdatedAt: previous.dataUpdatedAt }),
  })

  const load = async (): Promise<void> => {
    const isLatest = startRead()
    // A retry or a refocus keeps the grades already on screen; only a first read is Loading.
    setQuery((previous) => ({ status: 'pending', ...keep(previous) }))
    try {
      const identity = props.boot.identity
      const [enrollments, year] = await Promise.all([
        props.boot.client.getEnrollments(identity.uuid),
        props.boot.client.getCurrentYear(),
      ])
      const currentYearCode = year?.code ?? null
      const ordered = orderEnrollments(enrollments, currentYearCode)
      const stored = await store().read(identity.uuid)
      if (!isLatest()) return
      const selection = resolveYearSelection({
        uuid: identity.uuid,
        enrollments: ordered,
        currentYearCode,
        stored,
      })
      setUuid(identity.uuid)
      setSelected(selection)
      if (selection === null) {
        // The year bar answers with its no-enrollment gate; there is nothing else to read.
        setQuery({
          status: 'success',
          data: { enrollments: [], currentYearCode, periods: [], exam: [], cc: [], reports: [] },
          dataUpdatedAt: clock(),
        })
        return
      }
      const data = await readNotes(ordered, currentYearCode, selection, isLatest)
      if (isLatest()) setQuery({ status: 'success', data, dataUpdatedAt: clock() })
    } catch (error) {
      if (isLatest()) setQuery((previous) => ({ status: 'error', error, ...keep(previous) }))
    }
  }

  const latestLoad = useRef(load)
  latestLoad.current = load

  useEffect(() => {
    void latestLoad.current()
  }, [])

  useRefetchPolicy(online, () => void latestLoad.current())

  /** A year switch is a new read: the previous year's grades must never stay under the new year. */
  const choose = (selection: YearSelection): void => {
    const current = context.current
    setSelected(selection)
    setPeriodKey(null)
    void store().write(selection)
    if (current === undefined || current === null) return
    const isLatest = startRead()
    setQuery({ status: 'pending' })
    void readNotes(current.enrollments, current.currentYearCode, selection, isLatest)
      .then((data) => {
        if (isLatest()) setQuery({ status: 'success', data, dataUpdatedAt: clock() })
      })
      .catch((error: unknown) => {
        if (isLatest()) setQuery({ status: 'error', error })
      })
  }

  const raw = query.data ?? null
  if (raw !== null) {
    context.current = { enrollments: raw.enrollments, currentYearCode: raw.currentYearCode }
  }
  const gate: ScreenGate | null =
    raw === null
      ? null
      : raw.enrollments.length === 0
        ? { reason: 'no-enrollment' }
        : selected !== null && isHistoricalYear(selected.yearCode, raw.currentYearCode)
          ? { reason: 'historical-year' }
          : null

  const resolved: ScreenState<NotesData> = resolveScreenState({
    query,
    session: 'live',
    online,
    now: clock(),
    staleTime: STALE_TIME,
    platform: 'web',
    gate,
  })

  const data =
    resolved.kind === 'ready' || resolved.kind === 'cached' || resolved.kind === 'gated'
      ? resolved.data
      : null

  const hasGrades = data !== null && (data.exam.length > 0 || data.cc.length > 0)
  const state: string =
    (resolved.kind === 'ready' || resolved.kind === 'cached') &&
    data !== null &&
    data.enrollments.length > 0 &&
    !hasGrades
      ? 'empty'
      : resolved.kind

  const cause =
    resolved.kind !== 'error' ? null : online ? self.errorDetail : self.offlineDetail

  const banner =
    resolved.kind !== 'cached'
      ? null
      : interpolate(resolved.reason === 'offline' ? copy.banner.offline : self.cachedStale, {
          date: formatDate(props.locale, resolved.fetchedAt),
        })

  const options: PeriodOption[] =
    data === null
      ? []
      : periodOptions(data.periods, data.exam, data.cc, props.locale)
  const active = options.find((option) => option.key === periodKey) ?? options[0] ?? null
  // No selector, no filtering: a single period is a fixed label and every row stays readable.
  const filterBy = options.length > 1 ? active : null

  const visible = <T extends { readonly period: LocalizedText | null }>(
    rows: readonly T[],
  ): readonly T[] => {
    if (filterBy === null) return rows
    const wanted = pickLocalized(filterBy.label, props.locale)
    return rows.filter((row) => {
      const text = pickLocalized(row.period, props.locale)
      // A row with no period on the wire cannot be attributed, so hiding it would lose a grade.
      return text === null || text === wanted
    })
  }

  const shown = visible(data === null ? [] : joinModuleGrades(data.exam, data.cc))
  /** The period bilan behind the figures on screen; a lone period needs no match by name. */
  const activeReport = (() => {
    if (data === null || active === null) return undefined
    const wanted = pickLocalized(active.label, props.locale)
    return (
      data.reports.find((entry) => pickLocalized(entry.period, props.locale) === wanted) ??
      (options.length === 1 && data.reports.length === 1 ? data.reports[0] : undefined)
    )
  })()
  /** The official average of the period on screen. */
  const periodAverageValue = activeReport?.average
  const periodAverage =
    periodAverageValue === undefined || periodAverageValue === null || !Number.isFinite(periodAverageValue)
      ? null
      : periodAverageValue
  /**
   * Each module's own average, out of the same bilan. MESRS publishes it per module, so the screen
   * never derives one from a weighting it was not given: a module whose average is missing keeps
   * its two marks and no verdict.
   */
  const moduleAverages = new Map<string, number>()
  for (const unit of activeReport?.units ?? []) {
    for (const entry of unit.modules) {
      const key = moduleSubject(entry.module, props.locale)
      if (key !== null && entry.average !== null && Number.isFinite(entry.average)) {
        moduleAverages.set(key, entry.average)
      }
    }
  }
  const fieldOptions: YearBarEnrollment[] =
    context.current === null
      ? []
      : context.current.enrollments.map((entry) => ({
          diaId: entry.id,
          yearCode: entry.yearCode,
          label: fieldLabel(entry, props.locale),
        }))

  /** One of a row's two columns. The spaces keep the link's name from running words together. */
  const marks = (label: string, grades: readonly (ExamGrade | CcGrade)[]): ComponentChildren => (
    <span data-mark>
      <span class="sr-only">{label}</span>{' '}
      {grades.length === 0 ? (
        <span data-quiet>{self.notGraded}</span>
      ) : (
        grades.map((grade, position) => (
          <Fragment key={position}>
            {position > 0 && ' '}
            <Mark locale={props.locale} grade={grade} template={self.score} worded />
          </Fragment>
        ))
      )}
    </span>
  )

  return (
    <main
      class={SCREEN_CLASS.notes}
      data-state={state}
      data-states={NOTES_STATES.join(' ')}
      aria-busy={resolved.kind === 'loading'}
    >
      <h1>{self.title}</h1>

      {context.current !== null && uuid !== null && state !== 'error' ? (
        <YearBar
          locale={props.locale}
          uuid={uuid}
          enrollments={fieldOptions}
          currentYearCode={context.current.currentYearCode}
          selected={selected}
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
            <span class="screen-skeleton-bar" aria-hidden="true" />
            <div class="guide-skeleton-field" aria-hidden="true" />
            <StateView kind="loading" rows={4} />
          </>
        }
      >
        {cause !== null && (
          <StateView
            kind="error"
            message={cause}
            retryLabel={copy.state.retry}
            onRetry={() => void load()}
          />
        )}

        {state === 'empty' && <StateView kind="empty" message={self.empty} />}

        {hasGrades && (
          <>
            {options.length === 1 && active !== null && (
              <p data-fixed-period="true">
                <span>{self.period}</span>{' '}
                <bdi>{pickLocalized(active.label, props.locale) ?? ''}</bdi>
              </p>
            )}
            {options.length > 1 && (
              <p>
                <label for="notes-period">{self.period}</label>{' '}
                <PickerFrame>
                  <select
                    id="notes-period"
                    aria-label={self.period}
                    value={active?.key ?? ''}
                    onChange={(event) => setPeriodKey((event.currentTarget as HTMLSelectElement).value)}
                  >
                    {options.map((option) => (
                      <option key={option.key} value={option.key}>
                        {pickLocalized(option.label, props.locale) ?? ''}
                      </option>
                    ))}
                  </select>
                </PickerFrame>
              </p>
            )}

            {periodAverage === null || shown.length === 0 ? null : (
              <AverageBlock
                locale={props.locale}
                average={periodAverage}
                class="notes-average guide-field-content"
                title={<p class="average-title">{self.average}</p>}
              />
            )}

            {shown.length === 0 ? (
              <StateView kind="empty" message={self.emptySegment} />
            ) : (
              <ul class="guide-sheet guide-ruled">
                {/* The two columns are named once, here, for the sighted; each mark still names itself. */}
                <li class="notes-columns" aria-hidden="true">
                  <span data-marks>
                    <span>{copy.gradeDetail.exam}</span>
                    <span>{self.controleContinu}</span>
                  </span>
                </li>
                {shown.map((row) => {
                  const subject = moduleSubject(row.module, props.locale)
                  const average = subject === null ? null : (moduleAverages.get(subject) ?? null)
                  return (
                    <li key={row.key} data-module={row.key}>
                      <a href={href(props.locale, 'gradeDetail', { module: row.key })}>
                        <span data-name>
                          <ModuleDot module={row.module} />
                          {subject ?? self.unnamedModule}
                        </span>{' '}
                        {average === null ? null : (
                          <span data-average>
                            <Grade locale={props.locale} score={average} worded />
                          </span>
                        )}
                        <span data-marks>
                          {marks(copy.gradeDetail.exam, row.exam)}{' '}
                          {marks(self.controleContinu, row.cc)}
                        </span>
                        <Arrow />
                      </a>
                    </li>
                  )
                })}
              </ul>
            )}
          </>
        )}
      </DataRegion>
    </main>
  )
}
