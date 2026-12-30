import { describe, expect, it, vi } from 'vitest'
import { collectPrecache, serviceWorkerSource, type BuildEntry } from './generate-service-worker'

type Listener = (event: Record<string, unknown>) => void

interface FakeCache {
  addAll(urls: (string | Request)[]): Promise<void>
  match(input: string | { url: string }): Promise<Response | undefined>
}

interface Harness {
  /** Every `cache.addAll` call, in order. */
  readonly added: string[][]
  /** The HTTP-cache mode of each request `cache.addAll` was given. */
  readonly modes: string[]
  /** Every `caches.open` call, so a read of the cache is detectable. */
  readonly opened: string[]
  readonly network: string[]
  readonly skipWaiting: ReturnType<typeof vi.fn>
  readonly stores: Map<string, Map<string, Response>>
  dispatch(type: string, event: Record<string, unknown>): Promise<Record<string, unknown>>
  get(url: string, init?: { method?: string }): Promise<Response | undefined>
  stored(): number
}

const BASE = 'https://progres.example/sw.js'

/** Runs the generated worker in a fake service-worker global scope. */
const loadWorker = (options: { seed?: string[]; precache?: BuildEntry[] } = {}): Harness => {
  const entries = options.precache ?? [
    { path: 'fr/index.html', content: new TextEncoder().encode('fr') },
    { path: 'fr/notes/index.html', content: new TextEncoder().encode('notes') },
    { path: '_astro/main.4f9c1a2b.js', content: new TextEncoder().encode('js') },
  ]
  const { version, precache } = collectPrecache(entries)
  const source = serviceWorkerSource({ version, precache })

  const added: string[][] = []
  const modes: string[] = []
  const opened: string[] = []
  const network: string[] = []
  const stores = new Map<string, Map<string, Response>>(
    (options.seed ?? []).map((name) => [name, new Map<string, Response>()]),
  )
  const listeners = new Map<string, Listener[]>()

  const fetchImpl = vi.fn(async (input: string | { url: string }) => {
    const url = typeof input === 'string' ? input : input.url
    network.push(url)
    return new Response(`network:${url}`, { status: 200 })
  })

  const cacheFor = async (name: string): Promise<FakeCache> => {
    const store = stores.get(name) ?? new Map<string, Response>()
    stores.set(name, store)
    return {
      addAll: async (inputs) => {
        const urls = inputs.map(
          (input) => new URL(typeof input === 'string' ? input : input.url, BASE).pathname,
        )
        added.push(urls)
        modes.push(...inputs.map((input) => (typeof input === 'string' ? 'default' : input.cache)))
        for (const url of urls) store.set(new URL(url, BASE).href, await fetchImpl(url))
      },
      match: async (input) => store.get(new URL(typeof input === 'string' ? input : input.url, BASE).href),
    }
  }

  const caches = {
    open: async (name: string) => {
      opened.push(name)
      return cacheFor(name)
    },
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  }

  const skipWaiting = vi.fn()
  const scope = {
    location: new URL(BASE),
    addEventListener: (type: string, listener: Listener) => {
      listeners.set(type, [...(listeners.get(type) ?? []), listener])
    },
    skipWaiting,
  }

  // The generated worker is a plain script, exactly what ships as /sw.js.
  // A worker resolves a relative request URL against its own location; Node's `Request` does not.
  class ScopedRequest extends Request {
    constructor(input: string, init?: RequestInit) {
      super(new URL(input, BASE), init)
    }
  }
  new Function('self', 'caches', 'fetch', 'URL', 'Request', source)(
    scope,
    caches,
    fetchImpl,
    URL,
    ScopedRequest,
  )

  const dispatch = async (type: string, event: Record<string, unknown>) => {
    const waiting: Promise<unknown>[] = []
    const withWaitUntil = {
      ...event,
      waitUntil: (promise: Promise<unknown>) => waiting.push(promise),
    }
    for (const listener of listeners.get(type) ?? []) listener(withWaitUntil)
    await Promise.all(waiting)
    return withWaitUntil
  }

  const get = async (url: string, init: { method?: string } = {}) => {
    let responded: Promise<Response> | undefined
    await dispatch('fetch', {
      request: { url, method: init.method ?? 'GET' },
      respondWith: (promise: Promise<Response>) => {
        responded = promise
      },
    })
    return responded === undefined ? undefined : responded
  }

  return {
    added,
    modes,
    opened,
    network,
    skipWaiting,
    stores,
    dispatch,
    get,
    stored: () => [...stores.values()].reduce((total, store) => total + store.size, 0),
  }
}

