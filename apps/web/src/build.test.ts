import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { LOCALES, documentAttributes, messages, type Locale } from '@progres/i18n'
import { Window } from 'happy-dom'
import { describe, expect, it } from 'vitest'
import { SESSION_STORAGE_KEY } from '@progres/client'
import { guideColours } from '@progres/guide-map'
import { CREST_ASSETS } from './crest'
import { SCREEN_SLUGS, href, type ScreenName } from './routes'
import { LAST_ACTIVITY_KEY } from './session/idle'
import { cartesCss, shellNavCss, printCardCss } from './styles/theme'

const REPO_ROOT = fileURLToPath(new URL('../../..', import.meta.url))
const WEIGHT_SCRIPT = join(REPO_ROOT, 'scripts', 'measure-web-weight.mjs')

const MAX_MEDIAN_BROTLI_BYTES = 48 * 1024
const MAX_HEAVIEST_BROTLI_BYTES = 64 * 1024

const pngDimensions = (file: string): { width: number; height: number } => {
  const png = readFileSync(file)
  expect(png.toString('ascii', 12, 16), file).toBe('IHDR')
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) }
}

/**
 * Tests on the built entry files: what a browser actually downloads for a page. They read
 * `apps/web/dist/client`, so they need `pnpm --filter @progres/web build` first. CI builds before
 * it tests; a local run without a build skips them, and a stale build gives stale answers.
 */
const CLIENT_DIR = fileURLToPath(new URL('../dist/client/', import.meta.url))
const built = existsSync(join(CLIENT_DIR, 'fr', 'index.html'))
if (!built && process.env.CI) throw new Error(`no web build in ${CLIENT_DIR}; build before testing`)

/** Every page the build wrote under a locale, with its locale and HTML path. */
const pages = (): readonly { readonly locale: Locale; readonly page: string; readonly html: string }[] =>
  LOCALES.flatMap((locale) => {
    const root = join(CLIENT_DIR, locale)
    const slugs = readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && existsSync(join(root, entry.name, 'index.html')))
      .map((entry) => entry.name)
    return [
      { locale, page: `${locale}/`, html: join(root, 'index.html') },
      ...slugs.map((slug) => ({ locale, page: `${locale}/${slug}`, html: join(root, slug, 'index.html') })),
    ]
  })

/** A built page as a document: no script runs and nothing is fetched. */
const parse = (html: string) =>
  new new Window().DOMParser().parseFromString(html, 'text/html')

/** What a link preview says under the title: the site is a student's own, never the ministry's. */
const DESCRIPTIONS: Record<Locale, string> = {
  ar: 'تطبيق طلابي مستقل لمنظومة بروغرس، غير تابع للوزارة.',
  fr: 'Client étudiant indépendant pour Progres, non affilié au MESRS.',
  en: 'Independent student client for Progres, not affiliated with MESRS.',
}

const ASSET = /^\/_astro\/[\w.-]+\.js$/

/** The scripts a page starts: its islands, their renderer, and any module script. */
const entryScripts = (html: string): string[] => {
  const urls = new Set<string>()
  for (const match of html.matchAll(/\s(?:component-url|renderer-url|src)="([^"]+)"/g)) {
    const url = match[1] ?? ''
    if (ASSET.test(url)) urls.add(url)
  }
  return [...urls]
}

/**
 * Every module those scripts import statically, so every byte the page downloads before it can
 * run. A dynamic `import()` is a later, separate download and is left out on purpose.
 */
