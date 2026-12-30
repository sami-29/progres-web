import {
  type AnnualReport,
  type PeriodReport,
  type ReportUnit,
  type StudentUuid,
} from '@progres/client'
import { formatScore, pickLocalized, type Locale } from '@progres/i18n'
import { messages } from '../copy'
import type { YearSelectionStore } from '@progres/hooks/selection'
import type { ScreenState } from '@progres/hooks/state'
import { unitNature } from '@progres/hooks/releve'
import type { ComponentChildren, ComponentType } from 'preact'
import { useState } from 'preact/hooks'
import { href } from '../routes'
import type { ReleveSimulatorProps } from './ReleveSimulator'
import type { CguClient } from './CguGate'
import type { WebQueryCache } from '../session/queryCache'
import {
  AcademicScreen,
  type AcademicClient,
  type AcademicScope,
} from './AcademicScreen'
import { AverageBlock, Grade } from './Grade'
import { moduleSubject } from './moduleColour'
import { SCREEN_CLASS } from './ScreenFrame'

/** Relevé carries no write: it declares the contract's set plus the two gates the frame adds. */
export const RELEVE_STATES = [
  'loading',
  'empty',
  'error',
  'cached',
  'ready',
  'gated',
] as const

/** The two transcript reads (inventory 11). */
export interface ReleveClient extends AcademicClient {
  listPeriodReports(uuid: StudentUuid, diaId: number): Promise<PeriodReport[]>
  /** The annual summary is an array upstream; the client hands back its first element. */
  getAnnualReport(uuid: StudentUuid, diaId: number): Promise<AnnualReport | null>
}

export interface ReleveProps {
  readonly locale: Locale
  /** Where a student with no session goes; defaults to this locale's sign-in. */
  readonly signIn?: string
  /** Injected in tests; the page uses the real cookie-auth client. */
  readonly client?: ReleveClient
  /** Injected in tests; the page lets the screen create its own gate client. */
  readonly gateClient?: CguClient | null
  readonly cache?: WebQueryCache
  readonly store?: YearSelectionStore
  readonly isOnline?: () => boolean
  readonly now?: () => number
  readonly onLeave?: (href: string) => void
  /** Injected in tests; the browser's own print dialog in the page. */
  readonly onPrint?: () => void
}

interface ReleveData {
  readonly periods: readonly PeriodReport[]
  readonly annual: AnnualReport | null
}

const loadReleve = async (client: ReleveClient, scope: AcademicScope): Promise<ReleveData> => {
  const [periods, annual] = await Promise.all([
    client.listPeriodReports(scope.uuid, scope.diaId),
    client.getAnnualReport(scope.uuid, scope.diaId),
  ])
  return { periods, annual }
}

const isEmpty = (data: ReleveData): boolean =>
  data.periods.length === 0 && data.annual === null

const known = (value: number | null): value is number => value !== null && Number.isFinite(value)

/** The type of a teaching unit, when its name does not already say it. */
const natureOf = (unit: ReportUnit, locale: Locale): string | null =>
  unitNature(pickLocalized(unit.unit, locale), pickLocalized(unit.nature, locale))

/** A credit count or a coefficient, in the locale's number format. */
const figure = (
  locale: Locale,
  value: number | null,
  fallback: ComponentChildren,
): ComponentChildren =>
  known(value) ? formatScore(locale, value) : fallback

/** An average out of 20, tinted and saying pass or fail beside the figure. */
const average = (
  locale: Locale,
  value: number | null,
  fallback: ComponentChildren,
): ComponentChildren =>
  known(value) ? <Grade locale={locale} score={value} worded /> : fallback

/**
 * Relevé: the averages and the decision first, then one table per period bilan, and nothing to
 * write. On web the browser prints the page; mobile has no print (inventory, Platform differences).
 */
