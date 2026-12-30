import type {
  AnnualReport,
  LocalizedText,
  PeriodReport,
  ReportModule,
  ReportUnit,
  StudentUuid,
} from '@progres/client'
import { messages, pickLocalized, type Locale } from '@progres/i18n'
import { unitNature, type FreshnessTier } from '@progres/hooks'
import { SCREEN_STATES, type ScreenKind } from './academic'

/** Relevé carries no write: the contract's set, and the gates its frame adds. */
export const RELEVE_STATES: readonly ScreenKind[] = SCREEN_STATES

/** Bilans are Live: a current-year report can still change within the session (ADR 0004). */
export const RELEVE_TIER: FreshnessTier = 'live'

/** The two transcript reads of inventory 11; `ProgresClient` carries both. */
export interface ReleveClient {
  listPeriodReports(uuid: StudentUuid, diaId: number): Promise<PeriodReport[]>
  getAnnualReport(uuid: StudentUuid, diaId: number): Promise<AnnualReport | null>
}

export interface ReleveData {
  readonly periods: readonly PeriodReport[]
  readonly annual: AnnualReport | null
}

/** Nothing at all is missing only when MESRS answered no period and no annual report. */
export const releveIsEmpty = (data: ReleveData): boolean =>
  data.periods.length === 0 && data.annual === null

export interface ReleveText {
  readonly title: string
  readonly empty: string
}

export const releveText = (locale: Locale): ReleveText => ({
  title: messages[locale].releve.title,
  empty: messages[locale].releve.empty,
})

export interface ReleveModule {
  readonly name: string
  readonly coefficient: string
  readonly average: string
  readonly credits: string
}

export interface ReleveUnit {
  readonly name: string
  readonly nature: string | null
  readonly average: string
  readonly credits: string
  readonly creditsEarned: string
  readonly modules: readonly ReleveModule[]
}

export interface RelevePeriod {
  readonly name: string
  readonly level: string | null
  readonly average: string
  readonly credits: string
  readonly units: readonly ReleveUnit[]
}

export interface ReleveView {
  readonly periodsLabel: string
  readonly annualLabel: string
  readonly averageLabel: string
  readonly creditsLabel: string
  readonly creditsUnitLabel: string
  readonly coefficientLabel: string
  readonly decisionLabel: string
  readonly noPeriods: string
  readonly noAnnual: string
  readonly notProvided: string
  readonly periods: readonly RelevePeriod[]
  readonly annual: { readonly average: string; readonly credits: string; readonly decision: string } | null
}

/** An upstream label is data: show it in the script of the screen, else in the other one. */
/** A figure MESRS did not send is named, never drawn as zero or as an empty cell. */
const figure = (value: number | null, fallback: string): string =>
  value === null || !Number.isFinite(value) ? fallback : String(value)

/**
 * The transcript as the phone draws it: every period with its units and modules, then the annual
 * summary. Mobile has no browser print, so no control is offered for one (inventory, "Platform
 * differences").
 */
export function releveView(locale: Locale, data: ReleveData): ReleveView {
  const copy = messages[locale].releve
  const notProvided = copy.notProvided

  const moduleOf = (module: ReportModule): ReleveModule => ({
    name: pickLocalized(module.module, locale) ?? notProvided,
    coefficient: figure(module.coefficient, notProvided),
    average: figure(module.average, notProvided),
    credits: figure(module.credits, notProvided),
  })

  const unitOf = (unit: ReportUnit): ReleveUnit => ({
    name: pickLocalized(unit.unit, locale) ?? notProvided,
    nature: unitNature(pickLocalized(unit.unit, locale), pickLocalized(unit.nature, locale)),
    average: figure(unit.average, notProvided),
    credits: figure(unit.credits, notProvided),
    creditsEarned: figure(unit.creditsEarned, notProvided),
    modules: unit.modules.map(moduleOf),
  })

  const periodOf = (period: PeriodReport): RelevePeriod => ({
    name: pickLocalized(period.period, locale) ?? notProvided,
    level: pickLocalized(period.level, locale),
    average: figure(period.average, notProvided),
    credits: figure(period.creditsEarned, notProvided),
    units: period.units.map(unitOf),
  })

  return {
    periodsLabel: copy.periods,
    annualLabel: copy.annual,
    averageLabel: copy.average,
    creditsLabel: copy.credits,
    creditsUnitLabel: copy.creditsUnit,
    coefficientLabel: copy.coefficient,
    decisionLabel: copy.decision,
    noPeriods: copy.noPeriods,
    noAnnual: copy.noAnnual,
    notProvided,
    periods: data.periods.map(periodOf),
    annual:
      data.annual === null
        ? null
        : {
            average: figure(data.annual.average, notProvided),
            credits: figure(data.annual.creditsEarned, notProvided),
            decision: pickLocalized(data.annual.decision, locale) ?? notProvided,
          },
  }
}
