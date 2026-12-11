import ar from './locales/ar.json'
import en from './locales/en.json'
import fr from './locales/fr.json'

/** The one message catalog, in the v4 JSON plural format (i18next). */
export const messages = { ar, en, fr } as const

export const LOCALES = ['ar', 'fr', 'en'] as const

export type Locale = (typeof LOCALES)[number]

export const DEFAULT_LOCALE: Locale = 'fr'

export type Messages = (typeof messages)[Locale]
