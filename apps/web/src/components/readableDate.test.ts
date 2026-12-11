import { describe, expect, it } from 'vitest'
import { readableDate } from './readableDate'

describe('readableDate', () => {
  it('writes a lone date in full, with its weekday, in each language', () => {
    expect(readableDate('2027-10-01', 'fr')).toBe('Vendredi 1 octobre 2027')
    expect(readableDate('2027-10-01', 'en')).toBe('Friday, October 1, 2027')
    expect(readableDate('2027-10-01', 'ar')).toMatch(/^الجمعة/)
  })

  it('writes the numeric form for a card', () => {
    expect(readableDate('2027-10-01', 'fr', 'numeric')).toBe('01/10/2027')
  })

  it('keeps a calendar day on its day whatever the time zone', () => {
    expect(readableDate('2027-10-31', 'fr')).toContain('31 octobre 2027')
  })

  it('shows a value that is not a date as it was sent', () => {
    expect(readableDate('bientôt', 'fr')).toBe('bientôt')
    expect(readableDate('bientôt', 'fr', 'numeric')).toBe('bientôt')
  })
})
