import type { LocalizedText } from '@progres/client'
import { moduleHue } from '@progres/hooks/grades'
import { pickLocalized, type Locale } from '@progres/i18n'

/** MESRS ends some module labels with a dangling " -". */
const clean = (label: string | null): string | null => label?.replace(/\s*-\s*$/u, '').trim() || null

/**
 * A module's name as a screen shows it: the label in the script of the screen, else the other
 * one, without the trailing dash. Every screen that names a module names it through this.
 */
export function moduleSubject(
  module: LocalizedText | null | undefined,
  locale: Locale,
): string | null {
  return clean(pickLocalized(module, locale))
}

/** The module's colour as a CSS value, for a style that marks the module's rows. */
export function moduleColour(module: LocalizedText | null | undefined): string | null {
  const hue = moduleHue(module)
  return hue === null ? null : `var(--module-${hue})`
}
