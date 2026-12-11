import { LOCALES, loadCatalog, messages as catalogs, type Locale } from '@progres/i18n'
import { scriptJson } from './scriptJson'

type Catalogs = typeof catalogs

/** The inline JSON element the shell writes: the page's own catalog and nothing else. */
export const MESSAGES_ELEMENT_ID = 'progres-messages'

/** One locale's catalog as JSON that cannot end the `<script>` element holding it. */
export const catalogJson = (locale: Locale): string => scriptJson(catalogs[locale])

/**
 * One locale's catalog without the sections no island on the page can read, so a screen does not
 * carry another screen's text in its HTML. The sign-in copy ships only on the sign-in page: it is
 * the largest section nothing else reads, and every kilobyte of the catalog is in every page.
 */
export const catalogJsonWithout = (locale: Locale, omit: readonly string[]): string =>
  scriptJson(Object.fromEntries(Object.entries(catalogs[locale]).filter(([key]) => !omit.includes(key))))

const isLocale = (value: string | undefined): value is Locale =>
  LOCALES.some((locale) => locale === value)

/** The catalogs a built page carries: its own locale's, read from the shell's JSON element. */
export function readPageCatalogs(document: Document): Partial<Catalogs> {
  const element = document.getElementById(MESSAGES_ELEMENT_ID)
  const locale = element?.dataset.locale
  if (element === null || !isLocale(locale)) return {}
  return { [locale]: JSON.parse(element.textContent ?? '{}') }
}

// Both flags are build-time constants, so a browser bundle keeps only the second branch and the
// three static catalogs drop out of it.
const registry: Partial<Catalogs> =
  import.meta.env.SSR || import.meta.env.MODE === 'test' ? catalogs : readPageCatalogs(document)

/**
 * The messages every island reads. On the server and in tests it holds every catalog; in the
 * browser only the page's own locale, so a page never downloads the other two (story 22). A screen
 * that switches language loads the next catalog first with `loadMessages`.
 */
export const messages = registry as Catalogs

export const hasMessages = (locale: Locale): boolean => registry[locale] !== undefined

export async function loadMessages(locale: Locale): Promise<void> {
  if (hasMessages(locale)) return
  const catalog = await loadCatalog(locale)
  ;(registry as Record<Locale, unknown>)[locale] = catalog
}
