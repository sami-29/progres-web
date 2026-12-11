import type { APIContext } from 'astro'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as endpoint from '../pages/api/[...path]'
import { createApiRoute, forwardedClientAddress, proxyEnvFrom, proxyEnvFromProcess } from './apiRoute'

// Each test owns the process variables it sets, so the Node fallback stays deterministic.
afterEach(() => {
  vi.unstubAllEnvs()
})

const WEB_ORIGIN = 'https://progres.samibentaleb.com'
const DEV_ORIGIN = 'http://localhost:4321'

const context = (path: string, clientAddress = '203.0.113.7'): APIContext =>
  ({
    request: new Request(new URL(path, WEB_ORIGIN)),
    clientAddress,
  }) as APIContext

/** A write from a browser tab: the `Origin` header is what the proxy's CSRF check reads. */
const writeFrom = (origin: string, path = '/api/session/logout'): APIContext =>
  ({
    request: new Request(new URL(path, WEB_ORIGIN), {
      method: 'POST',
      headers: { origin },
    }),
    clientAddress: '203.0.113.7',
  }) as APIContext

/** The variable the adapter's dev server reads out of `apps/web/.dev.vars`. */
const envWithDevOrigins = async () => proxyEnvFrom({ PROGRES_DEV_ORIGINS: '1' })

describe('the deployment entry for /api/*', () => {
  it('exists as an on-demand route, so the shells stay prerendered', () => {
    expect(endpoint.prerender).toBe(false)
    expect(typeof endpoint.ALL).toBe('function')
  })

  it('delegates the incoming request and the platform client address to the proxy', async () => {
    const handler = vi.fn(async () => new Response(null, { status: 204 }))
    const route = createApiRoute(handler)
    const incoming = context('/api/infos/bac/3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a/dias')

    const response = await route(incoming)

    expect(response.status).toBe(204)
    expect(handler).toHaveBeenCalledTimes(1)
    expect(handler).toHaveBeenCalledWith(incoming.request, {}, { clientAddress: '203.0.113.7' })
  })

  it('accepts a dev-origin write when the platform environment sets PROGRES_DEV_ORIGINS', async () => {
    const route = createApiRoute(undefined, envWithDevOrigins)

    const response = await route(writeFrom(DEV_ORIGIN))

    expect(response.status).toBe(204)
  })

  it('rejects the same dev-origin write when the flag is absent', async () => {
    const route = createApiRoute(undefined, async () => ({}))

    const response = await route(writeFrom(DEV_ORIGIN))

    expect(response.status).toBe(403)
  })

  it('keeps the production origin accepted whether or not the flag is set', async () => {
    const strict = await createApiRoute(undefined, async () => ({}))(writeFrom(WEB_ORIGIN))
    const permissive = await createApiRoute(undefined, envWithDevOrigins)(writeFrom(WEB_ORIGIN))

    expect(strict.status).toBe(204)
    expect(permissive.status).toBe(204)
  })

  it('keeps the dev origin out when the Node fallback has no variables', async () => {
    vi.stubEnv('PROGRES_DEV_ORIGINS', '')
    vi.stubEnv('PROGRES_WEB_ORIGIN', '')
    const route = createApiRoute()

    const response = await route(writeFrom(DEV_ORIGIN))

    expect(response.status).toBe(403)
  })

  it('reads PROGRES_WEB_ORIGIN from process.env under the Node adapter', async () => {
    vi.stubEnv('PROGRES_WEB_ORIGIN', 'https://example.test')
    const route = createApiRoute()

    const response = await route(writeFrom('https://example.test'))

    expect(response.status).toBe(204)
  })

  it('reads PROGRES_DEV_ORIGINS from process.env under the Node adapter', async () => {
    vi.stubEnv('PROGRES_DEV_ORIGINS', '1')
    const route = createApiRoute()

    const response = await route(writeFrom(DEV_ORIGIN))

    expect(response.status).toBe(204)
  })

  it('still refuses a foreign origin when process.env sets the deployment origin', async () => {
    vi.stubEnv('PROGRES_WEB_ORIGIN', 'https://example.test')
    const route = createApiRoute()

    const response = await route(writeFrom('https://foreign.test'))

    expect(response.status).toBe(403)
  })

  it('gives each client behind the tunnel its own address from CF-Connecting-IP', async () => {
    const handler = vi.fn(async () => new Response(null, { status: 204 }))
    const route = createApiRoute(handler)
    const from = (ip: string): APIContext =>
      ({
        request: new Request(new URL('/api/session/logout', WEB_ORIGIN), {
          headers: { 'cf-connecting-ip': ip, 'x-forwarded-for': '198.51.100.9' },
        }),
        clientAddress: '127.0.0.1',
      }) as APIContext

    await route(from('203.0.113.1'))
    await route(from('203.0.113.2'))

    const seen = handler.mock.calls.map(
      (call) => (call as unknown as [Request, unknown, { clientAddress?: string }])[2].clientAddress,
    )
    expect(seen).toEqual(['203.0.113.1', '203.0.113.2'])
  })

  it('passes no client address when the adapter exposes none', async () => {
    const handler = vi.fn(async () => new Response(null, { status: 204 }))
    const incoming = context('/api/session/logout')
    Object.defineProperty(incoming, 'clientAddress', {
      get() {
        throw new Error('clientAddress is not available in this adapter')
      },
    })

    const response = await createApiRoute(handler)(incoming)

    expect(response.status).toBe(204)
    expect(handler).toHaveBeenCalledWith(incoming.request, {}, { clientAddress: undefined })
  })

  it('still answers 404 for a path outside the allowlist through the real handler', async () => {
    const route = createApiRoute()
    const response = await route(context('/api/infos/bac/3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a/unknown'))

    expect(response.status).toBe(404)
    expect(await response.text()).toBe('')
  })
})

