import { DEFAULT_LOCALE, messages } from '@progres/i18n'
import { describe, expect, it, vi } from 'vitest'
import { memoryStore } from '../test/fixtures'
import {
  LOCALE_STORAGE_KEY,
  createLanguageSwitch,
  createLocalePreference,
} from './locale'

describe('language switch', () => {
  it('starts on French and reads the stored preference on launch', async () => {
    const store = memoryStore()
    const preference = createLocalePreference(store)
    const language = createLanguageSwitch({ preference })

    expect(language.state()).toEqual({ locale: DEFAULT_LOCALE, dir: 'ltr' })

    await preference.write('ar')
    await language.load()

    expect(language.state()).toEqual({ locale: 'ar', dir: 'rtl' })
    expect(store.entries.get(LOCALE_STORAGE_KEY)).toBe('ar')
  })

  it('applies Arabic at once: dir rtl and the Arabic catalogue, with no reload', () => {
    const language = createLanguageSwitch({
      preference: createLocalePreference(memoryStore()),
    })
    const seen: string[] = []
    language.subscribe((state) => {
      seen.push(`${state.locale}:${state.dir}:${messages[state.locale].profil.title}`)
    })

    language.choose('ar')

    // Read synchronously: nothing waits for a store round-trip or an app restart.
    expect(language.state()).toEqual({ locale: 'ar', dir: 'rtl' })
    expect(seen.at(-1)).toBe(`ar:rtl:${messages.ar.profil.title}`)
    expect(seen.at(-1)).not.toBe(`fr:ltr:${messages.fr.profil.title}`)
    expect(seen.at(-1)).not.toBe(messages[DEFAULT_LOCALE].profil.title)
  })

  it('keeps Arabic letters left-to-right and French left to right', () => {
    const language = createLanguageSwitch({
      preference: createLocalePreference(memoryStore()),
    })

    language.choose('ar')
    expect(language.state().dir).toBe('rtl')

    language.choose('fr')
    expect(language.state()).toEqual({ locale: 'fr', dir: 'ltr' })

    language.choose('en')
    expect(language.state()).toEqual({ locale: 'en', dir: 'ltr' })
  })

  it('persists each choice for the next launch, including back to French', async () => {
    const store = memoryStore()
    const preference = createLocalePreference(store)
    const language = createLanguageSwitch({ preference })

    language.choose('ar')
    await vi.waitFor(() => expect(store.entries.get(LOCALE_STORAGE_KEY)).toBe('ar'))

    language.choose('fr')
    await vi.waitFor(() => expect(store.entries.get(LOCALE_STORAGE_KEY)).toBe('fr'))

    const relaunch = createLanguageSwitch({ preference })
    await relaunch.load()
    expect(relaunch.state().locale).toBe('fr')
  })

  it('falls back to French for a stored value that is not a locale', async () => {
    const store = memoryStore()
    store.entries.set(LOCALE_STORAGE_KEY, 'de')
    const language = createLanguageSwitch({
      preference: createLocalePreference(store),
    })

    await language.load()

    expect(language.state()).toEqual({ locale: DEFAULT_LOCALE, dir: 'ltr' })
  })
})
