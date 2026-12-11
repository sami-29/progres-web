import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { HEBERGEMENT_STATES } from './hebergement'
import { QUITUS_STATES } from './quitus'
import { RELEVE_STATES } from './releve'
import { SITUATION_STATES } from './situation'
import { TRANSPORT_STATES } from './transport'

/** The five screens this ticket ports, and the web component each one mirrors. */
const SCREENS = [
  {
    name: 'releve',
    view: 'ReleveScreen',
    states: RELEVE_STATES,
    web: 'Releve',
    constant: 'RELEVE_STATES',
  },
  {
    name: 'situation',
    view: 'SituationScreen',
    states: SITUATION_STATES,
    web: 'SituationAdministrative',
    constant: 'SITUATION_STATES',
  },
  {
    name: 'quitus',
    view: 'QuitusScreen',
    states: QUITUS_STATES,
    web: 'Quitus',
    constant: 'QUITUS_STATES',
  },
  {
    name: 'transport',
    view: 'TransportScreen',
    states: TRANSPORT_STATES,
    web: 'Transport',
    constant: 'TRANSPORT_STATES',
  },
  {
    name: 'hebergement',
    view: 'HebergementScreen',
    states: HEBERGEMENT_STATES,
    web: 'Hebergement',
    constant: 'HEBERGEMENT_STATES',
  },
] as const

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url))

/** Every file a mobile screen is built from: its data module and its view. */
const sourceOf = (screen: { readonly name: string; readonly view: string }): string =>
  [`./${screen.name}.ts`, `./${screen.view}.tsx`]
    .map((file) => {
      try {
        return readFileSync(here(file), 'utf8')
      } catch {
        return ''
      }
    })
    .join('\n')

const webSourceOf = (component: string): string =>
  readFileSync(here(`../../../web/src/components/${component}.tsx`), 'utf8')

/** The quoted entries of a `const NAME = [...] as const` declaration. */
const quotedEntries = (source: string): string[] => {
  const match = /\[([^\]]*)\]/.exec(source)
  if (match === null) return []
  return [...(match[1] ?? '').matchAll(/'([^']+)'/g)].map((entry) => entry[1] as string)
}

describe('the mobile screens and their web originals', () => {
  it('declares its web component’s state set plus the mobile-only Saved copy', () => {
    for (const screen of SCREENS) {
      const web = webSourceOf(screen.web)
      const declared = new RegExp(`const ${screen.constant} = \\[([^\\]]*)\\]`).exec(web)
      expect(declared, screen.web).not.toBeNull()
      // Saved copy exists on mobile only (ADR 0006); every other state must match the web set.
      expect(quotedEntries(declared?.[0] ?? ''), screen.name).toEqual(
        screen.states.filter((state) => state !== 'saved-copy'),
      )
      expect(screen.states, screen.name).toContain('saved-copy')
    }
  })

  it('offers no print or export control, because mobile has neither', () => {
    for (const screen of SCREENS) {
      const source = sourceOf(screen)
      expect(source.length, screen.name).toBeGreaterThan(0)
      expect(source, screen.name).not.toMatch(/\.print\b/)
      expect(source, screen.name).not.toMatch(/\bwindow\./)
      expect(source, screen.name).not.toMatch(/\bShare\b/)
      expect(source, screen.name).not.toMatch(/expo-print|expo-sharing/)
    }
  })

  it('keeps every write off these screens: they are read-only on both platforms', () => {
    for (const screen of SCREENS) {
      const source = sourceOf(screen)
      expect(source, screen.name).not.toMatch(/method: 'POST'/)
      expect(source, screen.name).not.toMatch(/acceptTerms\(|endSession\(|renewal\s*\(/)
    }
  })
})
