import { describe, expect, it } from 'vitest'
import type { CcGrade, ExamGrade } from '@progres/client'
import { ccModuleKeys, passes, sameModule, subjectKey, withCcPeriod } from './grades'

describe('the pass rule', () => {
  it.each([
    [10, true],
    [10.01, true],
    [13.5, true],
    [20, true],
    [9.99, false],
    [9.5, false],
    [0, false],
  ])('passes a score of %s out of 20: %s', (score, expected) => {
    expect(passes(score)).toBe(expected)
  })
})

describe('one module under two lists\' labels', () => {
  const label = (fr: string | null, ar: string | null) => ({ fr, ar })

  it('reads the same subject through case, accents, spacing and a trailing dash', () => {
    expect(subjectKey('  BASES DE  DONNEES -')).toBe(subjectKey('Bases de données'))
    expect(subjectKey(' - ')).toBeNull()
    expect(subjectKey(null)).toBeNull()
  })

  it('matches on the French subject, and on the Arabic one only when a French label is missing', () => {
    expect(sameModule(label('Théorie des langages -', null), label('THEORIE DES LANGAGES', null))).toBe(true)
    expect(sameModule(label('Bases de données', 'قواعد البيانات'), label(null, 'قواعد البيانات'))).toBe(true)
    expect(sameModule(label('Analyse 1', 'تحليل'), label('Analyse 2', 'تحليل'))).toBe(false)
    expect(sameModule(label(null, null), label(null, null))).toBe(false)
  })

  it('links a CC row to its exam row however each list types the module', () => {
    const exam = [
      {
        moduleId: 101,
        module: label('Théorie des langages -', 'نظرية اللغات'),
        period: label('Semestre 1', null),
      },
    ] as unknown as ExamGrade[]
    const cc = [
      { module: label('THEORIE DES LANGAGES', null), period: null },
      { module: label('Systèmes', null), period: null },
    ] as unknown as CcGrade[]
    expect(ccModuleKeys(exam, cc)).toEqual(['101', 'cc-2'])
    expect(withCcPeriod([{ ...exam[0], period: null } as ExamGrade], [{ ...cc[0], period: label('Semestre 2', null) } as CcGrade])[0]?.period).toEqual(label('Semestre 2', null))
  })
})
