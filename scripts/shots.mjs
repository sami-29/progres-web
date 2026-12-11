#!/usr/bin/env node
// Captures the prerendered web screens at the three widths the design pass reviews, so a
// visual check reads what the shell actually paints instead of trusting the CSS.
// It sees only what a visitor with no session sees; for the signed-in screens use
// scripts/capture-screens.mjs, which mocks the API.
//
// It starts nothing. Point it at a server already running:
//   PROGRES_DEV_ORIGINS=1 PORT=4321 node apps/web/dist/server/entry.mjs
//   node scripts/shots.mjs fr connexion cgu '' cartes
//
// Usage: node scripts/shots.mjs [locale] [slug ...]
//   locale    two- or three-letter language tag; default `fr`.
//   slug      a route under /{locale}/; `''` is the locale's own home page and writes
//             `<locale>--<width>.png`. A leading or trailing `/` is ignored.
//             Default: `''` (the home page).
// Env:
//   SHOTS_BASE_URL  default http://localhost:4321
//   SHOTS_DIR       default /tmp/shots
//   SHOTS_CHROME    default the first of google-chrome, chromium, chromium-browser on PATH
//   SHOTS_SETTLE_MS default 0: a virtual time budget, in ms, for a page that needs its island to
//                   settle. It is off by default because `--virtual-time-budget` is one of the two
//                   ways a launch hangs on this machine (the other is `--mute-audio`, which is why
//                   that flag is not in the list below). Above 0 the shot is the page after
//                   hydration, which for a screen with no session is the /connexion redirect.
//
// Writes <dir>/<locale>-<slug>-<width>.png at 360x800, 768x1024 and 1280x900, prints every path
// it wrote, and exits non-zero on the first page that does not answer 2xx. A capture that Chrome
// does not finish inside its bound prints `SKIP <route> <width>` and the run goes on: a hung
// browser is a missing picture, not a failed page. No dependency: node:fetch, node:child_process
// and the installed Chrome.

import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const WIDTHS = [
  { width: 360, height: 800 },
  { width: 768, height: 1024 },
  { width: 1280, height: 900 },
]

const CHROME_CANDIDATES = ['google-chrome', 'chromium', 'chromium-browser']

const baseUrl = (process.env.SHOTS_BASE_URL ?? 'http://localhost:4321').replace(/\/+$/, '')
const outDir = process.env.SHOTS_DIR ?? '/tmp/shots'
const settleMs = Number(process.env.SHOTS_SETTLE_MS ?? '0')
/** Hard bound on one browser: Chrome's screenshot has hung on this machine under load. */
const CHROME_TIMEOUT_MS = 30_000

const fail = (message) => {
  console.error(`shots: ${message}`)
  process.exit(1)
}

const args = process.argv.slice(2)
const locale = args[0] ?? 'fr'
const slugs = args.length > 1 ? args.slice(1) : ['']

// The locale lands in both a URL path and a filename; anything but a language tag is a mistake.
if (!/^[a-z]{2,3}(?:-[A-Za-z0-9]+)*$/.test(locale)) fail(`not a locale: ${locale}`)
if (Number.isNaN(settleMs) || settleMs < 0) fail(`not a settle budget: ${settleMs}`)

/** A slug is a route segment list, never a path that can leave the route or the output dir. */
const cleanSlug = (slug) => {
  const trimmed = slug.replace(/^\/+|\/+$/g, '')
  if (trimmed.split('/').some((segment) => segment === '..')) fail(`not a route slug: ${slug}`)
  if (trimmed.includes('\\')) fail(`not a route slug: ${slug}`)
  return trimmed
}

const routeOf = (slug) => `${baseUrl}/${locale}/${slug === '' ? '' : slug}`

const shotPath = (slug, width) => join(outDir, `${locale}-${slug}-${width}.png`)

/**
 * The page must answer 2xx before Chrome is spent on it; a 404 is not a screenshot. The retry is
 * for the socket, not the answer: a headless run leaves the server tearing down aborted service
 * worker requests, and a connect refused in that moment is not a page that answered 4xx.
 */
const requireOk = async (url) => {
  let lastError = null
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (attempt > 0) await new Promise((done) => setTimeout(done, 200 * attempt))
    let response
    try {
      response = await fetch(url)
    } catch (error) {
      lastError = error
      continue
    }
    if (!response.ok) fail(`${url} answered ${response.status}`)
    return
  }
  const cause = lastError?.cause?.message ?? lastError?.message ?? 'unknown error'
  fail(`${url} is unreachable (${cause})`)
}