const staticClosure = (entries: readonly string[]): string[] => {
  const seen = new Set<string>()
  const queue = entries.map((url) => url.slice('/_astro/'.length))
  while (queue.length > 0) {
    const file = queue.pop() ?? ''
    if (seen.has(file)) continue
    seen.add(file)
    const source = readFileSync(join(CLIENT_DIR, '_astro', file), 'utf8')
    for (const match of source.matchAll(/(?:\bfrom|\bimport)\s*["'](?:\.\/|\/_astro\/)([\w.-]+\.js)["']/g)) {
      queue.push(match[1] ?? '')
    }
  }
  return [...seen]
}

const downloaded = (html: string): string => {
  const page = readFileSync(html, 'utf8')
  const inline = [...page.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1] ?? '')
  const modules = staticClosure(entryScripts(page)).map((file) =>
    readFileSync(join(CLIENT_DIR, '_astro', file), 'utf8'),
  )
  return [...inline, ...modules].join('\n')
}

const strings = (value: unknown): string[] =>
  typeof value === 'string'
    ? [value]
    : typeof value === 'object' && value !== null
      ? Object.values(value).flatMap(strings)
      : []

/**
 * Long sentences that only one locale's catalog holds, free of characters a bundler or the HTML
 * escaper could rewrite: if any reaches a page of another locale, that catalog shipped with it.
 */
const markers = (locale: Locale): string[] => {
  const others = new Set(LOCALES.filter((other) => other !== locale).flatMap((other) => strings(messages[other])))
  return strings(messages[locale])
    .filter((text) => text.length >= 24 && !others.has(text) && !/["'\\<>&\n]/.test(text))
    .sort((a, b) => b.length - a.length)
    .slice(0, 12)
}

describe.skipIf(!built)('the built web entry files', () => {
  it.each(LOCALES)('serves the Guide Map frame on every %s page', (locale) => {
    const localized = pages().filter((entry) => entry.locale === locale)
    const slugOf = (page: string) => page.slice(locale.length + 1)
    // The second factor is a step inside Connexion, not a page of its own.
    const screens = Object.values(SCREEN_SLUGS).filter((slug) => slug !== SCREEN_SLUGS.twoFactor)
    expect(localized.map((entry) => slugOf(entry.page)).sort()).toEqual(screens.sort())

    const font = locale === 'ar' ? 'alexandria-arabic' : 'bricolage-latin'
    for (const page of localized) {
      const html = readFileSync(page.html, 'utf8')
      const document = parse(html)
      expect(document.documentElement.hasAttribute('data-world'), page.page).toBe(false)
      expect(
        document.head.querySelector('link[rel="preload"][as="font"]')?.getAttribute('href'),
        page.page,
      ).toBe(`/fonts/${font}.woff2`)
      expect(html, page.page).not.toMatch(/fonts\.(?:googleapis|gstatic)\.com|Cairo/)
      const css = [...document.head.querySelectorAll('style')].map((style) => style.textContent).join('')
      expect(css, page.page).toContain(`--land:${guideColours.light.land}`)
      expect(css, page.page).toContain(`font-family:var(--display)`)
      expect(
        document.querySelectorAll('.coast[aria-hidden="true"] svg path'),
        page.page,
      ).toHaveLength(2)
    }
  })

  it('serves the ministry crest favicon within twice its 16 px slot', () => {
    const html = readFileSync(join(CLIENT_DIR, 'en', 'cartes', 'index.html'), 'utf8')
    const icon = html.match(/<link rel="icon" href="\/([^"]+)"/)?.[1]
    expect(icon).toBeDefined()
    const dimensions = pngDimensions(join(CLIENT_DIR, icon ?? ''))
    expect(dimensions.width, JSON.stringify(dimensions)).toBeLessThanOrEqual(
      CREST_ASSETS.favicon.drawnWidth * 2,
    )
    expect(dimensions.height, JSON.stringify(dimensions)).toBeLessThanOrEqual(
      CREST_ASSETS.favicon.drawnHeight * 2,
    )
  })

  it('serves every ministry crest file within twice its drawn width and omits the unscaled original', () => {
    // The crest is drawn at 16% of the card pile's own measure, so the PNG is scaled to 2× of that.
    const cartesMaxRem = Number(
      cartesCss.match(/\.cartes-stack\s*\{[^}]*max-inline-size:\s*(\d+(?:\.\d+)?)rem/)?.[1],
    )
    const crestPct = Number(printCardCss.match(/\.print-card-logo\s*\{[^}]*width:\s*(\d+(?:\.\d+)?)%/)?.[1])
    expect(Math.floor(cartesMaxRem * 16 * (crestPct / 100))).toBe(CREST_ASSETS.card.drawnWidth)
    // The masthead wordmark draws the same file at 45px, well inside the card's drawn width.
    expect(shellNavCss).toContain('.wordmark img')

    // The unscaled 2394×2049 original must not ship in the built web output.
    expect(existsSync(join(CLIENT_DIR, 'logo.png'))).toBe(false)

    const faviconDimensions = pngDimensions(join(CLIENT_DIR, CREST_ASSETS.favicon.path))
    expect(faviconDimensions.width).toBeLessThanOrEqual(CREST_ASSETS.favicon.drawnWidth * 2)
    expect(faviconDimensions.height).toBeLessThanOrEqual(CREST_ASSETS.favicon.drawnHeight * 2)

    const cardDimensions = pngDimensions(join(CLIENT_DIR, CREST_ASSETS.card.path))
    expect(cardDimensions.width).toBeLessThanOrEqual(CREST_ASSETS.card.drawnWidth * 2)
    expect(Math.abs(cardDimensions.width / cardDimensions.height - 2394 / 2049)).toBeLessThan(0.02)

    // Every shipped PNG in dist/client must stay within the declared crest bounds.
    const shippedPngs = readdirSync(CLIENT_DIR).filter((name) => name.endsWith('.png'))
    expect(shippedPngs.sort()).toEqual([CREST_ASSETS.card.path, CREST_ASSETS.favicon.path].sort())

    // Built HTML icons and page JS closures reference the downscaled files, never /logo.png.
    for (const page of pages()) {
      const html = readFileSync(page.html, 'utf8')
      expect(html, page.page).toContain(`<link rel="icon" href="${CREST_ASSETS.favicon.href}"`)
    }
    for (const locale of LOCALES) {
      for (const route of ['index.html', join('cartes', 'index.html')]) {
        const text = downloaded(join(CLIENT_DIR, locale, route))
        // Only Cartes draws the crest now: the Student card is no longer on Accueil.
        if (route.startsWith('cartes')) {
          expect(text, `${locale}/${route}`).toContain(CREST_ASSETS.card.href)
        }
        expect(text, `${locale}/${route}`).not.toContain('/logo.png')
      }
    }
  })

  it.each(LOCALES)(
    'keeps %s within the first-load brotli budget (<= 48 KiB median, <= 64 KiB heaviest)',
    (locale) => {
      const stdout = execFileSync('node', [WEIGHT_SCRIPT, locale, '--check', '--json'], {
        cwd: REPO_ROOT,
        encoding: 'utf8',
      })
      const report = JSON.parse(stdout) as {
        readonly locale: string
        readonly medianFirstLoadBr: number
        readonly heaviestFirstLoadBr: number
      }
      expect(report.locale).toBe(locale)
      expect(report.medianFirstLoadBr).toBeLessThanOrEqual(MAX_MEDIAN_BROTLI_BYTES)
      expect(report.heaviestFirstLoadBr).toBeLessThanOrEqual(MAX_HEAVIEST_BROTLI_BYTES)
    },
  )

  it.each(LOCALES)(
    'reports the %s font bytes on their own, outside the first-load budget (#141)',
    async (locale) => {
      const { measureLocale } = (await import(pathToFileURL(WEIGHT_SCRIPT).href)) as {
        measureLocale: (locale: string) => {
          pages: readonly {
            readonly fontRaw: number
            readonly fonts: readonly string[]
            readonly fontPreloaded: readonly string[]
            readonly firstLoadRaw: number
            readonly jsRaw: number
            readonly cssRaw: number
            readonly htmlRaw: number
          }[]
        }
      }
      const face = locale === 'ar' ? 'alexandria-arabic.woff2' : 'bricolage-latin.woff2'
      for (const page of measureLocale(locale).pages) {
        expect(page.fonts).toContain(face)
        expect(page.fontPreloaded).toEqual([face])
        expect(page.fontRaw).toBe(
          page.fonts.reduce((total, name) => total + statSync(join(CLIENT_DIR, 'fonts', name)).size, 0),
        )
        expect(page.firstLoadRaw).toBe(page.jsRaw + page.cssRaw + page.htmlRaw)
      }
    },
    30_000,
  )

  it('prints the font bytes as their own line in the weight report (#141)', () => {
    const text = execFileSync('node', [WEIGHT_SCRIPT, 'en'], { cwd: REPO_ROOT, encoding: 'utf8' })

    expect(text).toMatch(/^fonts \(self-hosted.*NOT in the first-load total/m)
    expect(text).toMatch(/declared [\d.]+ KiB .*preloaded [\d.]+ KiB \(bricolage-latin\.woff2\)/)
  }, 30_000)

  it.each(LOCALES)(
    'only ships %s timetable copy inside the shell where it shows rows',
    (locale) => {
      for (const page of pages().filter((entry) => entry.locale === locale)) {
        const slug = page.page.slice(locale.length + 1)
        if (slug === SCREEN_SLUGS.signIn) continue
        const showsTimetable = slug === SCREEN_SLUGS.home || slug === SCREEN_SLUGS.timetable
        expect(
          downloaded(page.html).includes(messages[locale].timetable.weekFinished),
          page.page,
        ).toBe(showsTimetable)
      }
    },
  )

  it('ships no i18next in any client chunk; the islands read the catalog directly (#86)', () => {
    const astro = join(CLIENT_DIR, '_astro')
    const bundled = readdirSync(astro)
      .filter((name) => name.endsWith('.js'))
      .filter((name) => readFileSync(join(astro, name), 'utf8').includes('i18next'))
    expect(bundled).toEqual([])
  })

  it.each(LOCALES)('give every %s page its own messages and no other locale’s', (locale) => {
    const own = markers(locale)
    const foreign = LOCALES.filter((other) => other !== locale).flatMap((other) =>
      markers(other).map((text) => ({ other, text })),
    )
    expect(own.length).toBeGreaterThan(5)

    for (const page of pages().filter((entry) => entry.locale === locale)) {
      const text = downloaded(page.html)
      const leaked = foreign.filter(({ text: marker }) => text.includes(marker))
      expect({ page: page.page, leaked }).toEqual({ page: page.page, leaked: [] })
      expect({ page: page.page, own: own.some((marker) => text.includes(marker)) }).toEqual({
        page: page.page,
        own: true,
      })
    }
  })

  it.each(LOCALES)('keeps AccueilSchedule and its exclusive helpers out of the %s Accueil first load', (locale) => {
    const html = readFileSync(join(CLIENT_DIR, locale, 'index.html'), 'utf8')
    expect(html).not.toMatch(/rel=["']modulepreload["']/i)
    const modules = staticClosure(entryScripts(html))
    // `scheduleQueries` is not listed: Accueil's eager reads go through it so the first load and a
    // refresh share one set of keys and one freshness policy (#77 review, Standards 7).
    for (const lazyPrefix of ['AccueilSchedule', 'timetableRows', 'moduleColour', 'ModuleDot']) {
      expect(
        modules.some((file) => file.startsWith(lazyPrefix)),
        `${locale} first load should not include ${lazyPrefix}`,
      ).toBe(false)
    }
    expect(
      readdirSync(join(CLIENT_DIR, '_astro')).some((file) => file.startsWith('AccueilSchedule')),
    ).toBe(true)
  })

  it.each(LOCALES)('keep the query cache and IndexedDB out of the %s CGU gate', (locale) => {
    const html = join(CLIENT_DIR, locale, 'cgu', 'index.html')
    const page = readFileSync(html, 'utf8')
    const modules = staticClosure(entryScripts(page))
    expect(modules.some((file) => file.startsWith('Cgu'))).toBe(true)

    const text = modules.map((file) => readFileSync(join(CLIENT_DIR, '_astro', file), 'utf8')).join('\n')
    for (const marker of ['indexedDB', 'keyval-store', 'gcTime', 'refetchOnWindowFocus']) {
      expect({ marker, found: text.includes(marker) }).toEqual({ marker, found: false })
    }
  })

  it.each(LOCALES)('give every %s shell page the four destinations, the current one marked', (locale) => {
    const bar = (['home', 'timetable', 'notes', 'cards'] as const).map((name) => [
      messages[locale].destinations[name],
      href(locale, name),
    ])
    const underHome: readonly ScreenName[] = [
      'examSchedule', 'transcript', 'situation', 'discharge', 'enrollments', 'transport',
      'accommodation', 'profile',
    ]
    const currentOf: Record<string, string> = {
      '': href(locale, 'home'),
      [SCREEN_SLUGS.timetable]: href(locale, 'timetable'),
      [SCREEN_SLUGS.notes]: href(locale, 'notes'),
      [SCREEN_SLUGS.gradeDetail]: href(locale, 'notes'),
      [SCREEN_SLUGS.cards]: href(locale, 'cards'),
      ...Object.fromEntries(underHome.map((name) => [SCREEN_SLUGS[name], href(locale, 'home')])),
    }

    for (const page of pages().filter((entry) => entry.locale === locale)) {
      const slug = page.page.slice(locale.length + 1)
      const document = parse(readFileSync(page.html, 'utf8'))
      expect(
        document.querySelector('meta[name="description"]')?.getAttribute('content'),
        page.page,
      ).toBe(DESCRIPTIONS[locale])
      const masthead = document.querySelector('.masthead')
      const outsideShell = slug === SCREEN_SLUGS.signIn || slug === SCREEN_SLUGS.terms
      // Only the CGU page names the ministry under the product: the site is not the ministry's.
      expect(masthead?.textContent?.includes(messages[locale].ministry), page.page).toBe(
        slug === SCREEN_SLUGS.terms,
      )
      const links = [...document.querySelectorAll('.masthead nav a')]
      if (outsideShell) {
        expect(links, page.page).toHaveLength(0)
        continue
      }
      expect(document.querySelector('.masthead nav')?.getAttribute('aria-label')).toBe(
        messages[locale].nav.label,
      )
      expect(
        links.map((link) => [
          (link.querySelector('.nav-long') ?? link).textContent?.trim(),
          link.getAttribute('href'),
        ]),
        page.page,
      ).toEqual(bar)
      expect(
        links.map((link) => (link.querySelector('.nav-short') ?? link.querySelector('span'))?.textContent?.trim()),
        page.page,
      ).toEqual(
        (['home', 'timetable', 'notes', 'cards'] as const).map((name) =>
          name === 'timetable'
            ? messages[locale].destinations.timetableShort
            : messages[locale].destinations[name],
        ),
      )
      expect(
        links.filter((link) => link.getAttribute('aria-current') === 'page').map((link) => link.getAttribute('href')),
        page.page,
      ).toEqual([currentOf[slug]])
    }
  })

  it.each(LOCALES)('prerender the %s Accueil service rows outside its island, so no script draws them', (locale) => {
    const document = parse(readFileSync(join(CLIENT_DIR, locale, 'index.html'), 'utf8'))
    const rows = [...document.querySelectorAll('.home-services a')]
    expect(rows.map((link) => link.getAttribute('href'))).toEqual(
      ([
        'examSchedule', 'transcript', 'situation', 'discharge', 'enrollments', 'transport',
        'accommodation', 'profile',
      ] as const).map((name) => href(locale, name)),
    )
    expect(rows.filter((link) => link.closest('astro-island') !== null)).toEqual([])
    expect(
      [...document.querySelectorAll('astro-island')].map((island) => island.getAttribute('component-export')),
    ).toEqual(['Accueil', 'UpdatePrompt'])
  })

  it.each(LOCALES)('send a signed-out visitor from every protected %s page before it paints', (locale) => {
    const guard = /<script data-session-guard>([\s\S]*?)<\/script>/g
    const live = JSON.stringify({ uuid: '3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a', expiresAt: null })
    const recent = String(Date.now() - 60_000)
    const idle = String(Date.now() - 31 * 60_000)
    const runGuard = (script: string, raw: string | null, activity: string | null = null): string[] => {
      const replaced: string[] = []
      const stored: Record<string, string | null> = {
        [SESSION_STORAGE_KEY]: raw,
        [LAST_ACTIVITY_KEY]: activity,
      }
      new Function('localStorage', 'location', 'document', script)(
        { getItem: (key: string) => stored[key] ?? null },
        { replace: (target: string) => replaced.push(target) },
        { documentElement: { style: {} } },
      )
      return replaced
    }
    const { dir } = documentAttributes(locale)

    for (const page of pages().filter((entry) => entry.locale === locale)) {
      const source = readFileSync(page.html, 'utf8')
      const scripts = [...source.matchAll(guard)].map((match) => match[1] ?? '')
      expect(source, page.page).toContain(`<html lang="${locale}" dir="${dir}"`)
      if (page.page === `${locale}/connexion`) {
        expect({ page: page.page, guards: scripts.length }).toEqual({ page: page.page, guards: 0 })
        continue
      }
      expect({ page: page.page, guards: scripts.length }).toEqual({ page: page.page, guards: 1 })
      // In the head, ahead of every stylesheet and the body, so nothing protected paints first.
      const at = source.indexOf('<script data-session-guard>')
      expect(at, page.page).toBeLessThan(source.indexOf('</head>'))
      expect(at, page.page).toBeLessThan(source.indexOf('<style'))
      expect(at, page.page).toBeLessThan(source.indexOf('rel="stylesheet"'))
      const script = scripts[0] ?? ''
      expect(runGuard(script, null), page.page).toEqual([`/${locale}/connexion`])
      expect(runGuard(script, live, recent), page.page).toEqual([])
      // A live identity nobody has used for the idle limit, or with no record at all, is signed out.
      expect(runGuard(script, live, idle), page.page).toEqual([`/${locale}/connexion`])
      expect(runGuard(script, live, null), page.page).toEqual([`/${locale}/connexion`])
    }
  })
})
