import { unitNature } from '@progres/hooks'
import { describe, expect, it } from 'vitest'

describe('unitNature', () => {
  it('drops the type a unit name already says, whatever its case or accents', () => {
    expect(unitNature('UE fondamentale 1', 'Fondamentale')).toBeNull()
    expect(unitNature('UE Méthodologique 2', 'Methodologique')).toBeNull()
    expect(unitNature('UE transversale', 'Transversale')).toBeNull()
  })

  it('keeps the type for a unit whose name is silent about it', () => {
    expect(unitNature('UE 1', 'Fondamentale')).toBe('Fondamentale')
    expect(unitNature(null, 'Découverte')).toBe('Découverte')
  })

  it('shows no type when MESRS gave none', () => {
    expect(unitNature('UE 1', null)).toBeNull()
    expect(unitNature('UE 1', '')).toBeNull()
  })
})
