import {
  APPEAL_MOTIVES,
  type AcademicYear,
  type AppealMotive,
  type CcGrade,
  type Enrollment,
  type ExamGrade,
  type LocalizedText,
  type ModuleId,
  type Period,
  type SessionIdentity,
  type StudentUuid,
} from '@progres/client'
import { appealWindowText, formatDate, formatScore, interpolate, pickLocalized, type Locale } from '@progres/i18n'
import { messages } from '../copy'
import { isDemoMode } from '../session/demoFlag'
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
  canWriteInState,
  resolveScreenState,
  type ScreenGate,
  type ScreenQueryResult,
  type ScreenState,
} from '@progres/hooks/state'
import { Fragment, type ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { MODULE_QUERY_KEY, href } from '../routes'
import { bootScreen, type Boot } from '../session/boot'
import { useRefetchPolicy } from '../session/useRefetchPolicy'
import type { CguClient } from './CguGate'
import { frameFor, SCREEN_CLASS } from './ScreenFrame'
import { Mark } from './Grade'
import { keepData } from './queryState'
import { moduleSubject } from './moduleColour'
import { ModuleDot } from './ModuleDot'
import { findModuleGrades, joinModuleGrades } from '@progres/hooks/moduleGrades'
import { DataRegion } from './DataRegion'
import { StateView } from './ScreenStates'
import { YearBar, type YearBarEnrollment } from './YearBar'

/**
 * The state contract's set for Grade detail (ADR 0006, inventory): the gates are the appeal
 * gates, the year bar's historical read-only gate and the no-enrollment gate. Saved copy exists
 * on mobile only.
 */
export const GRADE_DETAIL_STATES = [
  'loading',
  'empty',
  'error',
  'cached',
  'ready',
  'gated',
] as const

/**
 * The two appeal motives are the client's fixed French labels whatever the student's language
 * (ADR 0005): the wire value never changes, and the visible wording is the catalogue's.
 */
export const APPEAL_WIRE_MOTIVES = APPEAL_MOTIVES

/** The reads Grade detail needs; `ProgresClient` satisfies it. */
export interface GradeDetailClient {
  /** Local only: the identity of a session already signed in, or `null`. */
  restore(): Promise<SessionIdentity | null>
  getEnrollments(uuid: StudentUuid): Promise<Enrollment[]>
  getCurrentYear(): Promise<AcademicYear | null>
  getPeriods(levelId: number): Promise<Period[]>
  getExamGrades(diaId: number, periods: readonly Period[]): Promise<ExamGrade[]>
  getCcGrades(diaId: number): Promise<CcGrade[]>
  /** Files an appeal against the exam grade of one module; one bodyless POST, never retried. */
  appealExamGrade(diaId: number, moduleId: ModuleId, motive: AppealMotive): Promise<void>
  /** Files an appeal against the continuous-assessment grade of one module. */
  appealAssessmentGrade(
    diaId: number,
    moduleId: ModuleId,
    motive: AppealMotive,
  ): Promise<void>
}

export interface GradeDetailProps {
  locale: Locale
  /**
   * The module of `/{locale}/notes-detail?module={moduleId}`. The static page cannot receive it
   * as a prop, so it leaves it out and the component reads the query instead.
   */
  moduleId?: string
  /** Injected in tests; the page uses the real cookie-auth client. */
  client?: GradeDetailClient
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
  /** Where the back link goes; defaults to this locale's notes list. */
  backHref?: string
}

/** One enrollment's year, and the grades of the enrollment the student is reading. */
interface GradeDetailData {
  readonly enrollments: readonly Enrollment[]
  readonly currentYearCode: string | null
  readonly periods: readonly Period[]
  readonly exam: readonly ExamGrade[]
  readonly cc: readonly CcGrade[]
}

/** The marks of the one Notes row a link names: its exam marks, its CC marks, or one of them. */
interface ModuleRows {
  readonly module: LocalizedText
  readonly exam: readonly ExamGrade[]
  readonly cc: readonly CcGrade[]
  readonly period: LocalizedText | null
}

/** The deposit window as MESRS sent it; shown when present, never used as the gate. */
interface AppealWindow {
  readonly opens: string | null
  readonly closes: string | null
}

/** One of the four states of the shared appeal card (inventory "Gates"). */
type AppealView =
  | { readonly kind: 'allowed'; readonly window: AppealWindow | null }
  | { readonly kind: 'filed'; readonly window: AppealWindow | null }
  | { readonly kind: 'not-allowed'; readonly window: AppealWindow | null }
  | { readonly kind: 'closed'; readonly window: AppealWindow | null }

/** The write's one-shot machine: only a 2xx is Sent; a failure is Unconfirmed (ADR 0005). */
type WriteStage = 'idle' | 'submitting' | 'sent' | 'unconfirmed'

/** Which grade row an appeal is filed against; the wire operation differs, the motive does not. */
type AppealTarget = 'exam' | 'cc'

/** Grades are current-year data (ADR 0004): live for 15 minutes, then Cached with its date. */
const STALE_TIME = staleTimeFor('live')

/** The static build has no `window`; hydration and the browser do. */
const currentSearch = (): string => (typeof window === 'undefined' ? '' : window.location.search)

/** The module a deep link names: the `module` query value, or `''` when it is absent. */
export const moduleIdFromSearch = (search: string): string =>
  new URLSearchParams(search).get(MODULE_QUERY_KEY) ?? ''

/** The student's own filière label, as the year bar shows it. */
const fieldLabel = (entry: Enrollment, locale: Locale): string =>
  pickLocalized(entry.program.field, locale) ?? ''

/**
 * The module a deep link names, by the key its Notes row links to: exactly the marks that row
 * shows, so a module sat in two periods opens each period's own marks and appeal flags.
 */
const findModule = (data: GradeDetailData, moduleKey: string): ModuleRows | null =>
  findModuleGrades(joinModuleGrades(data.exam, data.cc), moduleKey)

/** The exam mark whose deposit dates MESRS sent, if any did. */
const datedExam = (rows: ModuleRows): ExamGrade | null =>
  rows.exam.find((exam) => exam.appeal.opens !== null || exam.appeal.closes !== null) ?? null

const depositWindow = (exam: ExamGrade | null): AppealWindow | null => {
  if (exam === null) return null
  const { opens, closes } = exam.appeal
  return opens === null && closes === null ? null : { opens, closes }
}

const isPast = (date: string, now: number): boolean => {
  const at = Date.parse(date)
  return Number.isFinite(at) && at < now
}

/**
 * The appeal card's state, from the grade rows' own flags. `recoursDemande` wins, then
 * `autorisationDemandeRecours`; the deposit dates only close the window when both are present
 * and the deadline has passed, and they are never the primary gate (ADR 0005).
 */
const appealOf = (rows: ModuleRows, now: number): AppealView => {
  const dated = datedExam(rows)
  const window = depositWindow(dated)
  const present = [...rows.exam, ...rows.cc]
  if (present.some((row) => row.appeal.requested)) return { kind: 'filed', window }
  if (present.some((row) => !row.appeal.allowed)) return { kind: 'not-allowed', window }
  const closes = dated?.appeal.closes ?? null
  if (closes !== null && isPast(closes, now)) return { kind: 'closed', window }
  return { kind: 'allowed', window }
}

/**
 * Grade detail: one module's name and its exam and continuous-assessment marks on the field, with
 * their period and coefficient, then the shared appeal card on a sheet. The screen reads the notes
 * queries itself, so a cold deep link refetches the module instead of depending on the list it came
 * from.
 */
export function GradeDetail(props: GradeDetailProps) {
  const frame = frameFor('gradeDetail', 'detail', messages[props.locale].gradeDetail.title)
  return bootScreen<GradeDetailClient>(props, { frame }, (boot) => (
    <GradeDetailBody {...props} boot={boot} />
  ))
}

function GradeDetailBody(props: GradeDetailProps & { readonly boot: Boot<GradeDetailClient> }) {
  const copy = messages[props.locale]
  const self = copy.gradeDetail
  const clock = props.now ?? Date.now
  const moduleId = props.moduleId ?? moduleIdFromSearch(currentSearch())
  const backHref = props.backHref ?? href(props.locale, 'notes')

  const selectionStore = useRef<YearSelectionStore | null>(null)
  const store = (): YearSelectionStore => {
    if (props.store !== undefined) return props.store
    selectionStore.current ??= createYearSelectionStore({ store: browserKeyValueStore() })
    return selectionStore.current
  }

  const [uuid, setUuid] = useState<StudentUuid | null>(null)
  const [selected, setSelected] = useState<YearSelection | null>(null)
  const [query, setQuery] = useState<ScreenQueryResult<GradeDetailData>>({ status: 'pending' })
  const online = props.boot.online
  /** The year list outlives a year switch, so the picker never disappears while a read runs. */
  const context = useRef<Pick<GradeDetailData, 'enrollments' | 'currentYearCode'> | null>(null)
  const [motive, setMotive] = useState<AppealMotive | null>(null)
  const [target, setTarget] = useState<AppealTarget>('exam')
  const [confirming, setConfirming] = useState(false)
  const [stage, setStage] = useState<WriteStage>('idle')
  /** The local "appeal sent" marker, kept per enrollment and module until the flag arrives. */
  const [sentKeys, setSentKeys] = useState<readonly string[]>([])
  /** Guards the write against a second submit in the same tick; the state alone is too late. */
  const sending = useRef(false)

  /** One enrollment's whole read: its level's periods, then both grade segments. */
  const readGrades = async (
    enrollments: readonly Enrollment[],
    currentYearCode: string | null,
    selection: YearSelection,
  ): Promise<GradeDetailData> => {
    const entry = enrollments.find((candidate) => candidate.id === selection.diaId)
    const levelId = entry?.offer.levelId ?? null
    const periods = levelId === null ? [] : await props.boot.client.getPeriods(levelId)
    const [exam, cc] = await Promise.all([
      props.boot.client.getExamGrades(selection.diaId, periods),
      props.boot.client.getCcGrades(selection.diaId),
    ])
    return { enrollments, currentYearCode, periods, exam, cc }
  }

  const load = async (): Promise<void> => {
    // A retry or a refocus keeps the fiche already on screen; only a first read is Loading.
    setQuery((previous) => ({ status: 'pending', ...keepData(previous) }))
    try {
      const identity = props.boot.identity
      const [enrollments, year] = await Promise.all([
        props.boot.client.getEnrollments(identity.uuid),
        props.boot.client.getCurrentYear(),
      ])
      const currentYearCode = year?.code ?? null
      const ordered = orderEnrollments(enrollments, currentYearCode)
      const stored = await store().read(identity.uuid)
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
          data: { enrollments: [], currentYearCode, periods: [], exam: [], cc: [] },
          dataUpdatedAt: clock(),
        })
        return
      }
      const data = await readGrades(ordered, currentYearCode, selection)
      setQuery({ status: 'success', data, dataUpdatedAt: clock() })
    } catch (error) {
      setQuery((previous) => ({ status: 'error', error, ...keepData(previous) }))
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
    setMotive(null)
    setTarget('exam')
    setConfirming(false)
    setStage('idle')
    void store().write(selection)
    if (current === undefined || current === null) return
    setQuery({ status: 'pending' })
    void readGrades(current.enrollments, current.currentYearCode, selection)
      .then((data) => setQuery({ status: 'success', data, dataUpdatedAt: clock() }))
      .catch((error) => setQuery({ status: 'error', error }))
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

  const resolved: ScreenState<GradeDetailData> = resolveScreenState({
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

  const rows = data === null ? null : findModule(data, moduleId)
  const state: string =
    (resolved.kind === 'ready' || resolved.kind === 'cached') && rows === null
      ? 'empty'
      : resolved.kind

  const cause = resolved.kind !== 'error' ? null : online ? self.errorDetail : self.offlineDetail

  const banner =
    resolved.kind !== 'cached'
      ? null
      : interpolate(resolved.reason === 'offline' ? copy.banner.offline : self.cachedStale, {
          date: formatDate(props.locale, resolved.fetchedAt),
        })

  const fieldOptions: YearBarEnrollment[] =
    context.current === null
      ? []
      : context.current.enrollments.map((entry) => ({
          diaId: entry.id,
          yearCode: entry.yearCode,
          label: fieldLabel(entry, props.locale),
        }))

  const moduleName =
    rows === null ? '' : (moduleSubject(rows.module, props.locale) ?? self.unnamedModule)
  const period = rows === null ? null : pickLocalized(rows.period, props.locale)
  const firstExam = rows?.exam[0] ?? null
  const moduleCode = firstExam === null ? null : String(firstExam.moduleId)

  /** One column's marks, side by side as the Notes row shows them; "Non noté" when it has none. */
  const scoreText = (grades: readonly (ExamGrade | CcGrade)[]): ComponentChildren =>
    grades.length === 0 ? (
      <span data-quiet>{self.notGraded}</span>
    ) : (
      grades.map((grade, position) => (
        <Fragment key={position}>
          {position > 0 && ' '}
          <Mark locale={props.locale} grade={grade} worded />
        </Fragment>
      ))
    )

  const coefficient =
    firstExam === null || firstExam.coefficient === null
      ? self.notProvided
      : formatScore(props.locale, firstExam.coefficient)

  const appeal = rows === null ? null : appealOf(rows, clock())

  const write = copy.appealWrite
  const markerKey = selected === null ? null : `${selected.diaId}:${moduleId}`
  const locallySent = markerKey !== null && sentKeys.includes(markerKey)
  const bothRows = rows !== null && rows.exam.length > 0 && rows.cc.length > 0
  /** A CC-only module has no exam row to take its module id from, so its write is blocked. */
  const effectiveTarget: AppealTarget =
    rows !== null && rows.exam.length === 0
      ? 'cc'
      : rows !== null && rows.cc.length === 0
        ? 'exam'
        : target
  const moduleIdForWrite: ModuleId | null = firstExam?.moduleId ?? null
  const demo = isDemoMode()
  const canWrite = canWriteInState(resolved)
  const blockedReason = demo
    ? write.demo
    : !canWrite
      ? online
        ? write.notLive
        : write.offline
      : moduleIdForWrite === null
        ? write.noModule
        : null
  const canFile = motive !== null && blockedReason === null
  const gradeLabel = effectiveTarget === 'cc' ? self.controleContinu : self.exam
  const hint = blockedReason ?? (motive === null ? self.chooseReason : null)

  type CardKind = AppealView['kind'] | 'sent' | 'unconfirmed'
  const cardKind: CardKind =
    appeal === null
      ? 'allowed'
      : appeal.kind !== 'allowed'
        ? appeal.kind
        : locallySent
          ? 'sent'
          : stage === 'unconfirmed'
            ? 'unconfirmed'
            : 'allowed'

  /**
   * One write, only on a live, fresh screen. A duplicate press is refused, and anything but a
   * 2xx leaves Unconfirmed: the appeal may have arrived, so only the student decides to retry.
   */
  const sendAppeal = async (): Promise<void> => {
    if (
      sending.current ||
      stage === 'submitting' ||
      selected === null ||
      motive === null ||
      moduleIdForWrite === null ||
      blockedReason !== null ||
      markerKey === null
    ) {
      return
    }
    sending.current = true
    setStage('submitting')
    try {
      if (effectiveTarget === 'cc') {
        await props.boot.client.appealAssessmentGrade(selected.diaId, moduleIdForWrite, motive)
      } else {
        await props.boot.client.appealExamGrade(selected.diaId, moduleIdForWrite, motive)
      }
      setSentKeys((keys) => (keys.includes(markerKey) ? keys : [...keys, markerKey]))
      setStage('sent')
      setConfirming(false)
    } catch {
      setStage('unconfirmed')
    } finally {
      sending.current = false
    }
  }

  const appealWindow = appeal === null ? null : appealWindowText(appeal.window, props.locale, self)

  const reasons = [
    { wire: APPEAL_WIRE_MOTIVES[0], label: self.reasons.missingExam },
    { wire: APPEAL_WIRE_MOTIVES[1], label: self.reasons.markingError },
  ]
  const chosen = reasons.find((reason) => reason.wire === motive) ?? null

  const gateCopy = (kind: AppealView['kind']): string | null => {
    if (kind === 'not-allowed') return self.notAllowed
    if (kind === 'closed') return self.windowClosed
    if (kind === 'filed') return self.filed
    return null
  }

  return (
    <main
      class={SCREEN_CLASS.gradeDetail}
      data-state={state}
      data-states={GRADE_DETAIL_STATES.join(' ')}
      aria-busy={resolved.kind === 'loading'}
    >
      <h1>{self.title}</h1>

      {context.current !== null && uuid !== null && state !== 'error' ? (
        <div class="grade-toolbar">
          <YearBar
            locale={props.locale}
            uuid={uuid}
            enrollments={fieldOptions}
            currentYearCode={context.current.currentYearCode}
            selected={selected}
            onSelect={choose}
            enrollmentsHref={href(props.locale, 'enrollments')}
          />

          <a class="grade-back guide-capsule" data-tone="neutral" href={backHref}>
            <span aria-hidden="true">←</span> {self.back}
          </a>
        </div>
      ) : resolved.kind === 'loading' ? (
        <div class="grade-toolbar" aria-hidden="true">
          <span class="screen-skeleton-bar" />
          <span class="screen-skeleton-bar" />
        </div>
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
            <StateView kind="loading" skeleton="detail" />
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

        {data !== null && state !== 'error' && state !== 'loading' && (
          <>
            {rows === null ? (
              <StateView kind="empty" message={self.empty} />
            ) : (
              <>
                <article class="grade-fiche guide-field-content" data-module={moduleId}>
                  {/* The heading first and the code under it as a meta line, never an eyebrow. */}
                  <h2 class="grade-title guide-display">
                    <ModuleDot module={rows.module} />
                    {moduleName}
                  </h2>
                  <p class="grade-code">
                    <span>{self.code}</span>{' '}
                    {moduleCode !== null && (
                      <>
                        <bdi dir="ltr" data-module-code>
                          {moduleCode}
                        </bdi>{' '}
                      </>
                    )}
                    {period !== null && (
                      <>
                        <span aria-hidden="true">·</span> <bdi data-period>{period}</bdi>
                      </>
                    )}
                  </p>

                  <div class="grade-scores">
                    <div class="grade-score">
                      <p class="grade-score-label">
                        {self.exam}{' '}
                        <span class="grade-out-of" dir="ltr">{self.outOf}</span>
                      </p>
                      <p class="grade-score-value" dir="ltr" data-exam-score>
                        {scoreText(rows.exam)}
                      </p>
                    </div>
                    <div class="grade-score">
                      <p class="grade-score-label">
                        {self.controleContinu}{' '}
                        <span class="grade-out-of" dir="ltr">{self.outOf}</span>
                      </p>
                      <p class="grade-score-value" dir="ltr" data-cc-score>
                        {scoreText(rows.cc)}
                      </p>
                    </div>
                  </div>

                  <dl class="grade-coefficient">
                    <dt>{self.coefficient}</dt>
                    <dd dir="ltr" data-coefficient>
                      {coefficient}
                    </dd>
                  </dl>
                </article>

                {appeal !== null && (
                  <section class="grade-appeal guide-sheet" data-appeal={cardKind}>
                    <h2>{self.appealTitle}</h2>

                    {appeal.kind !== 'allowed' ? (
                      <>
                        <p>{gateCopy(appeal.kind)}</p>
                        {appealWindow !== null && (
                          <p class="grade-appeal-window" data-appeal-window>
                            {appealWindow}
                          </p>
                        )}
                      </>
                    ) : cardKind === 'sent' ? (
                      <p role="status">{write.sent}</p>
                    ) : cardKind === 'unconfirmed' ? (
                      <div data-appeal-unconfirmed="true">
                        <p role="alert">{write.unconfirmed}</p>
                        <p class="grade-appeal-hint">{write.unconfirmedWarning}</p>
                        <button
                          type="button"
                          class="grade-appeal-action"
                          onClick={() => {
                            setStage('idle')
                            setConfirming(true)
                          }}
                        >
                          {write.retry}
                        </button>
                      </div>
                    ) : (
                      <>
                        <p>{self.appealPrompt}</p>
                        {appealWindow !== null && (
                          <p class="grade-appeal-window" data-appeal-window>
                            {appealWindow}
                          </p>
                        )}

                        {confirming ? (
                          <div data-appeal-confirm="true">
                            <p>
                              {interpolate(write.confirmBody, {
                                module: moduleName,
                                grade: gradeLabel,
                                reason: chosen?.label ?? '',
                              })}
                            </p>
                            <button
                              type="button"
                              class="grade-appeal-action"
                              disabled={!canWrite || stage === 'submitting' || moduleIdForWrite === null}
                              onClick={() => void sendAppeal()}
                            >
                              {stage === 'submitting' ? write.submitting : self.confirmAction}
                            </button>
                            {blockedReason !== null && (
                              <p class="grade-appeal-unavailable">{blockedReason}</p>
                            )}
                            <button
                              type="button"
                              class="grade-appeal-cancel"
                              onClick={() => setConfirming(false)}
                            >
                              {self.cancel}
                            </button>
                          </div>
                        ) : (
                          <>
                            {bothRows && (
                              <fieldset>
                                <legend>{write.targetLabel}</legend>
                                <label>
                                  <input
                                    type="radio"
                                    name="appeal-target"
                                    value="exam"
                                    checked={effectiveTarget === 'exam'}
                                    onChange={() => setTarget('exam')}
                                  />
                                  <span>{self.exam}</span>
                                </label>
                                <label>
                                  <input
                                    type="radio"
                                    name="appeal-target"
                                    value="cc"
                                    checked={effectiveTarget === 'cc'}
                                    onChange={() => setTarget('cc')}
                                  />
                                  <span>{self.controleContinu}</span>
                                </label>
                              </fieldset>
                            )}
                            <fieldset class="grade-appeal-reasons">
                              <legend>{self.reasonLabel}</legend>
                              {reasons.map((reason) => (
                                <label key={reason.wire}>
                                  <input
                                    type="radio"
                                    name="appeal-motive"
                                    value={reason.wire}
                                    checked={motive === reason.wire}
                                    onChange={() => setMotive(reason.wire)}
                                  />
                                  <span>{reason.label}</span>
                                </label>
                              ))}
                            </fieldset>
                            <button
                              type="button"
                              class="grade-appeal-action"
                              disabled={!canFile}
                              onClick={() => setConfirming(true)}
                            >
                              {self.appealAction}
                            </button>
                            {hint !== null && <p class="grade-appeal-hint">{hint}</p>}
                          </>
                        )}
                      </>
                    )}
                  </section>
                )}
              </>
            )}
          </>
        )}
      </DataRegion>
    </main>
  )
}