describe('the generated service worker', () => {
  it('precaches the locale shells and hashed assets on install', async () => {
    const worker = loadWorker()
    await worker.dispatch('install', {})

    expect(worker.added).toEqual([
      ['/_astro/main.4f9c1a2b.js', '/fr/index.html', '/fr/notes/index.html'],
    ])
  })

  it('precaches the self-hosted fonts and serves them offline (#141)', async () => {
    const worker = loadWorker({
      precache: [
        { path: 'fr/index.html', content: new TextEncoder().encode('fr') },
        { path: 'fonts/bricolage-latin.woff2', content: new TextEncoder().encode('font') },
      ],
    })
    await worker.dispatch('install', {})
    worker.network.length = 0

    const font = await worker.get('https://progres.example/fonts/bricolage-latin.woff2')

    expect(worker.added[0]).toContain('/fonts/bricolage-latin.woff2')
    expect(await font?.text()).toBe('network:/fonts/bricolage-latin.woff2')
    expect(worker.network).toEqual([])
  })

  it('installs past the browser HTTP cache, so an unhashed font cannot come back stale (#141)', async () => {
    const worker = loadWorker()
    await worker.dispatch('install', {})

    expect(worker.modes.length).toBeGreaterThan(0)
    expect(new Set(worker.modes)).toEqual(new Set(['reload']))
  })

  it('does not skip waiting on install: a new version waits for the student', async () => {
    const worker = loadWorker()
    await worker.dispatch('install', {})
    await Promise.resolve()

    expect(worker.skipWaiting).not.toHaveBeenCalled()
  })

  it('skips waiting only when the page sends the update action', async () => {
    const worker = loadWorker()
    await worker.dispatch('install', {})
    await worker.dispatch('message', { data: { type: 'PING' } })
    expect(worker.skipWaiting).not.toHaveBeenCalled()

    await worker.dispatch('message', { data: { type: 'SKIP_WAITING' } })
    expect(worker.skipWaiting).toHaveBeenCalledTimes(1)
  })

  it('serves a prerecorded shell from the cache, so the app opens offline', async () => {
    const worker = loadWorker()
    await worker.dispatch('install', {})
    const networkCallsAtInstall = worker.network.length

    const response = await worker.get('https://progres.example/fr/')
    expect(response).toBeDefined()
    expect(await response!.text()).toBe('network:/fr/index.html')

    const nested = await worker.get('https://progres.example/fr/notes')
    expect(await nested!.text()).toBe('network:/fr/notes/index.html')

    // Served from the cache: no request left the worker.
    expect(worker.network.length).toBe(networkCallsAtInstall)
  })

  it('serves hashed assets from the cache', async () => {
    const worker = loadWorker()
    await worker.dispatch('install', {})
    const atInstall = worker.network.length

    const response = await worker.get('https://progres.example/_astro/main.4f9c1a2b.js')
    expect(await response!.text()).toBe('network:/_astro/main.4f9c1a2b.js')
    expect(worker.network.length).toBe(atInstall)
  })

  it('always sends /api/* to the network and never touches the cache for it', async () => {
    const worker = loadWorker()
    await worker.dispatch('install', {})
    const openedAtInstall = worker.opened.length
    const storedAtInstall = worker.stored()

    const response = await worker.get('https://progres.example/api/notes')
    expect(response).toBeUndefined() // no respondWith: the browser goes to the network
    expect(worker.opened.length).toBe(openedAtInstall)
    expect(worker.stored()).toBe(storedAtInstall)

    const post = await worker.get('https://progres.example/api/session/logout', { method: 'POST' })
    expect(post).toBeUndefined()
    expect(worker.opened.length).toBe(openedAtInstall)
  })

  it('never stores a response it fetched at runtime', async () => {
    const worker = loadWorker()
    await worker.dispatch('install', {})
    const storedAtInstall = worker.stored()

    const response = await worker.get('https://progres.example/fr/unbuilt')
    expect(await response!.text()).toBe('network:https://progres.example/fr/unbuilt')
    expect(worker.stored()).toBe(storedAtInstall)
  })

  it('leaves cross-origin requests alone', async () => {
    const worker = loadWorker()
    await worker.dispatch('install', {})
    const openedAtInstall = worker.opened.length

    const response = await worker.get('https://cdn.example/font.css')
    expect(response).toBeUndefined()
    expect(worker.opened.length).toBe(openedAtInstall)
  })

  it('drops caches from earlier versions on activate, and only those', async () => {
    const worker = loadWorker({ seed: ['progres-shell-00000000', 'unrelated-cache'] })
    await worker.dispatch('install', {})
    await worker.dispatch('activate', {})

    const names = [...worker.stores.keys()]
    expect(names.some((name) => name.startsWith('progres-shell-'))).toBe(true)
    expect(names).toContain('unrelated-cache')
    expect(names).not.toContain('progres-shell-00000000')
  })
})