describe('the variables the proxy is given', () => {
  it('carries the dev-origin flag through as a string', () => {
    expect(proxyEnvFrom({ PROGRES_DEV_ORIGINS: '1' })).toEqual({ PROGRES_DEV_ORIGINS: '1' })
  })

  it('drops the flag when it is missing or not a string, and carries nothing else', () => {
    expect(proxyEnvFrom(undefined)).toEqual({})
    expect(proxyEnvFrom({})).toEqual({})
    expect(proxyEnvFrom({ PROGRES_DEV_ORIGINS: true })).toEqual({})
    expect(proxyEnvFrom({ SESSION: 'kv-binding', IMAGES: 'images-binding' })).toEqual({})
  })

  it('reads only the two proxy variables out of a Node process environment', () => {
    expect(
      proxyEnvFromProcess({
        PATH: '/usr/local/bin',
        HOME: '/home/owner',
        CLOUDFLARE_API_TOKEN: 'secret',
        PROGRES_WEB_ORIGIN: 'https://example.test',
        PROGRES_DEV_ORIGINS: '1',
      }),
    ).toEqual({ PROGRES_WEB_ORIGIN: 'https://example.test', PROGRES_DEV_ORIGINS: '1' })
    expect(proxyEnvFromProcess({ PATH: '/usr/local/bin', PROGRES_DEV_ORIGINS: '1' })).toEqual({
      PROGRES_DEV_ORIGINS: '1',
    })
    expect(proxyEnvFromProcess(undefined)).toEqual({})
  })
})

describe('the client address behind the tunnel', () => {
  it('takes CF-Connecting-IP only when the socket peer is loopback', () => {
    expect(forwardedClientAddress('127.0.0.1', '203.0.113.1')).toBe('203.0.113.1')
    expect(forwardedClientAddress('::1', '2001:db8::1')).toBe('2001:db8::1')
    expect(forwardedClientAddress('::ffff:127.0.0.1', '203.0.113.1')).toBe('203.0.113.1')
    expect(forwardedClientAddress('198.51.100.4', '203.0.113.1')).toBe('198.51.100.4')
  })

  it('keeps the peer when the header is missing or is not an address', () => {
    expect(forwardedClientAddress('127.0.0.1', null)).toBe('127.0.0.1')
    expect(forwardedClientAddress('127.0.0.1', '')).toBe('127.0.0.1')
    expect(forwardedClientAddress('127.0.0.1', '<script>')).toBe('127.0.0.1')
    expect(forwardedClientAddress('127.0.0.1', '1.2.3.4, 5.6.7.8')).toBe('127.0.0.1')
    expect(forwardedClientAddress(undefined, '203.0.113.1')).toBeUndefined()
  })
})
