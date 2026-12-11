import { type Locale } from './messages'

export type Direction = 'ltr' | 'rtl'

const RTL_LOCALES: ReadonlySet<Locale> = new Set(['ar'])

export function direction(locale: Locale): Direction {
  return RTL_LOCALES.has(locale) ? 'rtl' : 'ltr'
}

/**
 * The `lang` and `dir` attributes of the document for a locale. Pure so the web
 * shell can prerender them and mobile can pick its own direction handling.
 */
export function documentAttributes(locale: Locale): { lang: Locale; dir: Direction } {
  return { lang: locale, dir: direction(locale) }
}
