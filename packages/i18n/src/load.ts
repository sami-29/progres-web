import type { Locale, Messages } from './messages'

/**
 * One locale's catalog as its own download. A page ships only its locale's messages; a screen
 * that switches language fetches the next catalog through this, never all three up front.
 */
const loaders: { readonly [L in Locale]: () => Promise<{ readonly default: Messages }> } = {
  ar: () => import('./locales/ar.json'),
  en: () => import('./locales/en.json'),
  fr: () => import('./locales/fr.json'),
}

export async function loadCatalog(locale: Locale): Promise<Messages> {
  return (await loaders[locale]()).default
}
