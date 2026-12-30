import { describe, expect, it } from 'vitest'
import { appealWindowText, readableDate } from './format'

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

describe('appealWindowText', () => {
  const templates = {
    window: 'Filing from {{from}} to {{to}}',
    windowUntil: 'Filing until {{to}}',
    windowFrom: 'Filing from {{from}}',
  }

  it('writes both ends of an appeal window out in full, on the Algiers calendar', () => {
    expect(
      appealWindowText({ opens: '2027-09-28T10:00:00Z', closes: '2027-09-30T23:30:00Z' }, 'en', templates),
    ).toBe('Filing from Tuesday, September 28, 2027 to Friday, October 1, 2027')
  })

  it('writes a window with one end only, and keeps a value that is not a date as it was sent', () => {
    expect(appealWindowText({ opens: null, closes: '2027-10-01T10:00:00Z' }, 'en', templates)).toBe(
      'Filing until Friday, October 1, 2027',
    )
    expect(appealWindowText({ opens: 'bientôt', closes: null }, 'en', templates)).toBe('Filing from bientôt')
  })

  it('says nothing when MESRS gave no window', () => {
    expect(appealWindowText(null, 'en', templates)).toBeNull()
  })
})
