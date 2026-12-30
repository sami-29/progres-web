import type { PeriodReport, ReportModule, ReportUnit } from '@progres/client'

/** Key identifying one module row inside `PeriodReport[]`. */
export const simModuleKey = (periodIndex: number, unitIndex: number, moduleIndex: number): string =>
  `${periodIndex}:${unitIndex}:${moduleIndex}`

/** Arabic-Indic (U+0660) and Extended Arabic-Indic (U+06F0) digits as their Latin values. */
const latinDigits = (text: string): string =>
  text.replace(/[\u0660-\u0669\u06F0-\u06F9]/gu, (digit) =>
    String((digit.codePointAt(0) ?? 0) & 0xf),
  )

/**
 * Reads a mark as a student types it: Latin, Arabic-Indic or Extended Arabic-Indic digits, a
 * decimal comma (French, Arabic) or a dot, "12," while the decimals are still to come. Anything
 * else is not a mark and reads as `null`.
 */
export const parseScore = (raw: string): number | null => {
  const text = latinDigits(raw.trim()).replace(/[,\u066B]/, '.')
  if (!/^(\d+\.?\d*|\.\d+)$/.test(text)) return null
  return Number.parseFloat(text)
}

/** Clamps a simulated score to the Algerian 0–20 grading scale. */
export const clampScore = (value: number): number =>
  Number.isFinite(value) ? Math.max(0, Math.min(20, value)) : 0

export interface SimulatedModule {
  readonly key: string
  readonly module: ReportModule
  readonly score: number | null
  readonly coefficient: number
  readonly passed: boolean
  readonly overridden: boolean
}

export interface SimulatedUnit {
  readonly unit: ReportUnit
  readonly average: number | null
  readonly creditsTotal: number
  readonly creditsEarned: number
  /** True when the UE passed as a whole (`average >= 10`), compensating any failed module inside it. */
  readonly acquired: boolean
  readonly modules: readonly SimulatedModule[]
}

export interface SimulatedPeriod {
  readonly period: PeriodReport
  readonly average: number | null
  readonly creditsTotal: number
  readonly creditsEarned: number
  /** True when the semester average is >= 10, acquiring all semester credits by compensation. */
  readonly passed: boolean
  readonly units: readonly SimulatedUnit[]
}

export interface SimulatedTranscript {
  readonly periods: readonly SimulatedPeriod[]
  readonly annualAverage: number | null
  readonly annualCreditsTotal: number
  readonly annualCreditsEarned: number
  readonly annualPassed: boolean
}

/**
 * Pure Algerian LMD average & UE/semester compensation simulator.
 * Never mutates input reports and never sends anything to MESRS.
 */
export function simulateTranscript(
  periods: readonly PeriodReport[],
  overrides: Readonly<Record<string, number>>,
): SimulatedTranscript {
  const simPeriods: SimulatedPeriod[] = periods.map((period, pIdx) => {
    let semWeightedSum = 0
    let semCoefSum = 0
    let semCreditsTotal = 0

    const simUnits: SimulatedUnit[] = period.units.map((unit, uIdx) => {
      let ueWeightedSum = 0
      let ueCoefSum = 0

      const simModules: SimulatedModule[] = unit.modules.map((mod, mIdx) => {
        const key = simModuleKey(pIdx, uIdx, mIdx)
        const hasOverride = Object.prototype.hasOwnProperty.call(overrides, key)
        const rawScore = hasOverride ? clampScore(overrides[key]!) : mod.average
        const coef = mod.coefficient !== null && mod.coefficient > 0 ? mod.coefficient : 1
        if (rawScore !== null) {
          ueWeightedSum += rawScore * coef
          ueCoefSum += coef
        }
        return {
          key,
          module: mod,
          score: rawScore,
          coefficient: coef,
          passed: rawScore !== null && rawScore >= 10,
          overridden: hasOverride,
        }
      })

      semWeightedSum += ueWeightedSum
      semCoefSum += ueCoefSum

      const ueAverage = ueCoefSum > 0 ? ueWeightedSum / ueCoefSum : unit.average
      const acquired = ueAverage !== null && ueAverage >= 10
      const creditsTotal =
        unit.credits !== null
          ? unit.credits
          : simModules.reduce((acc, m) => acc + (m.module.credits ?? 0), 0)
      semCreditsTotal += creditsTotal

      const creditsEarned = acquired
        ? creditsTotal
        : simModules.reduce((acc, m) => acc + (m.passed ? (m.module.credits ?? 0) : 0), 0)

      return {
        unit,
        average: ueAverage,
        creditsTotal,
        creditsEarned,
        acquired,
        modules: simModules,
      }
    })

    const semAverage = semCoefSum > 0 ? semWeightedSum / semCoefSum : period.average
    const semPassed = semAverage !== null && semAverage >= 10
    const semCreditsEarned = semPassed
      ? semCreditsTotal
      : simUnits.reduce((acc, u) => acc + u.creditsEarned, 0)

    return {
      period,
      average: semAverage,
      creditsTotal: semCreditsTotal,
      creditsEarned: semCreditsEarned,
      passed: semPassed,
      units: simUnits,
    }
  })

  const scoredPeriods = simPeriods.filter((p) => p.average !== null)
  const annualAverage =
    scoredPeriods.length > 0
      ? scoredPeriods.reduce((acc, p) => acc + p.average!, 0) / scoredPeriods.length
      : null
  const annualCreditsTotal = simPeriods.reduce((acc, p) => acc + p.creditsTotal, 0)
  const annualPassed = annualAverage !== null && annualAverage >= 10
  const annualCreditsEarned = annualPassed
    ? annualCreditsTotal
    : simPeriods.reduce((acc, p) => acc + p.creditsEarned, 0)

  return {
    periods: simPeriods,
    annualAverage,
    annualCreditsTotal,
    annualCreditsEarned,
    annualPassed,
  }
}
