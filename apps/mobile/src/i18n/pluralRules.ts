import { ensurePluralRules } from '@progres/i18n'

/**
 * The only place the plural polyfill is named. Hermes on the measured Android
 * build exposes `Intl` but no `Intl.PluralRules`, so the CLDR data ships with
 * the app and is loaded only when it is missing. The web build never sees this.
 */
export function loadPluralRules(): Promise<boolean> {
  return ensurePluralRules({
    hasPluralRules: () => typeof Intl.PluralRules === 'function',
    load: async () => {
      await import('@formatjs/intl-pluralrules/polyfill.js')
      await import('@formatjs/intl-pluralrules/locale-data/ar.js')
      await import('@formatjs/intl-pluralrules/locale-data/fr.js')
      await import('@formatjs/intl-pluralrules/locale-data/en.js')
    },
  })
}

/**
 * Started as soon as the module is imported, and awaited by `App` before its first
 * render. Kept separate from `loadPluralRules` so registration never waits on it.
 */
export const pluralRulesReady: Promise<boolean> = loadPluralRules().catch((error: unknown) => {
  // Arabic counts fall back to singular/plural rather than blocking the app.
  console.warn('Plural rules unavailable', error)
  return false
})
