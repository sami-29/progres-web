import { describe, expect, it } from 'vitest'
import { DEFAULT_LOCALE, LOCALES, messages } from '@progres/i18n'

type Json = string | number | boolean | null | Json[] | { [key: string]: Json }

function flatten(node: Json, prefix = ''): string[] {
  if (typeof node !== 'object' || node === null || Array.isArray(node)) return [prefix]
  return Object.entries(node).flatMap(([key, value]) =>
    flatten(value, prefix === '' ? key : `${prefix}.${key}`),
  )
}

function pluralCategories(locale: string): string[] {
  return new Intl.PluralRules(locale).resolvedOptions().pluralCategories
}

/** Base key with its CLDR plural suffix removed, e.g. `grades.count_few` -> `grades.count`. */
function baseKey(key: string, locale: string): string {
  const suffix = pluralCategories(locale).find((category) => key.endsWith(`_${category}`))
  return suffix === undefined ? key : key.slice(0, -(suffix.length + 1))
}

function pluralForms(catalog: Json, locale: string): Map<string, string[]> {
  const forms = new Map<string, string[]>()
  for (const key of flatten(catalog)) {
    const suffix = pluralCategories(locale).find((category) => key.endsWith(`_${category}`))
    if (suffix === undefined) continue
    const base = key.slice(0, -(suffix.length + 1))
    forms.set(base, [...(forms.get(base) ?? []), suffix])
  }
  return forms
}

describe('catalog', () => {
  it('ships Arabic, French and English', () => {
    expect([...LOCALES].sort()).toEqual(['ar', 'en', 'fr'])
    expect(DEFAULT_LOCALE).toBe('fr')
    for (const locale of LOCALES) {
      expect(Object.keys(messages[locale]).length, locale).toBeGreaterThan(0)
    }
  })

  it('has the same keys in all three languages', () => {
    const reference = new Set(
      flatten(messages[DEFAULT_LOCALE] as Json).map((key) => baseKey(key, DEFAULT_LOCALE)),
    )
    for (const locale of LOCALES) {
      const keys = new Set(flatten(messages[locale] as Json).map((key) => baseKey(key, locale)))
      expect([...keys].sort(), locale).toEqual([...reference].sort())
    }
  })

  it('gives each plural key exactly the CLDR forms its language needs', () => {
    for (const locale of LOCALES) {
      const forms = pluralForms(messages[locale] as Json, locale)
      expect(forms.size, locale).toBeGreaterThan(0)
      for (const [base, suffixes] of forms) {
        expect([...suffixes].sort(), `${locale} ${base}`).toEqual(
          [...pluralCategories(locale)].sort(),
        )
      }
    }
  })
})
