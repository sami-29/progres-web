import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { MODULE_QUERY_KEY, SCREEN_SLUGS, href, type ScreenName } from './routes'

const WEB_SRC = fileURLToPath(new URL('.', import.meta.url))
const LOCALE_PAGES = join(WEB_SRC, 'pages', '[locale]')

/**
 * The screens whose page a ticket still owes. This list only ever shrinks: when one of those
 * merges, its test below fails until the entry is deleted, so nothing can be exempt forever.
 */
const NOT_YET_BUILT: Partial<Record<ScreenName, string>> = {
  twoFactor:
    '#45 (capture the two-factor token rotation, ready-for-human) still gates #46, which lands /{locale}/deux-facteurs per ADR 0003; drop this entry when its page merges',
}

/** `/fr/emploi-du-temps` is `<locale>/<slug>`: one page file per slug, `index` for Accueil. */
const pagePath = (slug: string): string =>
  join(LOCALE_PAGES, slug === '' ? 'index.astro' : `${slug}.astro`)

const screens = Object.keys(SCREEN_SLUGS) as ScreenName[]
const exempt = new Set(Object.keys(NOT_YET_BUILT))

/** Every hand-written web source file, excluding the tests that spell the expected paths out. */
const sourcesIn = (directory: string): string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return sourcesIn(path)
    if (entry.name.includes('.test.')) return []
    if (!['.ts', '.tsx', '.astro'].some((extension) => entry.name.endsWith(extension))) return []
    return [path]
  })

/** A template literal that builds a path from a locale: the shape a screen must never write. */
const LOCALE_PREFIX_WRITTEN_BY_HAND = /\$\{[^}\n]*locale[^}\n]*\}\//

describe('the route table', () => {
  it('prerenders one .astro page per screen, except the pages a ticket still owes', () => {
    for (const screen of screens) {
      const path = pagePath(SCREEN_SLUGS[screen])
      if (exempt.has(screen)) {
        expect(
          existsSync(path),
          `${screen}'s page exists now: ${NOT_YET_BUILT[screen] ?? 'drop the exemption'}`,
        ).toBe(false)
      } else {
        expect(existsSync(path), `${screen} has no page at ${path}`).toBe(true)
      }
    }
  })

  it('builds every href from the slug, in each locale', () => {
    expect(href('fr', 'home')).toBe('/fr/')
    expect(href('fr', 'timetable')).toBe('/fr/emploi-du-temps')
    expect(href('ar', 'examSchedule')).toBe('/ar/planning-examens')
    expect(href('en', 'situation')).toBe('/en/situation-administrative')
  })

  it('puts the grade-detail module in the query of a static route', () => {
    expect(SCREEN_SLUGS.gradeDetail).toBe('notes-detail')
    expect(href('fr', 'gradeDetail', { module: '12' })).toBe('/fr/notes-detail?module=12')
    expect(href('ar', 'gradeDetail', { module: 'cc-1' })).toBe('/ar/notes-detail?module=cc-1')
    expect(href('en', 'gradeDetail', { module: 'a b&c' })).toBe('/en/notes-detail?module=a+b%26c')
  })

  it('names the module query key once, and href writes it', () => {
    expect(MODULE_QUERY_KEY).toBe('module')
    expect(href('fr', 'gradeDetail', { module: '12' })).toContain(`?${MODULE_QUERY_KEY}=12`)
  })

  it('names one slug per screen, with no leading slash and no duplicate', () => {
    const slugs = screens.map((screen) => SCREEN_SLUGS[screen])
    expect(slugs.every((slug) => slug === '' || !slug.startsWith('/'))).toBe(true)
    expect(new Set(slugs).size).toBe(slugs.length)
  })

  it('writes the locale prefix in this file alone, so a screen can never invent a route', () => {
    const handWritten = sourcesIn(WEB_SRC)
      .filter((path) => !path.endsWith(join('src', 'routes.ts')))
      .filter((path) => LOCALE_PREFIX_WRITTEN_BY_HAND.test(readFileSync(path, 'utf8')))
      .map((path) => path.slice(WEB_SRC.length))

    expect(handWritten).toEqual([])
  })
})
