import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ROOT = fileURLToPath(new URL('../../../', import.meta.url))
const POLYFILL = ['@formatjs', 'intl-pluralrules'].join('/')
const SOURCE = /\.(ts|tsx|astro|json)$/

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return sourceFiles(path)
    if (!SOURCE.test(entry.name) || entry.name.endsWith('.test.ts')) return []
    return [path]
  })
}

function filesNamingPolyfill(directory: string): string[] {
  return sourceFiles(directory).filter((path) => readFileSync(path, 'utf8').includes(POLYFILL))
}

function dependencies(manifest: string): string[] {
  const json = JSON.parse(readFileSync(join(ROOT, manifest), 'utf8'))
  return Object.keys({ ...json.dependencies, ...json.devDependencies })
}

describe('plural polyfill bundling', () => {
  it('is named by the mobile app and by nothing the web app imports', () => {
    expect(filesNamingPolyfill(join(ROOT, 'apps/mobile/src'))).not.toEqual([])
    expect(filesNamingPolyfill(join(ROOT, 'packages/i18n/src'))).toEqual([])
    expect(filesNamingPolyfill(join(ROOT, 'apps/web/src'))).toEqual([])
  })

  it('is a dependency of the mobile app only', () => {
    expect(dependencies('apps/mobile/package.json')).toContain(POLYFILL)
    expect(dependencies('packages/i18n/package.json')).not.toContain(POLYFILL)
    expect(dependencies('apps/web/package.json')).not.toContain(POLYFILL)
  })
})
