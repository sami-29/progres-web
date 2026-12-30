#!/usr/bin/env node
// Measures the first-load weight of the built web client from apps/web/dist/client.
//
// The build is static Astro: each page is an HTML shell whose JS is loaded by an inline
// Astro island runtime. There are no `<script src>` tags; the enter points are the
// `<astro-island component-url>` and `renderer-url` attributes. We follow those and their
// static `import ... from './x.js'` graph, plus any `<script src>` and local
// `<link rel=stylesheet>` the page has. Inline `<style>` rules are counted as CSS and removed
// from the HTML byte count so no byte is counted twice.
//
// Self-hosted fonts (`/fonts/*.woff2`) are reported on their own line and are NOT part of the
// first-load total or the budget (owner decision, #141). They are already compressed, so their
// size is the file size. The service worker precaches them, so they load once per version.
//
// Sizes are per file, compressed individually: gzip level 9, brotli at Node's zlib defaults
// (quality 11, window 22), which is also the `brotli` CLI default quality.
//
// Usage: node scripts/measure-web-weight.mjs [locale] [--check] [--json]
//   Default locale is `en` (or all of `ar`, `fr`, `en` when `--check` is passed without a locale).
// Run `pnpm --filter @progres/web build` first.

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { gzipSync, brotliCompressSync } from 'node:zlib'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'apps/web/dist/client')

export const WEB_LOCALES = ['ar', 'fr', 'en']
export const MAX_MEDIAN_BROTLI_BYTES = 48 * 1024
export const MAX_HEAVIEST_BROTLI_BYTES = 64 * 1024

const bytes = (buffer) => buffer.length
const gzip = (buffer) => bytes(gzipSync(buffer, { level: 9 }))
const brotli = (buffer) => bytes(brotliCompressSync(buffer))

const localPath = (url) => {
  if (/^https?:\/\//.test(url) || url.startsWith('//')) return null
  const path = resolve(dist, `.${url.startsWith('/') ? '' : '/'}${url}`)
  return path.startsWith(dist) && existsSync(path) ? path : null
}

/** All static imports of one built ES module, resolved to files under dist/client/_astro. */
const staticImports = (file) => {
  const source = readFileSync(file, 'utf8')
  const found = new Set()
  const patterns = [
    /\bimport\s*(?:[^"'`]*?\bfrom\s*)?["']([^"']+)["']/g,
    /\bexport\s*(?:[^"'`]*?\bfrom\s*)?["']([^"']+)["']/g,
  ]
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      const specifier = match[1]
      if (!specifier.startsWith('.')) continue
      const path = resolve(dirname(file), specifier)
      if (existsSync(path)) found.add(path)
    }
  }
  return [...found]
}

const pageFiles = (locale) => {
  const dir = join(dist, locale)
  const routes = [join(dir, 'index.html')]
  for (const entry of readdirSync(dir)) {
    const candidate = join(dir, entry, 'index.html')
    if (existsSync(candidate)) routes.push(candidate)
  }
  return routes
}

const scriptSrcs = (html) =>
  [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)].map((m) => m[1])

const islandEnterPoints = (html) => [
  ...[...html.matchAll(/<astro-island\b[^>]*\bcomponent-url=["']([^"']+)["']/gi)].map((m) => m[1]),
  ...[...html.matchAll(/<astro-island\b[^>]*\brenderer-url=["']([^"']+)["']/gi)].map((m) => m[1]),
]

