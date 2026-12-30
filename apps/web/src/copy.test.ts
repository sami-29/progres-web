/** @vitest-environment happy-dom */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { messages as catalogs } from '@progres/i18n'
import { afterEach, describe, expect, it } from 'vitest'
import { MESSAGES_ELEMENT_ID, catalogJsonWithout, readPageCatalogs, unusedSections } from './copy'
import { SCREEN_SLUGS, type ScreenName } from './routes'

const embed = (locale: string, json: string): void => {
  const element = document.createElement('script')
  element.type = 'application/json'
  element.id = MESSAGES_ELEMENT_ID
  element.dataset.locale = locale
  element.textContent = json
  document.head.append(element)
}

afterEach(() => {
  document.getElementById(MESSAGES_ELEMENT_ID)?.remove()
})

describe('the page catalog', () => {
  it('serialises one locale so no message can close the script that carries it', () => {
    const json = catalogJsonWithout('fr', [])
    expect(json).not.toContain('<')
    expect(JSON.parse(json)).toEqual(catalogs.fr)
  })

  it('reads back exactly the locale the page embedded, and no other', () => {
    embed('ar', catalogJsonWithout('ar', []))
    const read = readPageCatalogs(document)
    expect(Object.keys(read)).toEqual(['ar'])
    expect(read.ar).toEqual(catalogs.ar)
  })

  it('reads nothing from a page that embedded no catalog or an unknown locale', () => {
    expect(readPageCatalogs(document)).toEqual({})
    embed('de', catalogJsonWithout('fr', []))
    expect(readPageCatalogs(document)).toEqual({})
  })
})

describe('a page catalog without the sections it cannot read', () => {
  it('leaves the sign-in copy off every page but its own, and keeps the rest', () => {
    const json = catalogJsonWithout('fr', ['signIn'])
    const parsed = JSON.parse(json) as Record<string, unknown>
    expect(parsed.signIn).toBeUndefined()
    expect(parsed.notes).toEqual(catalogs.fr.notes)
    expect(Object.keys(parsed).length).toBe(Object.keys(catalogs.fr).length - 1)
  })
})

/** The vitest root is the repository, and happy-dom leaves no `file:` URL to resolve from. */
const SRC = resolve('apps/web/src')

const sourceOf = (path: string): string | undefined =>
  ['', '.ts', '.tsx', '.astro'].map((ext) => path + ext).find((file) => /\.(ts|tsx|astro)$/.test(file) && existsSync(file))

/** The file and every local module it reaches, type-only imports apart. */
const importGraph = (entry: string, seen = new Set<string>()): Set<string> => {
  if (seen.has(entry)) return seen
  seen.add(entry)
  const source = readFileSync(entry, 'utf8')
  for (const match of source.matchAll(/(?:^import\s+(?!type\b)[^'"]*?from\s*|\bimport\(\s*)['"](\.[^'"]+)['"]/gm)) {
    const next = sourceOf(resolve(dirname(entry), match[1] ?? ''))
    if (next !== undefined) importGraph(next, seen)
  }
  return seen
}

/** The catalog sections a source names: `messages[locale].x`, or `.x` on a whole-catalog alias. */
const sectionsRead = (source: string): string[] => {
  const catalog = String.raw`messages(?:\[[^\]]+\]|\.(?:ar|fr|en)\b)`
  const found = [...source.matchAll(new RegExp(`${catalog}\\??\\.(\\w+)`, 'g'))].map((m) => m[1] ?? '')
  for (const alias of source.matchAll(new RegExp(`const (\\w+) = ${catalog}[ \\t]*$`, 'gm'))) {
    found.push(...[...source.matchAll(new RegExp(`\\b${alias[1]}\\??\\.(\\w+)`, 'g'))].map((m) => m[1] ?? ''))
  }
  return found.filter((name) => name in catalogs.fr)
}

const pageOf = (screen: ScreenName): string =>
  join(SRC, 'pages/[locale]', `${SCREEN_SLUGS[screen] === '' ? 'index' : SCREEN_SLUGS[screen]}.astro`)

/** The island a page hydrates; what only the server renders reads the whole catalog. */
const islandOf = (screen: ScreenName): string => {
  const page = pageOf(screen)
  const source = readFileSync(page, 'utf8')
  const island = source.match(/<(\w+)\s+client:/)?.[1]
  const from = source.match(new RegExp(`import \\{[^}]*\\b${island}\\b[^}]*\\} from '([^']+)'`))?.[1]
  const file = sourceOf(resolve(dirname(page), from ?? ''))
  if (file === undefined) throw new Error(`no island found for ${screen}`)
  return file
}

/** Read by a module the island reaches but never draws from. */
const NEVER_DRAWN: Partial<Record<ScreenName, readonly string[]>> = {}

describe('the sections a page ships', () => {
  // The two-factor pointer on Profil is a route with no page of its own.
  const screens = (Object.keys(SCREEN_SLUGS) as ScreenName[]).filter((screen) => existsSync(pageOf(screen)))

  it.each(screens)('cover every section the islands of %s read', (screen) => {
    const files = new Set([
      ...importGraph(islandOf(screen)),
      // The shell hydrates this one on every page.
      ...importGraph(join(SRC, 'components/UpdatePrompt.tsx')),
    ])
    const read = new Set([...files].flatMap((file) => sectionsRead(readFileSync(file, 'utf8'))))
    expect(read.size).toBeGreaterThan(0)
    expect(unusedSections(screen).filter((section) => read.has(section))).toEqual(NEVER_DRAWN[screen] ?? [])
  })

  it('leave one screen’s own words off every other page', () => {
    expect(unusedSections('transport')).toEqual(
      expect.arrayContaining(['signIn', 'timetable', 'hebergement', 'discharge', 'cartes']),
    )
    expect(unusedSections('transport')).not.toContain('transport')
    expect(unusedSections('accommodation')).not.toContain('hebergement')
    expect(unusedSections('signIn')).toEqual([])
  })
})
