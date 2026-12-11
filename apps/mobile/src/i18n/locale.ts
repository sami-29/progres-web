import {
  DEFAULT_LOCALE,
  LOCALES,
  direction,
  type Direction,
  type Locale,
} from '@progres/i18n'
import type { KeyValueStore } from '@progres/hooks'

/**
 * The web app's key (`LOCALE_STORAGE_KEY` in the Profil screen), reused on the phone so the
 * student's choice is one value with one name. The spec left the key open; web chose this one.
 */
export const LOCALE_STORAGE_KEY = 'progres-locale'

const isLocale = (value: string): value is Locale =>
  (LOCALES as readonly string[]).includes(value)

/** One language per device, read before the first screen and written on each change. */
export interface LocalePreference {
  read(): Promise<Locale>
  write(locale: Locale): Promise<void>
}

export function createLocalePreference(store: KeyValueStore): LocalePreference {
  return {
    read: async () => {
      let raw: string | null
      try {
        raw = await store.getItem(LOCALE_STORAGE_KEY)
      } catch {
        // A blocked store must not stop the app from opening in its default language.
        return DEFAULT_LOCALE
      }
      return raw !== null && isLocale(raw) ? raw : DEFAULT_LOCALE
    },
    write: async (locale) => {
      try {
        await store.setItem(LOCALE_STORAGE_KEY, locale)
      } catch {
        // The switch already applied on screen; a blocked store only loses the choice.
      }
    },
  }
}

export interface LanguageState {
  readonly locale: Locale
  /** `rtl` for Arabic. React Native applies it as the root View's `direction`, at once. */
  readonly dir: Direction
}

export interface LanguageSwitch {
  state(): LanguageState
  subscribe(listener: (state: LanguageState) => void): () => void
  /** Applies the language in the same tick, then stores it for the next launch. */
  choose(locale: Locale): void
  /** Reads the stored preference once at startup. */
  load(): Promise<void>
}

const stateOf = (locale: Locale): LanguageState => ({ locale, dir: direction(locale) })

/**
 * The one language value the whole phone reads. Text and direction change synchronously —
 * no reload and no restart — and `I18nManager.forceRTL` is deliberately not used: it needs a
 * restart on React Native, so the root View carries `direction` instead.
 */
export function createLanguageSwitch(options: {
  readonly preference: LocalePreference
  readonly initial?: Locale
  readonly onChange?: (state: LanguageState) => void
}): LanguageSwitch {
  let state = stateOf(options.initial ?? DEFAULT_LOCALE)
  const listeners = new Set<(state: LanguageState) => void>()

  const set = (next: Locale): void => {
    const value = stateOf(next)
    if (value.locale === state.locale) return
    state = value
    options.onChange?.(value)
    for (const listener of [...listeners]) listener(value)
  }

  return {
    state: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    choose: (locale) => {
      set(locale)
      void options.preference.write(locale)
    },
    load: async () => {
      set(await options.preference.read())
    },
  }
}