export function Releve(props: ReleveProps) {
  const locale = props.locale
  const copy = messages[locale].releve
  const simCopy = messages[locale].simulator
  const [Sim, setSim] = useState<ComponentType<ReleveSimulatorProps> | null>(null)
  const [simOpen, setSimOpen] = useState(false)

  const toggleSimulator = async (): Promise<void> => {
    if (simOpen) {
      setSimOpen(false)
      return
    }
    if (Sim === null) {
      const mod = await import('./ReleveSimulator')
      setSim(() => mod.ReleveSimulator)
    }
    setSimOpen(true)
  }

  const print = (): void => {
    if (props.onPrint !== undefined) props.onPrint()
    else window.print()
  }

  const periodName = (period: PeriodReport): string =>
    pickLocalized(period.period, locale) ?? copy.notProvided

  /** A figure MESRS left out of a table cell: a dash for the eye, the words for a screen reader. */
  const blank = (
    <>
      <span aria-hidden="true">—</span>
      <span class="sr-only">{copy.notProvided}</span>
    </>
  )

  /** The credits a UE earned over the credits it carries. */
  const unitCredits = (unit: ReportUnit): ComponentChildren =>
    !known(unit.creditsEarned) && !known(unit.credits) ? (
      blank
    ) : (
      <bdi dir="ltr">
        {figure(locale, unit.creditsEarned, blank)} / {figure(locale, unit.credits, blank)}
      </bdi>
    )

  const earned = (credits: number | null): ComponentChildren => (
    <dd data-credits>
      {copy.credits} <bdi>{figure(locale, credits, copy.notProvided)}</bdi>
    </dd>
  )

  /** The year on the field: its average in the ink block, then what MESRS decided. */
  const year = (annual: AnnualReport): ComponentChildren => {
    const facts = (
      <>
        {earned(annual.creditsEarned)}
        <dt class="releve-decision">{copy.decision}</dt>
        <dd>{pickLocalized(annual.decision, locale) ?? copy.notProvided}</dd>
      </>
    )
    return known(annual.average) ? (
      <AverageBlock
        list
        locale={locale}
        average={annual.average}
        class="releve-year"
        title={<dt class="average-title">{copy.annual}</dt>}
      >
        {facts}
      </AverageBlock>
    ) : (
      <dl class="releve-year releve-plain guide-sheet">
        <dt>{copy.annual}</dt>
        <dd>{copy.notProvided}</dd>
        {facts}
      </dl>
    )
  }

  /** The answer first: the year and its decision, then each period's average. */
  const summary = (data: ReleveData): ComponentChildren => (
    <section data-summary aria-labelledby="releve-summary">
      <h2 id="releve-summary" class="sr-only">
        {copy.summary}
      </h2>
      {data.annual === null ? <p class="releve-note guide-sheet">{copy.noAnnual}</p> : year(data.annual)}
      {data.periods.length > 0 && (
        <dl class="releve-terms guide-sheet guide-ruled">
          {data.periods.map((period, index) => (
            <div key={index}>
              <dt>{periodName(period)}</dt>
              <dd data-figure>{average(locale, period.average, copy.notProvided)}</dd>
              {earned(period.creditsEarned)}
            </div>
          ))}
        </dl>
      )}
    </section>
  )

  /** One teaching unit: its subtotal row, then a row per module. */
  const unitRows = (unit: ReportUnit, unitIndex: number): ComponentChildren => (
    <tbody key={unitIndex}>
      <tr data-subtotal>
        <th scope="rowgroup" colSpan={2}>
          <bdi>{pickLocalized(unit.unit, locale) ?? copy.notProvided}</bdi>
          {natureOf(unit, locale) === null ? null : <span> — {natureOf(unit, locale)}</span>}
        </th>
        <td>{average(locale, unit.average, blank)}</td>
        <td>{unitCredits(unit)}</td>
      </tr>
      {unit.modules.map((module, moduleIndex) => (
        <tr key={moduleIndex}>
          <th scope="row">
            <bdi>{moduleSubject(module.module, locale) ?? copy.notProvided}</bdi>
          </th>
          <td>{figure(locale, module.coefficient, blank)}</td>
          <td>{average(locale, module.average, blank)}</td>
          <td>{figure(locale, module.credits, blank)}</td>
        </tr>
      ))}
    </tbody>
  )

  const periodTable = (period: PeriodReport, index: number): ComponentChildren => {
    const heading = `releve-period-${index}`
    const level = pickLocalized(period.level, locale)
    return (
      <div key={index} class="guide-sheet" data-period={index}>
        <h3 id={heading}>
          {periodName(period)}
          {level === null ? null : <span> — {level}</span>}
        </h3>
        <table aria-labelledby={heading}>
          <thead>
            <tr>
              <th scope="col">{copy.module}</th>
              <th scope="col">
                <abbr title={copy.coefficient}>{copy.coefficientShort}</abbr>
              </th>
              <th scope="col">{copy.average}</th>
              <th scope="col">{copy.creditsUnit}</th>
            </tr>
          </thead>
          {period.units.length === 0 ? (
            <tbody>
              <tr>
                <td colSpan={4}>{copy.notProvided}</td>
              </tr>
            </tbody>
          ) : (
            period.units.map(unitRows)
          )}
        </table>
      </div>
    )
  }

  const body = (data: ReleveData, state: ScreenState<ReleveData>): ComponentChildren => (
    <div data-print="transcript">
      {summary(data)}

      <section data-periods aria-labelledby="releve-periods">
        <h2 id="releve-periods">{copy.periods}</h2>
        {data.periods.length === 0 ? (
          <p class="releve-note guide-sheet">{copy.noPeriods}</p>
        ) : (
          data.periods.map(periodTable)
        )}
      </section>

      {(state.kind === 'ready' || state.kind === 'cached') && (
        <div class="releve-actions" data-print-hide="true">
          {/* The document is the primary action here; the what-if tool is the secondary one. */}
          <button type="button" class="guide-capsule" onClick={print}>
            {copy.print}
          </button>
          {data.periods.length > 0 && (
            <button
              type="button"
              class="guide-capsule"
              data-secondary=""
              data-action="simulate"
              aria-expanded={simOpen}
              onClick={() => void toggleSimulator()}
            >
              {simOpen ? simCopy.close : simCopy.open}
            </button>
          )}
        </div>
      )}

      {simOpen && Sim !== null && data.periods.length > 0 && (
        <Sim locale={locale} periods={data.periods} onClose={() => setSimOpen(false)} />
      )}
    </div>
  )

  return (
    <AcademicScreen<ReleveData, ReleveClient>
      locale={locale}
      frame={{ className: SCREEN_CLASS.releve, skeleton: 'detail' }}
      title={copy.title}
      signIn={props.signIn ?? href(locale, 'signIn')}
      states={RELEVE_STATES}
      {...(props.client === undefined ? {} : { client: props.client })}
      {...(props.gateClient === undefined ? {} : { gateClient: props.gateClient })}
      empty={copy.empty}
      load={loadReleve}
      queryKey={(keys, scope) => keys.annualReport(scope)}
      isEmpty={isEmpty}
      {...(props.cache === undefined ? {} : { cache: props.cache })}
      {...(props.store === undefined ? {} : { store: props.store })}
      {...(props.isOnline === undefined ? {} : { isOnline: props.isOnline })}
      {...(props.now === undefined ? {} : { now: props.now })}
      {...(props.onLeave === undefined ? {} : { onLeave: props.onLeave })}
      children={body}
    />
  )
}
