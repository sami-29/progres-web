/**
 * The service worker is generated from the statically built output, never hand-maintained in
 * `public/`: the precache manifest is the build's own file list, so a hashed asset can never be
 * missing from it. Two invariants matter more than anything else here (spec #25):
 *
 * - only the prerendered locale shells, hashed assets and the self-hosted fonts are precached;
 * - `/api/*` is never read from a cache, never stored, and never intercepted — no student data
 *   can end up in the service-worker cache.
 *
 * The worker also never calls `skipWaiting` by itself. A new version stays in `waiting` until
 * the page's update prompt posts `SKIP_WAITING` (the shell state in `UpdatePrompt.tsx`).
 */

/** One file the build wrote, with its bytes, so the manifest is content-addressed. */
export interface BuildEntry {
  readonly path: string
  readonly content: Uint8Array
}

export interface PrecacheManifest {
  /** Changes whenever a shell or a hashed asset changes; names the cache. */
  readonly version: string
  /** Root-relative URLs, sorted, exactly what `install` adds to the cache. */
  readonly precache: readonly string[]
}

/** Every asset Vite emits carries a content hash in its name; public files do not live here. */
const HASHED_ASSET_DIRECTORY = '_astro/'

/**
 * The self-hosted typefaces (`public/fonts/*.woff2`) keep a plain file name, so the name cannot
 * tell an updated font from the old one (#141). They are precached anyway, and the cache version
 * below is a digest of their bytes: a changed font gives a new cache name, the worker waits for
 * the update prompt like any other change, and `activate` deletes the cache with the old font.
 */
const FONT_DIRECTORY = 'fonts/'

const SOURCE_MAP = /\.map$/i

const isShell = (path: string): boolean =>
  path.endsWith('.html') && !path.startsWith(HASHED_ASSET_DIRECTORY)

const isHashedAsset = (path: string): boolean =>
  path.startsWith(HASHED_ASSET_DIRECTORY) && !SOURCE_MAP.test(path)

const isFont = (path: string): boolean =>
  path.startsWith(FONT_DIRECTORY) && path.endsWith('.woff2')

/**
 * Astro derives each island's `uid` from the component's resolved path, which is absolute, so the
 * same content built in two folders differs only in those ids. They carry no shipped content.
 */
const ISLAND_ID = /(<astro-island\b[^>]*?\suid=")[^"]*(")/g

const decoder = new TextDecoder()

const contentOf = (entry: BuildEntry): Uint8Array =>
  isShell(entry.path)
    ? new TextEncoder().encode(decoder.decode(entry.content).replace(ISLAND_ID, '$1$2'))
    : entry.content

/**
 * FNV-1a over the sorted path/content pairs. Cache versioning only needs a value that changes
 * with the build, and this keeps the generator dependency-free and runnable in a test.
 */
const digest = (entries: readonly BuildEntry[]): string => {
  let hash = 0x811c9dc5
  const feed = (bytes: Uint8Array): void => {
    for (const byte of bytes) {
      hash ^= byte
      hash = Math.imul(hash, 0x01000193) >>> 0
    }
  }
  const encoder = new TextEncoder()
  for (const entry of entries) {
    feed(encoder.encode(`${entry.path}\u0000`))
    feed(contentOf(entry))
    feed(encoder.encode('\u0000'))
  }
  return hash.toString(16).padStart(8, '0')
}

/**
 * Turns the build output into the manifest `/sw.js` is generated from. The other public files
 * (the crest, the card background, `print.css`) are deliberately not precached: they carry no
 * content hash and the page shows without them. The fonts are the exception, see `FONT_DIRECTORY`.
 */
export function collectPrecache(entries: readonly BuildEntry[]): PrecacheManifest {
  const selected = entries
    .filter((entry) => isShell(entry.path) || isHashedAsset(entry.path) || isFont(entry.path))
    .slice()
    .sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0))

  const precache = selected.map((entry) => `/${entry.path}`)
  if (!selected.some((entry) => isShell(entry.path))) {
    throw new Error('service worker: the build produced no prerendered shells to precache')
  }

  return { version: digest(selected), precache }
}

export interface ServiceWorkerSourceOptions {
  readonly version: string
  readonly precache: readonly string[]
}

/**
 * The one worker script shipped as `/sw.js`. It caches at install, never at fetch time, and it
 * answers a navigation from the precache before the network (the app opens from cache).
 */
export function serviceWorkerSource({ version, precache }: ServiceWorkerSourceOptions): string {
  const cacheName = `progres-shell-${version}`
  const manifest = JSON.stringify(precache, null, 2)

  return `// Generated from the Astro build by apps/web/src/service-worker/generate-service-worker.ts.
// Do not edit: change the generator and rebuild.
'use strict'

const CACHE_PREFIX = 'progres-shell-'
const CACHE_NAME = ${JSON.stringify(cacheName)}
const PRECACHE = ${manifest}
const SKIP_WAITING = 'SKIP_WAITING'

self.addEventListener('install', (event) => {
  // No skipWaiting() here: a new version waits until a page asks for it (UpdatePrompt.tsx).
  // 'reload' skips the browser HTTP cache: a font keeps its file name across builds, so a stale
  // HTTP-cached copy must not be stored under the new version.
  const requests = PRECACHE.map((url) => new Request(url, { cache: 'reload' }))
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(requests)))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(
        names
          .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
          .map((name) => caches.delete(name)),
      ),
    ),
  )
})

self.addEventListener('message', (event) => {
  // The only path to skipWaiting: the page asks, on opening or when the student accepts.
  if (event.data && event.data.type === SKIP_WAITING) self.skipWaiting()
})

const isApi = (pathname) => pathname === '/api' || pathname.startsWith('/api/')

const shellCandidates = (pathname) => {
  if (pathname.endsWith('/')) return [pathname + 'index.html', pathname]
  return [pathname, pathname + '/index.html', pathname + '.html']
}

const fromCache = async (pathname) => {
  const cache = await caches.open(CACHE_NAME)
  for (const candidate of shellCandidates(pathname)) {
    const hit = await cache.match(candidate)
    if (hit !== undefined) return hit
  }
  return undefined
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  // /api/* always goes to the network: never intercepted, never looked up, never stored.
  if (isApi(url.pathname)) return

  event.respondWith(fromCache(url.pathname).then((cached) => cached ?? fetch(request)))
})
`
}
