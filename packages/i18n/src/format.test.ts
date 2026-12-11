import { describe, expect, it } from 'vitest'
import type { Locale } from './messages'
import {
  formatDate,
  formatDayHeading,
  formatLongDate,
  formatScore,
  formatWeekday,
  pickLocalized,
} from './format'

const AT = new Date(2026, 9, 27, 12, 0, 0).getTime()

describe('the localized label picker', () => {
  it('prefers Arabic in Arabic and French in every other locale', () => {
    const both = { fr: 'Informatique', ar: 'الإعلام الآلي' }
    expect(pickLocalized(both, 'ar')).toBe('الإعلام الآلي')
    expect(pickLocalized(both, 'fr')).toBe('Informatique')
    expect(pickLocalized(both, 'en')).toBe('Informatique')
  })

  it('falls back to the other pair rather than to nothing', () => {
    expect(pickLocalized({ fr: null, ar: 'الإعلام الآلي' }, 'fr')).toBe('الإعلام الآلي')
    expect(pickLocalized({ fr: 'Informatique', ar: null }, 'ar')).toBe('Informatique')
    expect(pickLocalized({ fr: null, ar: null }, 'fr')).toBeNull()
  })

  it('answers no label for a missing pair', () => {
    expect(pickLocalized(null, 'fr')).toBeNull()
    expect(pickLocalized(undefined, 'ar')).toBeNull()
  })
})

describe('the date formatters', () => {
  it('dates a banner numerically, the same form in every locale', () => {
    expect(formatDate('fr', AT)).toBe('27/10/2026')
    expect(formatDate('en', AT)).toBe('10/27/2026')
    expect(formatDate('ar', AT).length).toBeGreaterThan(0)
  })

  it('names the weekday and month of a day heading', () => {
    expect(formatLongDate('en', AT)).toContain('October')
    expect(formatLongDate('en', AT)).toContain('2026')
    expect(formatLongDate('fr', AT)).toContain('2026')
  })

  it('starts every full date and day heading with a capital, where the script has case', () => {
    const at = Date.UTC(2026, 11, 10, 12)
    expect(formatLongDate('fr', at, 'UTC')).toBe('Jeudi 10 décembre 2026')
    expect(formatLongDate('en', at, 'UTC')).toBe('Thursday, December 10, 2026')
    expect(formatDayHeading('fr', at, { now: at, timeZone: 'UTC' })).toBe('Jeudi 10 décembre')
  })

  it('leaves the year off a day heading in the year it is now, and keeps it in any other', () => {
    const now = Date.UTC(2026, 11, 9, 12)
    expect(formatDayHeading('fr', Date.UTC(2026, 11, 10, 12), { now, timeZone: 'UTC' })).toBe(
      'Jeudi 10 décembre',
    )
    expect(formatDayHeading('fr', Date.UTC(2027, 0, 12, 12), { now, timeZone: 'UTC' })).toBe(
      'Mardi 12 janvier 2027',
    )
    expect(formatDayHeading('en', Date.UTC(2027, 0, 12, 12), { now, timeZone: 'UTC' })).toBe(
      'Tuesday, January 12, 2027',
    )
  })

  it('turns an MESRS day number into its weekday, 0 = Sunday', () => {
    expect(formatWeekday('en', 0)).toBe('Sunday')
    expect(formatWeekday('en', 1)).toBe('Monday')
    expect(formatWeekday('fr', 0)).toBe('dimanche')
  })

  it('names the same weekday whatever the time zone of the device', () => {
    const zone = process.env.TZ
    try {
      for (const tz of ['America/New_York', 'Pacific/Kiritimati']) {
        process.env.TZ = tz
        expect(formatWeekday('en', 0, 'short'), tz).toBe('Sun')
        expect(formatWeekday('fr', 6), tz).toBe('samedi')
      }
    } finally {
      if (zone === undefined) delete process.env.TZ
      else process.env.TZ = zone
    }
  })

  it('shortens a weekday for a day tab', () => {
    expect(formatWeekday('fr', 0, 'short')).toBe('dim.')
    expect(formatWeekday('en', 3, 'short')).toBe('Wed')
    expect(formatWeekday('ar', 6, 'short')).toBe('السبت')
  })
})

describe('the score formatter', () => {
  // Latin digits in every locale: the Arabic catalog writes its numbers in Latin digits, and the
  // decimal separator is the comma French and Algerian Arabic write, never the dot.
  const cases: [Locale, number, string][] = [
    ['fr', 13.5, '13,5'],
    ['fr', 12, '12'],
    ['fr', 9.75, '9,75'],
    ['fr', 0, '0'],
    ['fr', 20, '20'],
    ['en', 13.5, '13.5'],
    ['en', 12, '12'],
    ['en', 9.75, '9.75'],
    ['ar', 13.5, '13,5'],
    ['ar', 12, '12'],
    ['ar', 9.75, '9,75'],
    ['ar', 20, '20'],
  ]

  it.each(cases)('writes a %s score of %s as %s', (locale, score, written) => {
    expect(formatScore(locale, score)).toBe(written)
  })

  it('keeps two decimals at most', () => {
    expect(formatScore('fr', 12.345)).toBe('12,35')
    expect(formatScore('en', 10.001)).toBe('10')
  })

  it('never writes a grade with a dot in French or Arabic', () => {
    for (const locale of ['fr', 'ar'] as const) {
      for (const score of [0.5, 7.25, 10.5, 13.75, 19.99]) {
        expect(formatScore(locale, score), `${locale} ${score}`).not.toContain('.')
        expect(formatScore(locale, score), `${locale} ${score}`).toMatch(/^[0-9,]+$/)
      }
    }
  })
})
