import { describe, expect, it } from 'vitest'
import {
  MODULE_HUES,
  gradeResult,
  moduleHue,
  moduleKey,
  passes,
  sameModule,
  subjectKey,
} from './grades'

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

  it.each([
    [10, 'pass'],
    [9.999, 'fail'],
    [0, 'fail'],
  ] as const)('names the verdict of %s out of 20: %s', (score, expected) => {
    expect(gradeResult(score)).toBe(expected)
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
})

const both = (fr: string | null, ar: string | null = null) => ({ fr, ar })

describe('the module key', () => {
  it('is one key for one module, whatever the screen, case, spacing or language', () => {
    const key = moduleKey(both('Bases de données', 'قواعد البيانات'))
    expect(key).not.toBeNull()
    expect(moduleKey(both('Bases de données -', null))).toBe(key)
    expect(moduleKey(both('  BASES DE  DONNEES ', 'قواعد البيانات'))).toBe(key)
    expect(moduleKey(both('Bases de données', null))).toBe(key)
  })

  it('tells two modules apart', () => {
    expect(moduleKey(both('Analyse 1'))).not.toBe(moduleKey(both('Analyse 2')))
  })

  it('falls back to the Arabic label when MESRS sent no French one', () => {
    expect(moduleKey(both(null, 'قواعد البيانات'))).toBe(moduleKey(both(null, 'قواعد البيانات -')))
    expect(moduleKey(both(null, 'قواعد البيانات'))).not.toBeNull()
    expect(moduleKey(both(null, null))).toBeNull()
  })
})

const MODULES = [
  'Algorithmique et structures de données',
  'Analyse 1',
  'Analyse 2',
  'Algèbre 1',
  'Algèbre 2',
  'Architecture des ordinateurs',
  'Bases de données',
  'Systèmes d’exploitation',
  'Réseaux',
  'Génie logiciel',
  'Compilation',
  'Probabilités et statistiques',
  'Théorie des langages',
  'Programmation orientée objet',
  'Anglais',
  'Électronique fondamentale',
  'Physique 1',
  'Recherche opérationnelle',
]

describe('the module colour key', () => {
  it('gives the same module the same hue on every screen and every load', () => {
    const hue = moduleHue(both('Bases de données', 'قواعد البيانات'))
    expect(hue).toBe(moduleHue(both('Bases de données -', null)))
    expect(hue).toBe(moduleHue(both('BASES DE DONNEES')))
  })

  it('picks a hue from the fixed palette', () => {
    for (const name of MODULES) {
      const hue = moduleHue(both(name))
      expect(Number.isInteger(hue), name).toBe(true)
      expect(hue, name).toBeGreaterThanOrEqual(1)
      expect(hue, name).toBeLessThanOrEqual(MODULE_HUES)
    }
  })

  it('spreads a year of modules across the whole palette', () => {
    const counts = new Map<number, number>()
    for (const name of MODULES) {
      const hue = moduleHue(both(name)) ?? 0
      counts.set(hue, (counts.get(hue) ?? 0) + 1)
    }
    expect([...counts.keys()].sort()).toEqual(
      Array.from({ length: MODULE_HUES }, (_, index) => index + 1),
    )
    for (const [hue, count] of counts) {
      expect(count, `hue ${hue}`).toBeLessThanOrEqual(Math.ceil(MODULES.length / MODULE_HUES) + 2)
    }
  })

  it('leaves a module with no name uncoloured', () => {
    expect(moduleHue(both(null, null))).toBeNull()
  })
})
