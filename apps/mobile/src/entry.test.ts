import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')

/**
 * Expo looks for the `main` component as soon as the entry module returns. A
 * registration deferred into a promise continuation is therefore too late, and the
 * app fails on launch with "the app entry point named `main` was not registered".
 * These assertions keep the entry synchronous, which no runtime test can reach
 * because the entry sits outside the test include pattern.
 */
describe('the entry module', () => {
  it('registers the root component while the bundle evaluates', () => {
    const entry = read('../index.ts')
    const calls = entry.match(/^registerRootComponent\(/gm) ?? []

    // Top level means column zero: a registration inside a callback would be indented,
    // and there is exactly one of them.
    expect(calls).toHaveLength(1)
  })

  it('does not wait on anything before it registers', () => {
    const entry = read('../index.ts')

    expect(entry).not.toMatch(/\.then\(/)
    expect(entry).not.toMatch(/\.finally\(/)
    expect(entry).not.toMatch(/await /)
  })

  it('holds the first render on the plural rules instead', () => {
    const app = read('./App.tsx')

    expect(app).toContain("from './i18n/pluralRules'")
    expect(app).toMatch(/pluralRulesReady\.then\(/)
    expect(app).toMatch(/status === 'restoring' \|\| !pluralsReady/)
  })
})
