import type { ExamScheduleEntry } from '@progres/client'
import { describe, expect, it } from 'vitest'
import { moduleHue } from '@progres/hooks/grades'
import { moduleColour, moduleSubject } from './moduleColour'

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

describe('the module colour', () => {
  it('is the CSS token of the module\'s hue', () => {
    const hue = moduleHue(both('Bases de données'))
    expect(moduleColour(both('Bases de données'))).toBe(`var(--module-${hue})`)
  })

  it('leaves a module with no name uncoloured', () => {
    expect(moduleColour(null)).toBeNull()
  })
})
