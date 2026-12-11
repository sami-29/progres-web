import type { PeriodReport } from '@progres/client'
import { formatScore, interpolate, pickLocalized, type Locale } from '@progres/i18n'
import { useState } from 'preact/hooks'
import { messages } from '../copy'
import { clampScore, simulateTranscript } from './releveSimulator'

const HIGHEST_FAIL = 9.99

export interface ReleveSimulatorProps {
  readonly locale: Locale
  readonly periods: readonly PeriodReport[]
  readonly onClose: () => void
}

const formatAvg = (locale: Locale, value: number | null, fallback: string): string => {
  if (value === null) return fallback
  const shown = value < 10 ? Math.min(value, HIGHEST_FAIL) : value
  return formatScore(locale, shown)
}

/**
 * Lazy-loaded interactive client-side average & UE compensation simulator for `Releve`.
 * Dynamically imported only when the student opens it so first-load JS stays within budget.
 */
export function ReleveSimulator({ locale, periods, onClose }: ReleveSimulatorProps) {
  const copy = messages[locale].releve
  const simCopy = messages[locale].simulator
  const [overrides, setOverrides] = useState<Record<string, number>>({})
  const result = simulateTranscript(periods, overrides)
  const hasChanges = Object.keys(overrides).length > 0

  const update = (key: string, raw: string): void => {
    const parsed = Number.parseFloat(raw)
    if (!Number.isFinite(parsed)) return
    setOverrides((prev) => ({ ...prev, [key]: clampScore(parsed) }))
  }

  return (
    <section
      class="releve-simulator"
      data-simulator
      data-print-hide="true"
      aria-labelledby="releve-sim-title"
    >
      <div class="releve-simulator-header">
        <div>
          <h2 id="releve-sim-title">{simCopy.title}</h2>
          <p>{simCopy.disclaimer}</p>
        </div>
        <div class="releve-simulator-actions">
          <button
            type="button"
            disabled={!hasChanges}
            onClick={() => setOverrides({})}
          >
            {simCopy.reset}
          </button>
          <button type="button" onClick={onClose}>
            {simCopy.close}
          </button>
        </div>
      </div>

      <dl class="releve-simulator-summary">
        {result.periods.length > 1 && (
          <div>
            <dt>{copy.annual}</dt>
            <dd data-figure>{formatAvg(locale, result.annualAverage, copy.notProvided)}</dd>
            <dd>
              {interpolate(simCopy.creditsPair, {
                earned: String(result.annualCreditsEarned),
                total: String(result.annualCreditsTotal),
              })}
            </dd>
          </div>
        )}
        {result.periods.map((simPeriod, index) => (
          <div key={index}>
            <dt>{pickLocalized(simPeriod.period.period, locale) ?? copy.notProvided}</dt>
            <dd data-figure>{formatAvg(locale, simPeriod.average, copy.notProvided)}</dd>
            <dd>
              {interpolate(simCopy.creditsPair, {
                earned: String(simPeriod.creditsEarned),
                total: String(simPeriod.creditsTotal),
              })}
            </dd>
          </div>
        ))}
      </dl>

      {result.periods.map((simPeriod, pIdx) => (
        <div key={pIdx} class="releve-simulator-period">
          <h3>{pickLocalized(simPeriod.period.period, locale) ?? copy.notProvided}</h3>
          {simPeriod.units.map((simUnit, uIdx) => (
            <div key={uIdx} class="releve-simulator-unit">
              <div class="releve-simulator-unit-head">
                <strong>{pickLocalized(simUnit.unit.unit, locale) ?? copy.notProvided}</strong>
                <span>
                  {formatAvg(locale, simUnit.average, copy.notProvided)} ·{' '}
                  {interpolate(simCopy.creditsPair, {
                    earned: String(simUnit.creditsEarned),
                    total: String(simUnit.creditsTotal),
                  })}
                </span>
              </div>
              <ul>
                {simUnit.modules.map((simMod) => {
                  const label = pickLocalized(simMod.module.module, locale) ?? copy.notProvided
                  const inputId = `sim-${simMod.key}`
                  return (
                    <li key={simMod.key}>
                      <label for={inputId}>
                        <bdi>{label}</bdi>
                        <span> ({copy.coefficientShort} {simMod.coefficient})</span>
                      </label>
                      <input
                        id={inputId}
                        type="number"
                        min={0}
                        max={20}
                        step={0.25}
                        inputMode="decimal"
                        value={simMod.score === null ? '' : simMod.score}
                        onInput={(event) => update(simMod.key, event.currentTarget.value)}
                      />
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>
      ))}
    </section>
  )
}
