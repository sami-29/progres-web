import { asModuleId, type CcGrade, type ExamGrade, type LocalizedText } from '@progres/client'
import { describe, expect, it } from 'vitest'
import { findModuleGrades, joinModuleGrades } from './moduleGrades'

const s1: LocalizedText = { fr: 'Semestre 1', ar: 'السداسي 1' }
const s2: LocalizedText = { fr: 'Semestre 2', ar: 'السداسي 2' }

const exam = (
  moduleId: number,
  fr: string,
  period: LocalizedText | null,
  score: number,
  requested = false,
): ExamGrade => ({
  moduleId: asModuleId(moduleId),
  module: { fr, ar: null },
  period,
  score,
  coefficient: 2,
  appeal: { allowed: true, requested, granted: false, opens: null, closes: null },
})

const cc = (fr: string, period: LocalizedText | null, score: number): CcGrade => ({
  module: { fr, ar: null },
  period,
  score,
  absent: false,
  observation: null,
  appeal: { allowed: true, requested: false, granted: false },
})

describe('the Notes row keys', () => {
  it('keys a module by its id alone while it has one row', () => {
    const rows = joinModuleGrades([exam(9, 'Anglais', s1, 14)], [cc('Anglais', s1, 11)])
    expect(rows.map((row) => row.key)).toEqual(['9'])
  })

  it('gives the same module sat in two periods one key per period', () => {
    const rows = joinModuleGrades(
      [exam(9, 'Anglais', s1, 14), exam(9, 'Anglais', s2, 16, true)],
      [cc('Anglais', s1, 11), cc('Anglais', s2, 17)],
    )
    const keys = rows.map((row) => row.key)
    expect(new Set(keys).size).toBe(2)
    expect(keys.every((key) => key.startsWith('9.'))).toBe(true)

    const second = findModuleGrades(rows, keys[1] ?? '')
    expect(second?.exam.map((grade) => grade.score)).toEqual([16])
    expect(second?.exam[0]?.appeal.requested).toBe(true)
    expect(second?.cc.map((grade) => grade.score)).toEqual([17])
    expect(second?.period).toEqual(s2)

    const first = findModuleGrades(rows, keys[0] ?? '')
    expect(first?.exam.map((grade) => grade.score)).toEqual([14])
    expect(first?.exam[0]?.appeal.requested).toBe(false)
    expect(first?.cc.map((grade) => grade.score)).toEqual([11])
  })

  it('keeps every mark of a row it opens', () => {
    const rows = joinModuleGrades(
      [exam(9, 'Anglais', s1, 8), exam(9, 'Anglais', s1, 12)],
      [],
    )
    expect(rows).toHaveLength(1)
    expect(findModuleGrades(rows, '9')?.exam.map((grade) => grade.score)).toEqual([8, 12])
  })

  it('still opens the first row of a module from a link made before its periods were keyed', () => {
    const rows = joinModuleGrades(
      [exam(9, 'Anglais', s1, 14), exam(9, 'Anglais', s2, 16)],
      [],
    )
    expect(findModuleGrades(rows, '9')?.exam[0]?.score).toBe(14)
  })

  it('opens the module that holds a continuous-assessment entry from its old cc-N link', () => {
    const rows = joinModuleGrades(
      [exam(9, 'Réseaux', s1, 14)],
      [cc('Génie logiciel', s1, 9), cc('Génie logiciel', s1, 13), cc('Réseaux', s1, 11)],
    )
    expect(rows.map((row) => row.key)).toEqual(['9', 'cc-1'])
    expect(findModuleGrades(rows, 'cc-2')?.cc.map((grade) => grade.score)).toEqual([9, 13])
    expect(findModuleGrades(rows, 'cc-3')?.key).toBe('9')
    expect(findModuleGrades(rows, 'cc-4')).toBeNull()
    expect(findModuleGrades(rows, '404')).toBeNull()
    expect(findModuleGrades(rows, '')).toBeNull()
  })
})
