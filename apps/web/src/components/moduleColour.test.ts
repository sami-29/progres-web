import type { ExamScheduleEntry } from '@progres/client'
import { describe, expect, it } from 'vitest'
import { MODULE_HUES, moduleColour, moduleHue, moduleKey, moduleSubject } from './moduleColour'

const both = (fr: string | null, ar: string | null = null) => ({ fr, ar })

describe('the module subject', () => {
  it('drops the trailing dash MESRS leaves on some labels', () => {
    expect(moduleSubject(both('Algorithmique -'), 'fr')).toBe('Algorithmique')
    expect(moduleSubject(both('Algorithmique  - '), 'fr')).toBe('Algorithmique')
    expect(moduleSubject(both('Analyse 1'), 'fr')).toBe('Analyse 1')
  })

  it('reads the label in the script of the screen, else the other one', () => {
    const label = both('Algorithmique', 'الخوارزميات -')
    expect(moduleSubject(label, 'ar')).toBe('الخوارزميات')
    expect(moduleSubject(label, 'fr')).toBe('Algorithmique')
    expect(moduleSubject(both(null, 'الخوارزميات'), 'en')).toBe('الخوارزميات')
  })

  it('answers no subject for a missing or blank label', () => {
    expect(moduleSubject(null, 'fr')).toBeNull()
    expect(moduleSubject(both(null, null), 'fr')).toBeNull()
    expect(moduleSubject(both(' - '), 'fr')).toBeNull()
  })

  it('is what Planning examens names a sitting by', () => {
    const entry = { module: both('Bases de données -', 'قواعد البيانات') } as ExamScheduleEntry
    expect(moduleSubject(entry.module, 'fr')).toBe('Bases de données')
    expect(moduleSubject(entry.module, 'ar')).toBe('قواعد البيانات')
  })
})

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
    expect(moduleColour(both('Bases de données'))).toBe(`var(--module-${hue})`)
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
    expect(moduleColour(null)).toBeNull()
  })
})
