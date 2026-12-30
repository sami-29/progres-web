import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const source = (path: string): string => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')

/** One Cartes read plan (ADR 0002): both apps call `@progres/hooks`, and neither keeps its own. */
describe('both apps call the shared Cartes plan', () => {
  it.each([
    ['web', '../../../web/src/components/Cartes.tsx'],
    ['phone', './cartes.ts'],
  ])('%s Cartes reads through refreshCards and readCardsCopy, with no copy of its own', (_, path) => {
    const text = source(path)
    expect(text).toMatch(/\brefreshCards\(/u)
    expect(text).toMatch(/\breadCardsCopy\(/u)
    expect(text).not.toMatch(/\b(?:const|function) (?:refreshCopy|selectionOf|ownerOf)\b/u)
  })
})