const stylesheets = (html) =>
  [...html.matchAll(/<link\b[^>]*\brel=["']stylesheet["'][^>]*\bhref=["']([^"']+)["']/gi)].map(
    (m) => m[1],
  )

const modulepreloads = (html) => [
  ...[...html.matchAll(/<link\b[^>]*\brel=["']modulepreload["'][^>]*\bhref=["']([^"']+)["']/gi)].map(
    (m) => m[1],
  ),
  ...[...html.matchAll(/<link\b[^>]*\bhref=["']([^"']+)["'][^>]*\brel=["']modulepreload["']/gi)].map(
    (m) => m[1],
  ),
]

const inlineStyles = (html) => [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)]

const measurePage = (file) => {
  const html = readFileSync(file, 'utf8')
  const styleBlocks = inlineStyles(html)
  const cssInlineRaw = styleBlocks.reduce((total, m) => total + Buffer.byteLength(m[1]), 0)
  const htmlWithoutCss = html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')

  const jsFiles = new Set()
  const cssFiles = new Set()
  const remoteCss = []
  for (const url of [...scriptSrcs(html), ...islandEnterPoints(html), ...modulepreloads(html)]) {
    const path = localPath(url)
    if (path !== null) jsFiles.add(path)
  }
  for (const url of stylesheets(html)) {
    const path = localPath(url)
    if (path !== null) cssFiles.add(path)
    else remoteCss.push(url)
  }

  const pending = [...jsFiles]
  while (pending.length > 0) {
    const current = pending.pop()
    for (const next of staticImports(current)) {
      if (!jsFiles.has(next)) {
        jsFiles.add(next)
        pending.push(next)
      }
    }
  }

  const sum = (files, compress) =>
    [...files].reduce((total, path) => total + compress(readFileSync(path)), 0)
  const jsRaw = sum(jsFiles, bytes)
  const jsBr = sum(jsFiles, brotli)
  const jsGz = sum(jsFiles, gzip)
  const cssRaw = cssInlineRaw + sum(cssFiles, bytes)
  const cssBr = brotli(Buffer.from(styleBlocks.map((m) => m[1]).join(''))) + sum(cssFiles, brotli)
  const cssGz = gzip(Buffer.from(styleBlocks.map((m) => m[1]).join(''))) + sum(cssFiles, gzip)
  // An image is part of a page when its file name appears in the HTML, the inline CSS, a local
  // stylesheet, or any JS chunk the page loads (the card background is referenced from a chunk).
  const imageFiles = readdirSync(dist).filter((name) => /\.(jpe?g|png|webp|avif)$/i.test(name))
  const text = [
    html,
    ...styleBlocks.map((block) => block[1]),
    ...[...cssFiles].map((path) => readFileSync(path, 'utf8')),
    ...[...jsFiles].map((path) => readFileSync(path, 'utf8')),
  ].join('\n')
  const images = imageFiles.filter((name) => text.includes(name))
  const imageRaw = images.reduce((total, name) => total + statSync(join(dist, name)).size, 0)

  // A font is part of a page when `/fonts/<file>` appears in the HTML (a preload), the inline CSS
  // or a local stylesheet (the @font-face rules). Reported apart: see the header comment.
  const fontDir = join(dist, 'fonts')
  const fontFiles = existsSync(fontDir)
    ? readdirSync(fontDir).filter((name) => /\.woff2?$/i.test(name))
    : []
  const fonts = fontFiles.filter((name) => text.includes(`/fonts/${name}`))
  const fontSize = (names) => names.reduce((total, name) => total + statSync(join(fontDir, name)).size, 0)
  const fontRaw = fontSize(fonts)
  // Only the preloaded face is certain to download; the others load when the page has glyphs in
  // their `unicode-range`.
  const preloadedFonts = fonts.filter((name) =>
    [...html.matchAll(/<link\b[^>]*\brel=["']preload["'][^>]*\bhref=["']([^"']+)["']/gi)].some(
      (m) => m[1] === `/fonts/${name}`,
    ),
  )

  const htmlRaw = Buffer.byteLength(htmlWithoutCss)
  const htmlBr = brotli(Buffer.from(htmlWithoutCss))
  const htmlGz = gzip(Buffer.from(htmlWithoutCss))

  return {
    page: '/' + relative(dist, file).split('\\').join('/'),
    requests: 1 + jsFiles.size + cssFiles.size,
    jsRaw,
    jsBr,
    jsGz,
    cssRaw,
    cssBr,
    cssGz,
    htmlRaw,
    htmlBr,
    htmlGz,
    firstLoadRaw: jsRaw + cssRaw + htmlRaw,
    firstLoadBr: jsBr + cssBr + htmlBr,
    firstLoadGz: jsGz + cssGz + htmlGz,
    imageRaw,
    images,
    fontRaw,
    fonts,
    fontPreloadRaw: fontSize(preloadedFonts),
    fontPreloaded: preloadedFonts,
    jsFiles: [...jsFiles].map((path) => relative(dist, path).split('\\').join('/')).sort(),
    cssFiles: [...cssFiles].map((path) => relative(dist, path).split('\\').join('/')).sort(),
    remoteCss,
  }
}

const kib = (n) => (n / 1024).toFixed(1)
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

export const measureLocale = (locale) => {
  const pages = pageFiles(locale).map(measurePage).sort((a, b) => a.firstLoadBr - b.firstLoadBr)
  const heaviest = pages[pages.length - 1]
  const lightest = pages[0]
  const medianFirstLoadBr = median(pages.map((page) => page.firstLoadBr))
  const medianEntry = pages.find((page) => page.firstLoadBr === medianFirstLoadBr)
  return {
    locale,
    pageCount: pages.length,
    pages,
    medianFirstLoadBr,
    medianPage: medianEntry?.page ?? null,
    medianEntry,
    heaviestFirstLoadBr: heaviest.firstLoadBr,
    heaviestPage: heaviest.page,
    heaviest,
    lightest,
  }
}

export const budgetFailures = (report) => {
  const failures = []
  if (report.medianFirstLoadBr > MAX_MEDIAN_BROTLI_BYTES) {
    failures.push(
      `${report.locale} median first load ${report.medianFirstLoadBr} B (${kib(report.medianFirstLoadBr)} KiB) exceeds ${MAX_MEDIAN_BROTLI_BYTES} B (${kib(MAX_MEDIAN_BROTLI_BYTES)} KiB) (#86)`,
    )
  }
  if (report.heaviestFirstLoadBr > MAX_HEAVIEST_BROTLI_BYTES) {
    failures.push(
      `${report.locale} heaviest page ${report.heaviestPage} ${report.heaviestFirstLoadBr} B (${kib(report.heaviestFirstLoadBr)} KiB) exceeds ${MAX_HEAVIEST_BROTLI_BYTES} B (${kib(MAX_HEAVIEST_BROTLI_BYTES)} KiB) (#86)`,
    )
  }
  return failures
}

const printReport = (report) => {
  const { locale, pages, medianFirstLoadBr, medianEntry, heaviest, lightest } = report
  console.log(`web first load from apps/web/dist/client, locale=${locale}, ${pages.length} pages`)
  console.log(
    'page                         req  JS raw    JS br   JS gz  CSS br  HTML br  first br  first gz',
  )
  for (const page of pages) {
    console.log(
      [
        page.page.padEnd(28),
        String(page.requests).padStart(3),
        kib(page.jsRaw).padStart(7),
        kib(page.jsBr).padStart(7),
        kib(page.jsGz).padStart(7),
        kib(page.cssBr).padStart(7),
        kib(page.htmlBr).padStart(7),
        kib(page.firstLoadBr).padStart(9),
        kib(page.firstLoadGz).padStart(9),
      ].join(' '),
    )
  }
  console.log('')
  console.log(
    `median first load (br): ${medianFirstLoadBr} B = ${kib(medianFirstLoadBr)} KiB (${medianEntry?.page})`,
  )
  console.log(
    `median page CSS: raw ${kib(medianEntry?.cssRaw ?? 0)} KiB, br ${kib(medianEntry?.cssBr ?? 0)} KiB, gz ${kib(medianEntry?.cssGz ?? 0)} KiB`,
  )
  console.log(
    `heaviest page CSS: raw ${kib(heaviest.cssRaw)} KiB, br ${kib(heaviest.cssBr)} KiB, gz ${kib(heaviest.cssGz)} KiB`,
  )
  const breakdown = (page) =>
    `JS ${kib(page.jsRaw)} raw / ${kib(page.jsBr)} br / ${kib(page.jsGz)} gz; ` +
    `CSS ${kib(page.cssRaw)} / ${kib(page.cssBr)} / ${kib(page.cssGz)}; ` +
    `HTML ${kib(page.htmlRaw)} / ${kib(page.htmlBr)} / ${kib(page.htmlGz)}; ` +
    `first load ${kib(page.firstLoadRaw)} / ${kib(page.firstLoadBr)} / ${kib(page.firstLoadGz)} KiB`
  if (medianEntry !== undefined) console.log(`median breakdown:   ${breakdown(medianEntry)}`)
  console.log(`heaviest breakdown: ${breakdown(heaviest)}`)
  console.log(
    `heaviest: ${heaviest.page} = ${heaviest.firstLoadBr} B = ${kib(heaviest.firstLoadBr)} KiB, ${heaviest.requests} requests`,
  )
  console.log(`lightest: ${lightest.page} = ${kib(lightest.firstLoadBr)} KiB`)
  console.log('')
  console.log('images referenced by a page (not in the first-load total):')
  for (const page of pages.filter((entry) => entry.imageRaw > 0)) {
    console.log(`  ${page.page.padEnd(40)} ${kib(page.imageRaw).padStart(8)} KiB  ${page.images.join(', ')}`)
  }
  if (pages.some((page) => page.remoteCss.length > 0)) {
    console.log(
      `third-party stylesheet(s) referenced but not in dist (not counted in bytes/requests): ${[
        ...new Set(pages.flatMap((page) => page.remoteCss)),
      ].join(', ')}`,
    )
  }
  console.log('')
  console.log(
    'fonts (self-hosted, precached by the service worker, NOT in the first-load total or the budget, #141):',
  )
  const fontGroups = new Map()
  for (const page of pages.filter((entry) => entry.fontRaw > 0)) {
    const key = `${page.fonts.join(', ')} | preloaded: ${page.fontPreloaded.join(', ') || 'none'}`
    const group = fontGroups.get(key) ?? { page, count: 0 }
    group.count += 1
    fontGroups.set(key, group)
  }
  for (const { page, count } of fontGroups.values()) {
    console.log(
      `  ${count} page(s): declared ${kib(page.fontRaw)} KiB (${page.fonts.join(', ')}); preloaded ${kib(page.fontPreloadRaw)} KiB (${page.fontPreloaded.join(', ') || 'none'})`,
    )
  }
  console.log('')
  console.log('heaviest page files:')
  for (const page of pages.slice(-3)) {
    console.log(`  ${page.page}: js=${page.jsFiles.length} files ${page.jsFiles.join(', ')}`)
    console.log(`    css=${page.cssFiles.length ? page.cssFiles.join(', ') : '(inline only)'}`)
  }
}

const isCli =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href

if (isCli) {
  const args = process.argv.slice(2)
  const check = args.includes('--check')
  const json = args.includes('--json')
  const localeArgs = args.filter((arg) => !arg.startsWith('--'))
  const locales =
    localeArgs.length > 0 ? localeArgs : check ? WEB_LOCALES : ['en']

  const reports = locales.map(measureLocale)
  const failures = reports.flatMap(budgetFailures)

  if (json) {
    console.log(JSON.stringify(reports.length === 1 ? reports[0] : reports))
  } else {
    for (const report of reports) printReport(report)
  }

  if (failures.length > 0) {
    for (const failure of failures) console.error(`weight budget exceeded: ${failure}`)
    process.exit(1)
  }
}
