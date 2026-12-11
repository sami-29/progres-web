import type { LocalizedText } from '@progres/client'
import { moduleColour } from './moduleColour'

/**
 * The module colour key's mark, set before a module's name. It is decorative, since the name
 * beside it carries the meaning, and a module with no name has none.
 */
export function ModuleDot({ module }: { readonly module: LocalizedText }) {
  const colour = moduleColour(module)
  return colour === null ? null : <span data-dot aria-hidden="true" style={{ background: colour }} />
}
