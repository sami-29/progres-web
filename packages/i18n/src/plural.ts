import type { Locale } from './messages'

const rules = new Map<Locale, Intl.PluralRules>()

/**
 * The CLDR category of `count` in `locale`. A phone whose plural polyfill failed to load has no
 * `Intl.PluralRules` (apps/mobile/src/i18n/pluralRules.ts); it falls back to one and other.
 */
function category(locale: Locale, count: number): Intl.LDMLPluralRule {
  if (typeof Intl.PluralRules !== 'function') return count === 1 ? 'one' : 'other'
  let forLocale = rules.get(locale)
  if (forLocale === undefined) {
    forLocale = new Intl.PluralRules(locale)
    rules.set(locale, forLocale)
  }
  return forLocale.select(count)
}

/**
 * The catalog form of `base` that `count` takes in `locale`, by CLDR plural rules: Arabic says
 * يومان for 2, أيام for 3 to 10 and يومًا for 11 (PRODUCT.md). `forms` holds `<base>_<category>`
 * keys, and `<base>_other` answers for a category the language does not spell out. A missing form
 * shows the key, never a crash mid-render.
 */
export function pluralForm(
  locale: Locale,
  count: number,
  forms: Readonly<Record<string, unknown>>,
  base: string,
): string {
  const form = forms[`${base}_${category(locale, count)}`] ?? forms[`${base}_other`]
  return typeof form === 'string' ? form : base
}
