export interface PluralRulesEnvironment {
  /** Whether the runtime already has a working `Intl.PluralRules`. */
  hasPluralRules: () => boolean
  /** Imports the polyfill and its CLDR data. Injected so web never bundles it. */
  load: () => Promise<void>
}

/**
 * Installs the plural polyfill on runtimes that lack `Intl.PluralRules` — Hermes
 * on Android as measured. The caller supplies the loader because only the mobile
 * entry point may name the polyfill package.
 */
export async function ensurePluralRules(environment: PluralRulesEnvironment): Promise<boolean> {
  if (environment.hasPluralRules()) return false
  await environment.load()
  return true
}
