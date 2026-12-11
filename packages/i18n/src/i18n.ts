import './types'
import i18next, { type i18n } from 'i18next'
import { DEFAULT_LOCALE, LOCALES, messages, type Locale } from './messages'

export type Translator = i18n

/**
 * One i18next translator for a locale. It lives behind `@progres/i18n/i18next`, not the
 * package root, so the web islands that import the root never bundle i18next (#86).
 */
export async function createI18n(locale: Locale = DEFAULT_LOCALE): Promise<Translator> {
  const instance = i18next.createInstance()
  await instance.init({
    lng: locale,
    fallbackLng: DEFAULT_LOCALE,
    supportedLngs: [...LOCALES],
    resources: {
      ar: { translation: messages.ar },
      en: { translation: messages.en },
      fr: { translation: messages.fr },
    },
    interpolation: { escapeValue: false },
    initAsync: false,
  })
  return instance
}
