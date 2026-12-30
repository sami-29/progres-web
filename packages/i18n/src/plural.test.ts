import { afterEach, describe, expect, it, vi } from 'vitest'
import { messages } from './messages'
import { pluralForm } from './plural'

const days = (locale: 'ar' | 'fr' | 'en', count: number) =>
  pluralForm(locale, count, messages[locale].accueil.schedule, 'days')

describe('pluralForm', () => {
  it('picks the CLDR form the count needs, so Arabic counts read right', () => {
    expect([1, 2, 3, 10, 11, 100].map((count) => days('ar', count))).toEqual([
      'يوم',
      'يومان',
      'أيام',
      'أيام',
      'يومًا',
      'يوم',
    ])
    expect([1, 2].map((count) => days('fr', count))).toEqual(['jour', 'jours'])
    expect([1, 2].map((count) => days('en', count))).toEqual(['day', 'days'])
  })

  it('falls back to the other form when a language has no key for the category', () => {
    expect(pluralForm('ar', 2, { days_other: 'أيام' }, 'days')).toBe('أيام')
  })

  afterEach(() => vi.unstubAllGlobals())

  it('still names the unit when the runtime has no plural rules, as on a phone whose polyfill failed', () => {
    vi.stubGlobal('Intl', { ...Intl, PluralRules: undefined })
    expect([1, 2, 11].map((count) => days('ar', count))).toEqual(['يوم', 'يوم', 'يوم'])
    expect([1, 2].map((count) => days('fr', count))).toEqual(['jour', 'jours'])
  })

  it('answers with the key itself rather than throwing when the catalog lacks the form', () => {
    expect(pluralForm('fr', 2, {}, 'days')).toBe('days')
  })
})