const chrome = () => {
  const candidates = process.env.SHOTS_CHROME === undefined
    ? CHROME_CANDIDATES
    : [process.env.SHOTS_CHROME]
  for (const candidate of candidates) {
    const probe = spawnSync(candidate, ['--version'], { encoding: 'utf8' })
    if (probe.status === 0) return candidate
  }
  fail(`no Chrome found (tried ${candidates.join(', ')}); set SHOTS_CHROME`)
}

/**
 * One capture, bounded. `--headless=new` is the current spelling; a build that does not know it
 * falls back to the older `--headless`, which takes the same screenshot flag. Each capture gets
 * its own profile directory, because a reused one leaves a `SingletonLock` that makes the next
 * launch abort with exit 0 and no file, which would read as a silent blank shot.
 *
 * Returns the byte size, or `null` when the shot is to be skipped: a timed-out browser is not
 * retried with the other headless spelling, because the flag is not what hung.
 */
const capture = (binary, path, { width, height }, url) => {
  // A file left by an earlier run would read as this run's capture, so the slot starts empty.
  rmSync(path, { force: true })
  for (const headless of ['--headless=new', '--headless']) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const profile = mkdtempSync(join(tmpdir(), 'progres-shots-'))
      try {
        const run = spawnSync(
          binary,
          [
            headless,
            '--disable-gpu',
            '--no-sandbox',
            '--hide-scrollbars',
            '--force-device-scale-factor=1',
            // The documented headless set: no background fetch, no sync, no first-run work, and
            // no on-device model download — the last two hang a launch on this machine.
            '--no-first-run',
            '--no-default-browser-check',
            '--disable-extensions',
            '--disable-default-apps',
            '--disable-background-networking',
            '--disable-component-update',
            '--disable-sync',
            '--disable-client-side-phishing-detection',
            '--disable-features=OptimizationGuideModelDownloading,OptimizationHints',
            '--metrics-recording-only',
            // The bound inside the page, and the bound on the process (below): either one ends it.
            '--timeout=15000',
            ...(settleMs > 0 ? [`--virtual-time-budget=${settleMs}`] : []),
            `--user-data-dir=${profile}`,
            `--window-size=${width},${height}`,
            `--screenshot=${path}`,
            url,
          ],
          { encoding: 'utf8', timeout: CHROME_TIMEOUT_MS, killSignal: 'SIGKILL' },
        )
        const written = (() => {
          try {
            return statSync(path).size
          } catch {
            return 0
          }
        })()
        if (written > 0) return written
        // A killed browser is a skip and is not relaunched: the flag is not what hung.
        if (run.signal !== null) {
          console.log(`  killed after ${CHROME_TIMEOUT_MS}ms: ${lastLine(run.stderr)}`)
          return null
        }
        // Exit 0 with no file is the racy launch; it gets one more go before the skip.
        if (run.status === 0 && attempt === 0) continue
        if (run.status === 0) {
          console.log(`  no file written: ${lastLine(run.stderr)}`)
          return null
        }
      } finally {
        // A killed browser's children are still writing here, so a failed sweep is not the run's
        // failure: the directory is under the system temp dir and goes away with it.
        try {
          rmSync(profile, { recursive: true, force: true })
        } catch {
          // Left for the next run's sweep of /tmp.
        }
      }
      break
    }
  }
  return null
}

const lastLine = (text) =>
  (text ?? '')
    .trim()
    .split('\n')
    .filter((line) => line !== '')
    .slice(-1)
    .join(' ')

const main = async () => {
  const binary = chrome()
  const routes = slugs.map((slug) => ({ slug: cleanSlug(slug) }))
  mkdirSync(outDir, { recursive: true })
  const written = []
  const skipped = []
  for (const route of routes) {
    const url = routeOf(route.slug)
    await requireOk(url)
    for (const size of WIDTHS) {
      const path = shotPath(route.slug, size.width)
      const bytes = capture(binary, path, size, url)
      if (bytes === null) {
        skipped.push(`${route.slug === '' ? 'home' : route.slug} ${size.width}`)
        console.log(`SKIP ${route.slug === '' ? 'home' : route.slug} ${size.width}`)
        continue
      }
      written.push(path)
      console.log(path)
    }
  }
  console.log(`shots: wrote ${written.length} screenshots to ${resolve(outDir)}`)
  if (skipped.length > 0) console.log(`shots: skipped ${skipped.length} (${skipped.join(', ')})`)
}

await main()
