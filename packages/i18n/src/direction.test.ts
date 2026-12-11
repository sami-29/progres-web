import { describe, expect, it } from 'vitest'
import { DEFAULT_LOCALE, LOCALES, documentAttributes, direction, messages } from '@progres/i18n'

describe('direction', () => {
  it('mirrors Arabic and nothing else', () => {
    expect(direction('ar')).toBe('rtl')
    expect(direction('fr')).toBe('ltr')
    expect(direction('en')).toBe('ltr')
  })

  it('gives every locale a direction', () => {
    for (const locale of LOCALES) {
      expect(['ltr', 'rtl'], locale).toContain(direction(locale))
    }
  })

  it('keeps the direction out of the message catalogue', () => {
    expect(messages[DEFAULT_LOCALE]).not.toHaveProperty('dir')
  })

  it('gives the web shell the lang and dir attributes it prerenders', () => {
    expect(documentAttributes('ar')).toEqual({ lang: 'ar', dir: 'rtl' })
    expect(documentAttributes('fr')).toEqual({ lang: 'fr', dir: 'ltr' })
    expect(documentAttributes('en')).toEqual({ lang: 'en', dir: 'ltr' })
  })
})
