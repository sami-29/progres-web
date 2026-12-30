import type { PeriodReport } from '@progres/client'
import { describe, expect, it } from 'vitest'
import { parseScore, simModuleKey, simulateTranscript } from './releveSimulator'

const REPORT: PeriodReport = {
  period: { fr: 'Semestre 3', ar: 'السداسي الثالث' },
  level: { fr: 'Licence 2', ar: 'السنة الثانية ليسانس' },
  average: 11.5,
  creditsEarned: 30,
  units: [
    {
      unit: { fr: 'UE fondamentale', ar: 'وحدة أساسية' },
      nature: { fr: 'Fondamentale', ar: 'أساسية' },
      average: 11.5,
      credits: 18,
      creditsEarned: 18,
      modules: [
        { module: { fr: 'Algo', ar: null }, coefficient: 3, average: 13, credits: 9 },
        { module: { fr: 'BDD', ar: null }, coefficient: 3, average: 10, credits: 9 },
      ],
    },
    {
      unit: { fr: 'UE méthodologique', ar: 'وحدة منهجية' },
      nature: { fr: 'Méthodologique', ar: 'منهجية' },
      average: 11.5,
      credits: 12,
      creditsEarned: 12,
      modules: [
        { module: { fr: 'SE', ar: null }, coefficient: 2, average: 12, credits: 6 },
        { module: { fr: 'Proba', ar: null }, coefficient: 2, average: 11, credits: 6 },
      ],
    },
  ],
}

describe('simulateTranscript', () => {
  it('computes UE compensation when a failed module is compensated inside a passing UE', () => {
    // Lower BDD to 8 -> UE average = (13*3 + 8*3)/6 = 10.5 >= 10 -> UE still acquires all 18 credits!
    const result = simulateTranscript([REPORT], {
      [simModuleKey(0, 0, 1)]: 8,
    })

    const ue0 = result.periods[0]!.units[0]!
    expect(ue0.average).toBeCloseTo(10.5, 4)
    expect(ue0.acquired).toBe(true)
    expect(ue0.creditsEarned).toBe(18)
    expect(result.periods[0]!.passed).toBe(true)
    expect(result.periods[0]!.creditsEarned).toBe(30)
  })

  it('drops unacquired UE credits when both UE and semester fall below 10', () => {
    // Lower Algo to 11, BDD to 5 -> UE0 avg = 8 (< 10), only Algo passes (9 credits).
    // Lower SE to 7, Proba to 7 -> UE1 avg = 7 (< 10), 0 credits.
    // Semester avg = (11*3 + 5*3 + 7*2 + 7*2)/10 = 7.6 (< 10) -> total credits = 9.
    const result = simulateTranscript([REPORT], {
      [simModuleKey(0, 0, 0)]: 11,
      [simModuleKey(0, 0, 1)]: 5,
      [simModuleKey(0, 1, 0)]: 7,
      [simModuleKey(0, 1, 1)]: 7,
    })

    const sem = result.periods[0]!
    expect(sem.average).toBeCloseTo(7.6, 4)
    expect(sem.passed).toBe(false)
    expect(sem.units[0]!.acquired).toBe(false)
    expect(sem.units[0]!.creditsEarned).toBe(9)
    expect(sem.units[1]!.creditsEarned).toBe(0)
    expect(sem.creditsEarned).toBe(9)
  })

  it('clamps out-of-range overrides to [0, 20]', () => {
    const result = simulateTranscript([REPORT], {
      [simModuleKey(0, 0, 0)]: 25,
      [simModuleKey(0, 0, 1)]: -4,
    })
    expect(result.periods[0]!.units[0]!.modules[0]!.score).toBe(20)
    expect(result.periods[0]!.units[0]!.modules[1]!.score).toBe(0)
  })
})

describe('parseScore', () => {
  it('reads a mark written with a decimal comma, a dot or an Arabic comma', () => {
    expect(parseScore('12,88')).toBe(12.88)
    expect(parseScore('12.5')).toBe(12.5)
    expect(parseScore('7٫25')).toBe(7.25)
    expect(parseScore(' 9 ')).toBe(9)
    expect(parseScore('12,')).toBe(12)
  })

  it('reads a mark typed on an Arabic keyboard, in Arabic-Indic or Extended Arabic-Indic digits', () => {
    expect(parseScore('١٢٫٥')).toBe(12.5)
    expect(parseScore('٠٧,٢٥')).toBe(7.25)
    expect(parseScore('۱۵٫۷۵')).toBe(15.75)
    expect(parseScore('۹')).toBe(9)
    expect(parseScore('1٢.5')).toBe(12.5)
  })

  it('returns null for text that is not a mark', () => {
    for (const raw of ['', ' ', 'abc', '12abc', '1,2,3', '-3', ',']) {
      expect(parseScore(raw), raw).toBeNull()
    }
  })
})
