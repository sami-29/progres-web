import type { PeriodReport } from '@progres/client'
import { gradeResult } from '@progres/hooks/grades'
import { formatScore, interpolate, pickLocalized, type Locale } from '@progres/i18n'
import { useState } from 'preact/hooks'
import { messages } from '../copy'
import { Grade } from './Grade'
import { clampScore, parseScore, simulateTranscript } from './releveSimulator'

export interface ReleveSimulatorProps {
  readonly locale: Locale
  readonly periods: readonly PeriodReport[]
  readonly onClose: () => void
}

/**
 * Lazy-loaded interactive client-side average & UE compensation simulator for `Releve`.
 * Dynamically imported only when the student opens it so first-load JS stays within budget.
 */
export function ReleveSimulator({ locale, periods, onClose }: ReleveSimulatorProps) {
  const copy = messages[locale].releve
  const simCopy = messages[locale].simulator
  const [overrides, setOverrides] = useState<Record<string, number>>({})
  // What a field shows while it has focus: the student's own keystrokes, "12," included.
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const result = simulateTranscript(periods, overrides)
  const hasChanges = Object.keys(overrides).length > 0

  const average = (value: number | null) =>
    value === null ? copy.notProvided : <Grade locale={locale} score={value} worded />

  const verdict = (score: number) => {
    const result = gradeResult(score)
    return <span data-result={result}>{messages[locale].grades[result]}</span>
  }

  const update = (key: string, raw: string): void => {
    setDrafts((prev) => ({ ...prev, [key]: raw }))
    const parsed = parseScore(raw)
    if (parsed === null) return
    setOverrides((prev) => ({ ...prev, [key]: clampScore(parsed) }))
  }

  const settle = (key: string): void =>
    setDrafts((prev) => {
      const { [key]: _written, ...rest } = prev
      return rest
    })

  const reset = (): void => {
    setOverrides({})
    setDrafts({})
  }

  return (
    <section
      class="releve-simulator"
      data-simulator
      data-print-hide="true"
      aria-labelledby="releve-sim-title"
    >
      <div class="releve-simulator-header guide-sheet">
        <div>
          <h2 id="releve-sim-title">{simCopy.title}</h2>
          <p>{simCopy.disclaimer}</p>
        </div>
        <div class="releve-simulator-actions">
          <button
            type="button"
            class="guide-capsule"
            disabled={!hasChanges}
            onClick={reset}
          >
            {simCopy.reset}
          </button>
          <button type="button" class="guide-capsule" onClick={onClose}>
            {simCopy.close}
          </button>
        </div>
      </div>

      <dl class="releve-terms guide-sheet guide-ruled">
        {result.periods.length > 1 && (
          <div>
            <dt>{copy.annual}</dt>
            <dd data-figure>{average(result.annualAverage)}</dd>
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
            <dd data-figure>{average(simPeriod.average)}</dd>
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
        <div key={pIdx} class="releve-simulator-period guide-sheet">
          <h3>{pickLocalized(simPeriod.period.period, locale) ?? copy.notProvided}</h3>
          {simPeriod.units.map((simUnit, uIdx) => (
            <div key={uIdx} class="releve-simulator-unit">
              <div class="releve-simulator-unit-head">
                <strong>{pickLocalized(simUnit.unit.unit, locale) ?? copy.notProvided}</strong>
                <span>
                  {average(simUnit.average)} ·{' '}
                  {interpolate(simCopy.creditsPair, {
                    earned: String(simUnit.creditsEarned),
                    total: String(simUnit.creditsTotal),
                  })}
                </span>
              </div>
              <ul class="guide-ruled">
                {simUnit.modules.map((simMod) => {
                  const label = pickLocalized(simMod.module.module, locale) ?? copy.notProvided
                  const inputId = `sim-${simMod.key}`
                  return (
                    <li key={simMod.key}>
                      <label for={inputId}>
                        <bdi>{label}</bdi>
                        <span> ({copy.coefficientShort} {simMod.coefficient})</span>
                      </label>
                      {simMod.score !== null && verdict(simMod.score)}
                      <input
                        id={inputId}
                        type="text"
                        inputMode="decimal"
                        dir="ltr"
                        autocomplete="off"
                        value={
                          drafts[simMod.key] ??
                          (simMod.score === null ? '' : formatScore(locale, simMod.score))
                        }
                        onInput={(event) => update(simMod.key, event.currentTarget.value)}
                        onBlur={() => settle(simMod.key)}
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
