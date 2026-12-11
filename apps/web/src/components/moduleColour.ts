import type { LocalizedText } from '@progres/client'
import { subjectKey } from '@progres/hooks/grades'
import { pickLocalized, type Locale } from '@progres/i18n'

/**
 * How many hues the module colour key spreads modules across. The theme defines one token per hue,
 * `--module-1` to `--module-6`, in light and dark (`theme.test` holds the two in step).
 */
export const MODULE_HUES = 6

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

/**
 * A module's identity, the same on every screen and in every locale: its French subject (else its
 * Arabic one) as `subjectKey` normalises it, since one module reaches Notes, Emploi du temps and
 * Planning examens with differently typed labels.
 */
export function moduleKey(module: LocalizedText | null | undefined): string | null {
  if (module === null || module === undefined) return null
  return subjectKey(module.fr) ?? subjectKey(module.ar)
}

/** FNV-1a over the key's UTF-16 units: deterministic across loads and engines, and well spread. */
const hash = (key: string): number => {
  let value = 0x811c9dc5
  for (let index = 0; index < key.length; index += 1) {
    value ^= key.charCodeAt(index)
    value = Math.imul(value, 0x01000193)
  }
  return value >>> 0
}

/** The module's hue in the fixed palette, 1 to `MODULE_HUES`, or `null` for a module with no name. */
export function moduleHue(module: LocalizedText | null | undefined): number | null {
  const key = moduleKey(module)
  return key === null ? null : (hash(key) % MODULE_HUES) + 1
}

/** The module's colour as a CSS value, for a style that marks the module's rows. */
export function moduleColour(module: LocalizedText | null | undefined): string | null {
  const hue = moduleHue(module)
  return hue === null ? null : `var(--module-${hue})`
}
