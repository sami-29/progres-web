import { describe, expect, it, vi } from 'vitest'
import {
  createApiProxy,
  formatAuditLine,
  limiterAddress,
  type ProxyAuditEntry,
  type ProxyEnv,
  type ProxyLogEntry,
  type UpstreamFetch,
  UPSTREAM_USER_AGENT,
} from './proxy'

const WEB_ORIGIN = 'https://progres.samibentaleb.com'
const UUID = '3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a'
const NOW = Date.parse('2026-10-29T12:00:00.000Z')
const NOW_SECONDS = Math.floor(NOW / 1000)

const OTHER_UUID = '11111111-2222-3333-4444-555555555555'

const jwt = (expiresAtSeconds: number, subject = UUID): string =>
  [
    Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url'),
    Buffer.from(JSON.stringify({ uuid: subject, iat: NOW_SECONDS, exp: expiresAtSeconds })).toString(
      'base64url',
    ),
    'signature',
  ].join('.')

const sessionCookie = (token: string): string => `__Host-progres_session=${token}`

interface UpstreamCall {
  readonly url: string
  readonly method: string
  readonly headers: Headers
  readonly body: string
}

type Respond = (call: UpstreamCall) => Response | Promise<Response>

const jsonResponse = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  })

const fakeUpstream = (respond: Respond = () => jsonResponse({ ok: true })) => {
  const calls: UpstreamCall[] = []
  const fetchUpstream: UpstreamFetch = async (input, init) => {
    const body = init?.body
    const call: UpstreamCall = {
      url: input,
      method: (init?.method ?? 'GET').toUpperCase(),
      headers: new Headers(init?.headers),
      body: body ? new TextDecoder().decode(body as ArrayBuffer) : '',
    }
    calls.push(call)
    return respond(call)
  }
  return { calls, fetchUpstream }
}

const createHarness = (respond?: Respond) => {
  const logs: ProxyLogEntry[] = []
  const upstream = fakeUpstream(respond)
  let now = NOW
  const proxy = createApiProxy({
    fetchUpstream: upstream.fetchUpstream,
    log: (entry) => logs.push(entry),
    now: () => now,
  })

  return {
    logs,
    calls: upstream.calls,
    advance: (milliseconds: number) => {
      now += milliseconds
    },
    request: (
      path: string,
      init: RequestInit = {},
      env: ProxyEnv = {},
      context: { readonly clientAddress?: string } = {},
    ) => proxy(new Request(new URL(path, WEB_ORIGIN), init), env, context),
  }
}

describe('proxy allowlist', () => {
  it('answers not found for a path outside the allowlist', async () => {
    const harness = createHarness()

    const response = await harness.request(`/api/infos/bac/${UUID}/unknown`)

    expect(response.status).toBe(404)
    expect(harness.calls).toHaveLength(0)
  })

  it('answers not found for a method the contract does not declare', async () => {
    const harness = createHarness()

    const response = await harness.request('/api/authentication/v1/', { method: 'GET' })

    expect(response.status).toBe(404)
    expect(harness.calls).toHaveLength(0)
  })

  it('answers not found for a literal template placeholder', async () => {
    const harness = createHarness()

    const response = await harness.request('/api/infos/bac/{uuid}/dias')

    expect(response.status).toBe(404)
    expect(harness.calls).toHaveLength(0)
  })

  it('answers not found for encoded dot segments and encoded slashes', async () => {
    const harness = createHarness()

    for (const path of [
      '/api/infos/bac/%2E%2E/individu',
      '/api/infos/bac/%2e/individu',
      '/api/infos/bac/a%2Fb/individu',
      '/api/infos/bac/a%2fb/individu',
      '/api/infos/bac/a%5Cb/individu',
    ]) {
      const response = await harness.request(path)
      expect(response.status, path).toBe(404)
    }
    expect(harness.calls).toHaveLength(0)
  })

  it('forwards an allowlisted read to the fixed upstream host', async () => {
    const harness = createHarness(() => jsonResponse([{ id: 1 }]))

    const response = await harness.request(`/api/infos/bac/${UUID}/dias`)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual([{ id: 1 }])
    expect(harness.calls).toHaveLength(1)
    expect(harness.calls[0]?.url).toBe(`https://progres.mesrs.dz/api/infos/bac/${UUID}/dias`)
    expect(harness.calls[0]?.method).toBe('GET')
  })

  it('forwards the read-only establishment logo route with the student cookie and nothing else', async () => {
    const harness = createHarness(() => jsonResponse('/9j/4AAQ'))
    const headers = { cookie: sessionCookie(jwt(NOW_SECONDS + 3600)) }

    const read = await harness.request('/api/infos/logoEtablissement/2', { headers })
    expect(read.status).toBe(200)
    expect(harness.calls[0]?.url).toBe('https://progres.mesrs.dz/api/infos/logoEtablissement/2')
    expect(harness.calls[0]?.method).toBe('GET')
    expect(harness.calls[0]?.headers.get('authorization')).toBe(jwt(NOW_SECONDS + 3600))

    for (const path of [
      '/api/infos/logoEtablissement/',
      '/api/infos/logoEtablissement/abc',
      '/api/infos/logoEtablissement/2/extra',
    ]) {
      expect((await harness.request(path, { headers })).status, path).toBe(404)
    }
    const write = await harness.request('/api/infos/logoEtablissement/2', {
      method: 'POST',
      headers: { ...headers, origin: WEB_ORIGIN },
    })
    expect(write.status).toBe(404)
    expect(harness.calls).toHaveLength(1)
  })

  it('names itself to MESRS with a fixed user agent, never the browser one', async () => {
    const harness = createHarness(() => jsonResponse([]))

    await harness.request(`/api/infos/bac/${UUID}/dias`, {
      headers: { 'user-agent': 'okhttp/4.12.0' },
    })

    expect(harness.calls[0]?.headers.get('user-agent')).toBe(UPSTREAM_USER_AGENT)
  })

  it('passes an upstream status through unchanged', async () => {
    const harness = createHarness(() => new Response('forbidden', { status: 403 }))

    const response = await harness.request(`/api/infos/bac/${UUID}/dias`)

    expect(response.status).toBe(403)
    expect(await response.text()).toBe('forbidden')
  })
})

describe('proxy origin check', () => {
  it('rejects a write from a foreign origin', async () => {
    const harness = createHarness()

    const response = await harness.request('/api/authentication/v1/', {
      method: 'POST',
      headers: { origin: 'https://evil.example', 'content-type': 'application/json' },
      body: '{}',
    })

    expect(response.status).toBe(403)
    expect(harness.calls).toHaveLength(0)
  })

  it('rejects a write with no origin', async () => {
    const harness = createHarness()

    const response = await harness.request('/api/authentication/v1/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })

    expect(response.status).toBe(403)
    expect(harness.calls).toHaveLength(0)
  })

  it('forwards a write from the web origin', async () => {
    const harness = createHarness(() => jsonResponse({ token: jwt(NOW_SECONDS + 3600), uuid: UUID }))

    const response = await harness.request('/api/authentication/v1/', {
      method: 'POST',
      headers: { origin: WEB_ORIGIN, 'content-type': 'application/json' },
      body: '{"username":"x","password":"y"}',
    })

    expect(response.status).toBe(200)
    expect(harness.calls).toHaveLength(1)
  })

  it('forwards a write from the local dev origin only when dev origins are enabled', async () => {
    const harness = createHarness(() => jsonResponse({ token: jwt(NOW_SECONDS + 3600), uuid: UUID }))
    const write = {
      method: 'POST',
      headers: { origin: 'http://localhost:4321', 'content-type': 'application/json' },
      body: '{}',
    }

    expect((await harness.request('/api/authentication/v1/', write)).status).toBe(403)
    expect(harness.calls).toHaveLength(0)

    const enabled = await harness.request('/api/authentication/v1/', write, {
      PROGRES_DEV_ORIGINS: '1',
    })

    expect(enabled.status).toBe(200)
    expect(harness.calls).toHaveLength(1)
  })

  it('accepts the host the deployment is served from', async () => {
    const harness = createHarness()
    const preview = { origin: 'https://progres-web.example.workers.dev', 'content-type': 'application/json' }

    // A preview deployment answers on another host: without the configured origin every sign-in
    // from it would be refused as foreign.
    const refused = await harness.request(
      '/api/authentication/v1/',
      { method: 'POST', headers: preview, body: '{}' },
      {},
    )
    expect(refused.status).toBe(403)

    const accepted = await harness.request(
      '/api/authentication/v1/',
      { method: 'POST', headers: preview, body: '{}' },
      { PROGRES_WEB_ORIGIN: 'https://progres-web.example.workers.dev' },
    )
    // The gate is what this test owns: the request is no longer foreign, so it reaches upstream.
    expect(accepted.status).not.toBe(403)
    expect(harness.calls).toHaveLength(1)
  })

  it('accepts a write from the self-hosted public origin and refuses an unrelated one', async () => {
    const harness = createHarness()
    // The self-hosted service runs with exactly this configuration: the public origin, dev flag off.
    const env = { PROGRES_WEB_ORIGIN: 'https://progres.samibentaleb.com' }
    const write = (origin: string) => ({
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: '{}',
    })

    const accepted = await harness.request(
      '/api/authentication/v1/',
      write('https://progres.samibentaleb.com'),
      env,
    )
    expect(accepted.status).not.toBe(403)

    for (const origin of ['https://evil.example.com', 'http://localhost:4321', 'http://127.0.0.1:4321']) {
      const refused = await harness.request('/api/authentication/v1/', write(origin), env)
      expect(refused.status, origin).toBe(403)
    }
    expect(harness.calls).toHaveLength(1)
  })

  it('accepts a plain http origin only when the dev flag is on', async () => {
    const harness = createHarness()
    const lan = { origin: 'http://192.168.0.113:4321', 'content-type': 'application/json' }

    const refused = await harness.request(
      '/api/authentication/v1/',
      { method: 'POST', headers: lan, body: '{}' },
      { PROGRES_WEB_ORIGIN: 'http://192.168.0.113:4321' },
    )
    expect(refused.status).toBe(403)

    const accepted = await harness.request(
      '/api/authentication/v1/',
      { method: 'POST', headers: lan, body: '{}' },
      { PROGRES_WEB_ORIGIN: 'http://192.168.0.113:4321', PROGRES_DEV_ORIGINS: '1' },
    )
    expect(accepted.status).not.toBe(403)
  })

  it('ignores a configured origin that is not a usable https origin', async () => {
    const harness = createHarness()

    for (const value of ['progres-web.example.workers.dev', 'http://progres-web.example.workers.dev', 'not a url']) {
      const response = await harness.request(
        '/api/authentication/v1/',
        {
          method: 'POST',
          headers: { origin: 'https://progres-web.example.workers.dev', 'content-type': 'application/json' },
          body: '{}',
        },
        { PROGRES_WEB_ORIGIN: value },
      )
      expect(response.status, value).toBe(403)
    }
  })

  it('rejects the dev origins in production whatever the flag value', async () => {
    const harness = createHarness()

    for (const env of [undefined, {}, { PROGRES_DEV_ORIGINS: '0' }, { PROGRES_DEV_ORIGINS: 'true' }]) {
      const response = await harness.request(
        '/api/authentication/v1/',
        {
          method: 'POST',
          headers: { origin: 'http://127.0.0.1:4321', 'content-type': 'application/json' },
          body: '{}',
        },
        env,
      )
      expect(response.status, JSON.stringify(env)).toBe(403)
    }
    expect(harness.calls).toHaveLength(0)
  })

  it('rejects a read from a foreign origin', async () => {
    const harness = createHarness()

    const response = await harness.request(`/api/infos/bac/${UUID}/dias`, {
      headers: { origin: 'https://sibling.samibentaleb.com' },
    })

    expect(response.status).toBe(403)
    expect(harness.calls).toHaveLength(0)
  })

  it('keeps a read with no origin open to the address bar and same-origin fetch', async () => {
    const harness = createHarness()

    expect((await harness.request(`/api/infos/bac/${UUID}/dias`)).status).toBe(200)
    expect(
      (
        await harness.request(`/api/infos/bac/${UUID}/dias`, {
          headers: { origin: WEB_ORIGIN },
        })
      ).status,
    ).toBe(200)
  })
})

describe('proxy logout route', () => {
  it('clears the cookie and never calls upstream', async () => {
    const harness = createHarness()

    const response = await harness.request('/api/session/logout', {
      method: 'POST',
      headers: { origin: WEB_ORIGIN },
    })

    expect(response.status).toBe(204)
    const cookie = response.headers.get('set-cookie') ?? ''
    expect(cookie).toContain('__Host-progres_session=')
    expect(cookie).toMatch(/Max-Age=0/i)
    expect(harness.calls).toHaveLength(0)
  })

  it('rejects a logout from a foreign origin', async () => {
    const harness = createHarness()

    const response = await harness.request('/api/session/logout', {
      method: 'POST',
      headers: { origin: 'https://evil.example' },
    })

    expect(response.status).toBe(403)
  })
})

describe('proxy session cookie', () => {
  const signIn = (harness: ReturnType<typeof createHarness>, body = '{"username":"u","password":"p"}') =>
    harness.request('/api/authentication/v1/', {
      method: 'POST',
      headers: { origin: WEB_ORIGIN, 'content-type': 'application/json' },
      body,
    })

  it('sets the host-only session cookie with its lifetime taken from the token', async () => {
    const token = jwt(NOW_SECONDS + 3600)
    const harness = createHarness(() =>
      jsonResponse({ token, uuid: UUID, userName: 'Amina', expirationDate: 'ignored' }),
    )

    const response = await signIn(harness)

    expect(response.status).toBe(200)
    const cookie = response.headers.get('set-cookie') ?? ''
    expect(cookie).toMatch(/^__Host-progres_session=/)
    expect(cookie).toContain(`=${token}`)
    expect(cookie).toContain('Path=/')
    expect(cookie).toContain('Max-Age=3600')
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/Secure/i)
    expect(cookie).toMatch(/SameSite=Strict/i)
    expect(cookie.toLowerCase()).not.toContain('domain=')
  })

  it("replaces the login expiry field with the token's own expiry", async () => {
    const token = jwt(NOW_SECONDS + 3600)
    const harness = createHarness(() =>
      jsonResponse({ token, uuid: UUID, expirationDate: '2031-01-01T00:00:00Z' }),
    )

    const body = (await (await signIn(harness)).json()) as Record<string, unknown>

    expect(body.expirationDate).toBe(new Date((NOW_SECONDS + 3600) * 1000).toISOString())
  })

  it('supplies the token expiry when MESRS sends no usable expirationDate', async () => {
    for (const upstreamBody of [
      { token: jwt(NOW_SECONDS + 120), uuid: UUID },
      { token: jwt(NOW_SECONDS + 120), uuid: UUID, expirationDate: 'not-a-date' },
    ]) {
      const harness = createHarness(() => jsonResponse(upstreamBody))

      const body = (await (await signIn(harness)).json()) as Record<string, unknown>

      expect(body.expirationDate, JSON.stringify(upstreamBody)).toBe(
        new Date((NOW_SECONDS + 120) * 1000).toISOString(),
      )
    }
  })

  it('removes the token from the login body and keeps the session identity', async () => {
    const harness = createHarness(() =>
      jsonResponse({ token: jwt(NOW_SECONDS + 60), uuid: UUID, userName: 'Amina', userId: 7 }),
    )

    const body = (await (await signIn(harness)).json()) as Record<string, unknown>

    expect(body).toEqual({
      uuid: UUID,
      userName: 'Amina',
      userId: 7,
      expirationDate: new Date((NOW_SECONDS + 60) * 1000).toISOString(),
    })
    expect(body).not.toHaveProperty('token')
  })

  it('fails closed when the login body carries no usable token', async () => {
    for (const upstreamBody of [
      { uuid: UUID },
      { token: 'not-a-jwt', uuid: UUID },
      { token: jwt(NOW_SECONDS - 60), uuid: UUID },
      { token: jwt(NOW_SECONDS + 60) },
    ]) {
      const harness = createHarness(() => jsonResponse(upstreamBody))

      const response = await signIn(harness)

      expect(response.status, JSON.stringify(upstreamBody)).toBe(502)
      expect(response.headers.get('set-cookie'), JSON.stringify(upstreamBody)).toBeNull()
    }
  })

  it('turns the cookie into the raw authorization header upstream', async () => {
    const token = jwt(NOW_SECONDS + 3600)
    const harness = createHarness()

    await harness.request(`/api/infos/bac/${UUID}/dias`, {
      headers: { cookie: `theme=dark; ${sessionCookie(token)}` },
    })

    expect(harness.calls[0]?.headers.get('authorization')).toBe(token)
  })

  it('never forwards a client-supplied authorization header', async () => {
    const withCookie = createHarness()

    await withCookie.request(`/api/infos/bac/${UUID}/dias`, {
      headers: { authorization: 'Bearer smuggled', cookie: sessionCookie('cookie-token') },
    })

    expect(withCookie.calls[0]?.headers.get('authorization')).toBe('cookie-token')

    const withoutCookie = createHarness()

    await withoutCookie.request(`/api/infos/bac/${UUID}/dias`, {
      headers: { authorization: 'Bearer smuggled' },
    })

    expect(withoutCookie.calls[0]?.headers.get('authorization')).toBeNull()
  })

  it('never sends a session token to the pre-login calls', async () => {
    const harness = createHarness(() => jsonResponse({ mfaEnable: false }))

    await harness.request('/api/authentication/v1/mfa/isMfaEnabled', {
      method: 'POST',
      headers: {
        origin: WEB_ORIGIN,
        'content-type': 'application/json',
        cookie: sessionCookie('stale-token'),
      },
      body: '{"username":"u"}',
    })

    expect(harness.calls[0]?.headers.get('authorization')).toBeNull()
  })

  it('keeps the client cookie and body out of the upstream request', async () => {
    const harness = createHarness()

    await harness.request(`/api/infos/bac/${UUID}/dias`, {
      headers: { cookie: sessionCookie('kept'), origin: WEB_ORIGIN, referer: 'https://x/' },
    })

    expect(harness.calls[0]?.headers.get('cookie')).toBeNull()
    expect(harness.calls[0]?.headers.get('origin')).toBeNull()
    expect(harness.calls[0]?.headers.get('referer')).toBeNull()
  })

  it('clears the cookie when upstream answers 401', async () => {
    const harness = createHarness(() => new Response('Invalid or expired JWT', { status: 401 }))

    const response = await harness.request(`/api/infos/bac/${UUID}/dias`, {
      headers: { cookie: sessionCookie(jwt(NOW_SECONDS + 3600)) },
    })

    expect(response.status).toBe(401)
    expect(await response.text()).toBe('Invalid or expired JWT')
    const cookie = response.headers.get('set-cookie') ?? ''
    expect(cookie).toMatch(/^__Host-progres_session=;/)
    expect(cookie).toContain('Max-Age=0')
  })

  it('does not clear the cookie on a 403', async () => {
    const harness = createHarness(() => new Response('forbidden', { status: 403 }))

    const response = await harness.request(`/api/infos/bac/${UUID}/dias`, {
      headers: { cookie: sessionCookie(jwt(NOW_SECONDS + 3600)) },
    })

    expect(response.headers.get('set-cookie')).toBeNull()
  })

  it('replaces the cookie when turning two-factor on returns a token', async () => {
    const replacement = jwt(NOW_SECONDS + 7200)
    const harness = createHarness(() => jsonResponse({ valid: true, token: replacement }))

    const response = await harness.request('/api/authentication/v1/mfa/verifyToEnable', {
      method: 'POST',
      headers: {
        origin: WEB_ORIGIN,
        'content-type': 'application/json',
        cookie: sessionCookie('old-token'),
      },
      body: '{"mfaKey":"123456","secret":"S"}',
    })

    const cookie = response.headers.get('set-cookie') ?? ''
    expect(cookie).toContain(`=${replacement}`)
    expect(cookie).toContain('Max-Age=7200')
    expect(await response.json()).toEqual({ valid: true })
  })

  it('strips a token from a rejected two-factor body too', async () => {
    const harness = createHarness(() =>
      jsonResponse({ valid: false, token: 'should-never-reach-the-client' }),
    )

    const response = await harness.request('/api/authentication/v1/mfa/verifyToEnable', {
      method: 'POST',
      headers: { origin: WEB_ORIGIN, 'content-type': 'application/json' },
      body: '{}',
    })

    expect(response.headers.get('set-cookie')).toBeNull()
    expect(await response.json()).toEqual({ valid: false })
  })

  it('leaves the cookie alone when the code is rejected', async () => {
    const harness = createHarness(() => jsonResponse({ valid: false }))

    const response = await harness.request('/api/authentication/v1/mfa/verifyToEnable', {
      method: 'POST',
      headers: { origin: WEB_ORIGIN, 'content-type': 'application/json' },
      body: '{}',
    })

    expect(response.status).toBe(200)
    expect(response.headers.get('set-cookie')).toBeNull()
    expect(await response.json()).toEqual({ valid: false })
  })
})

describe('proxy rate limit', () => {
  const CLIENT = '203.0.113.7'
  const OTHER_CLIENT = '198.51.100.4'
  const failedLogin: Respond = (call) =>
    call.url.endsWith('/api/authentication/v1/')
      ? new Response('refused', { status: 401 })
      : new Response('refused', { status: 403 })
  const successfulLogin: Respond = (call) =>
    call.url.endsWith('/api/authentication/v1/')
      ? jsonResponse({ token: jwt(NOW_SECONDS + 3600), uuid: UUID })
      : jsonResponse({ mfaEnable: false })

  const attempt = (
    harness: ReturnType<typeof createHarness>,
    options: {
      readonly address?: string
      readonly username?: string
      readonly headerAddress?: string
      readonly path?: string
    } = {},
  ) => {
    const address = options.address ?? CLIENT
    return harness.request(
      options.path ?? '/api/authentication/v1/',
      {
        method: 'POST',
        headers: {
          origin: WEB_ORIGIN,
          'content-type': 'application/json',
          // A client-controlled header, rotated on every call: it must never buy a bucket.
          'cf-connecting-ip': options.headerAddress ?? address,
        },
        body: JSON.stringify({ username: options.username ?? 'u', password: 'p' }),
      },
      {},
      { clientAddress: address },
    )
  }

  it('refuses the eleventh failure for one account, however the header rotates', async () => {
    const harness = createHarness(failedLogin)

    for (let index = 0; index < 10; index += 1) {
      const response = await attempt(harness, { headerAddress: `10.0.0.${index}` })
      expect(response.status, String(index)).toBe(401)
    }

    const refused = await attempt(harness, { headerAddress: '10.0.0.99' })
    expect(refused.status).toBe(429)
    expect(refused.headers.get('retry-after')).not.toBeNull()
    expect(await refused.json()).toEqual({ error: 'too_many_attempts' })
    // The refused attempt never reached MESRS.
    expect(harness.calls).toHaveLength(10)
  })

  it('shares one bucket across a whole IPv6 /48, and keeps IPv4 addresses apart', async () => {
    const harness = createHarness(failedLogin)

    // Ten attempts, each from a different /64 inside one /48: a routed /48 buys no fresh bucket.
    for (let index = 0; index < 10; index += 1) {
      const address = `2001:db8:1:${index.toString(16)}::${index + 1}`
      expect((await attempt(harness, { address })).status, String(index)).toBe(401)
    }
    const sameSite = await attempt(harness, { address: '2001:0db8:0001:ffff:ffff:ffff:ffff:ffff' })
    expect(sameSite.status).toBe(429)

    // Another /48 and another IPv4 address each have their own bucket.
    expect((await attempt(harness, { address: '2001:db8:2::1' })).status).toBe(401)
    expect((await attempt(harness, { address: CLIENT })).status).toBe(401)
    expect((await attempt(harness, { address: OTHER_CLIENT })).status).toBe(401)
  })

  it('reduces an address to the part the limiter keys on', () => {
    expect(limiterAddress('203.0.113.7')).toBe('203.0.113.7')
    expect(limiterAddress('::ffff:203.0.113.7')).toBe('203.0.113.7')
    expect(limiterAddress('2001:db8::1')).toBe('2001:db8:0::/48')
    expect(limiterAddress('2001:DB8:0:abcd:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:0::/48')
    expect(limiterAddress('local')).toBe('local')
  })

  it('does not lock a different account from the same address', async () => {
    const harness = createHarness(failedLogin)

    for (let index = 0; index < 10; index += 1) {
      expect((await attempt(harness, { username: 'alice' })).status).toBe(401)
    }
    expect((await attempt(harness, { username: 'alice' })).status).toBe(429)

    // Bob reaches the upstream (401), so Alice's lockout did not follow the address.
    const neighbour = await attempt(harness, { username: 'bob' })
    expect(neighbour.status).toBe(401)
    const calls = harness.calls.length
    await attempt(harness, { username: 'bob' })
    expect(harness.calls.length).toBe(calls + 1)
  })

  it('does not charge a successful sign-in', async () => {
    // The same proxy and the same account: nine refusals, one success, then the tenth
    // refusal is still allowed and the eleventh is refused. A success that consumed an
    // attempt would move that boundary by one.
    let succeeds = false
    const harness = createHarness((call) =>
      succeeds ? successfulLogin(call) : failedLogin(call),
    )

    for (let index = 0; index < 9; index += 1) {
      expect((await attempt(harness)).status).toBe(401)
    }
    succeeds = true
    expect((await attempt(harness)).status).toBe(200)
    succeeds = false

    expect((await attempt(harness)).status).toBe(401)
    expect((await attempt(harness)).status).toBe(429)
  })

  it('shares one bucket between login and the status check, per account', async () => {
    const harness = createHarness(failedLogin)

    for (let index = 0; index < 10; index += 1) await attempt(harness)

    const status = await attempt(harness, {
      path: '/api/authentication/v1/mfa/isMfaEnabled',
    })
    expect(status.status).toBe(429)

    const other = await attempt(harness, {
      path: '/api/authentication/v1/mfa/isMfaEnabled',
      username: 'bob',
    })
    expect(other.status).toBe(403)
  })

  it('does not limit data endpoints', async () => {
    const harness = createHarness(failedLogin)

    for (let index = 0; index < 10; index += 1) await attempt(harness)
    expect((await attempt(harness)).status).toBe(429)

    const readHarness = createHarness(successfulLogin)
    const read = await readHarness.request(
      `/api/infos/bac/${UUID}/dias`,
      { headers: { 'cf-connecting-ip': CLIENT } },
      {},
      { clientAddress: CLIENT },
    )

    expect(read.status).toBe(200)
  })

  it('lets the client retry once the window has passed', async () => {
    const harness = createHarness(failedLogin)

    for (let index = 0; index < 10; index += 1) await attempt(harness)
    expect((await attempt(harness)).status).toBe(429)

    harness.advance(5 * 60_000)

    expect((await attempt(harness)).status).toBe(401)
  })

  it('keeps an unrelated address in its own bucket', async () => {
    const harness = createHarness(failedLogin)

    for (let index = 0; index < 10; index += 1) await attempt(harness)
    expect((await attempt(harness)).status).toBe(429)

    expect((await attempt(harness, { address: OTHER_CLIENT })).status).toBe(401)
  })
})

describe('proxy resource ownership', () => {
  const readAs = (
    harness: ReturnType<typeof createHarness>,
    subject: string,
    path = `/api/infos/bac/${UUID}/dias`,
  ) => harness.request(path, { headers: { cookie: sessionCookie(jwt(NOW_SECONDS + 3600, subject)) } })

  it('answers 404 when the path names a different student than the token', async () => {
    const harness = createHarness()

    const response = await readAs(harness, OTHER_UUID)

    expect(response.status).toBe(404)
    expect(await response.text()).toBe('')
    expect(harness.calls).toHaveLength(0)
  })

  it('accepts the token subject whatever the uuid case', async () => {
    const harness = createHarness()

    const response = await readAs(harness, UUID.toUpperCase())

    expect(response.status).toBe(200)
    expect(harness.calls).toHaveLength(1)
  })

  it('checks the uuid on an enrollment route and leaves diaId to upstream', async () => {
    const harness = createHarness()

    const foreign = await readAs(
      harness,
      OTHER_UUID,
      `/api/infos/bac/${UUID}/dias/7/periode/bilans`,
    )
    expect(foreign.status).toBe(404)

    const own = await readAs(
      createHarness(),
      UUID,
      `/api/infos/bac/${UUID}/dias/999/periode/bilans`,
    )
    expect(own.status).toBe(200)
  })

  it('leaves a token without a subject to upstream rather than guessing', async () => {
    const harness = createHarness()
    const token = [
      Buffer.from(JSON.stringify({ alg: 'HS256' })).toString('base64url'),
      Buffer.from(JSON.stringify({ exp: NOW_SECONDS + 3600 })).toString('base64url'),
      'signature',
    ].join('.')

    const response = await harness.request(`/api/infos/bac/${UUID}/dias`, {
      headers: { cookie: sessionCookie(token) },
    })

    expect(response.status).toBe(200)
  })
})

describe('proxy caching', () => {
  it('never lets the upstream cache an auth failure', async () => {
    const harness = createHarness(
      () =>
        new Response('Invalid or expired JWT', {
          status: 401,
          headers: { 'cache-control': 'public,max-age=3600' },
        }),
    )

    const response = await harness.request(`/api/infos/bac/${UUID}/dias`)

    expect(response.headers.get('cache-control')).toBe('no-store')
  })

  it('never forwards an access-control or upstream-only header', async () => {
    const harness = createHarness(
      () =>
        new Response('{}', {
          headers: {
            'content-type': 'application/json',
            'access-control-allow-origin': '*',
            'access-control-allow-credentials': 'true',
            'set-cookie': 'upstream=1',
            'cache-control': 'public,max-age=3600',
            'x-upstream-internal': 'secret',
          },
        }),
    )

    const response = await harness.request(`/api/infos/bac/${UUID}/dias`)

    expect(response.headers.get('content-type')).toBe('application/json')
    expect(response.headers.get('access-control-allow-origin')).toBeNull()
    expect(response.headers.get('access-control-allow-credentials')).toBeNull()
    expect(response.headers.get('set-cookie')).toBeNull()
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('x-upstream-internal')).toBeNull()
  })

  it('marks a successful response no-store too', async () => {
    const harness = createHarness(() => jsonResponse({}, 200, { 'cache-control': 'max-age=60' }))

    const response = await harness.request(`/api/infos/bac/${UUID}/dias`)

    expect(response.headers.get('cache-control')).toBe('no-store')
  })
})

describe('proxy logging', () => {
  const capture = async (
    request: (proxy: ReturnType<typeof createApiProxy>) => Promise<Response>,
    respond?: Respond,
  ): Promise<string> => {
    const lines: string[] = []
    const spy = vi.spyOn(console, 'log').mockImplementation((line: unknown) => {
      lines.push(String(line))
    })
    try {
      const upstream = fakeUpstream(respond)
      const proxy = createApiProxy({ fetchUpstream: upstream.fetchUpstream, now: () => NOW })
      await request(proxy)
    } finally {
      spy.mockRestore()
    }
    return lines.join('\n')
  }

  it('logs the method, the path template, the status and the latency only', async () => {
    const token = jwt(NOW_SECONDS + 3600)
    const output = await capture(
      (proxy) =>
        proxy(
          new Request(`https://progres.samibentaleb.com/api/authentication/v1/?trace=${UUID}`, {
            method: 'POST',
            headers: {
              origin: WEB_ORIGIN,
              'content-type': 'application/json',
              'cf-connecting-ip': '203.0.113.7',
              cookie: sessionCookie('cookie-secret'),
            },
            body: '{"username":"u","password":"hunter2"}',
          }),
        ),
      () => jsonResponse({ token, uuid: UUID }),
    )

    expect(output).toContain('POST')
    expect(output).toContain('/api/authentication/v1/')
    expect(output).toContain('200')
    for (const secret of [UUID, token, 'hunter2', 'cookie-secret', '203.0.113.7']) {
      expect(output).not.toContain(secret)
    }
  })

  it('never logs a real uuid from an unmatched path', async () => {
    const output = await capture((proxy) =>
      proxy(new Request(`https://progres.samibentaleb.com/api/infos/bac/${UUID}/nope`)),
    )

    expect(output).toContain('(unmatched)')
    expect(output).not.toContain(UUID)
  })
})

describe('proxy upstream failures', () => {
  it('answers 502 without echoing the failure when the upstream is unreachable', async () => {
    const harness = createHarness(() => {
      throw new TypeError('fetch failed')
    })

    const response = await harness.request(`/api/infos/bac/${UUID}/dias`)

    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ error: 'upstream_unreachable' })
  })

  it('answers 504 when the upstream call times out', async () => {
    const harness = createHarness(() => {
      throw new DOMException('The operation timed out', 'TimeoutError')
    })

    const response = await harness.request(`/api/infos/bac/${UUID}/dias`)

    expect(response.status).toBe(504)
    expect(await response.json()).toEqual({ error: 'upstream_timeout' })
  })
})

describe('proxy audit logbook (Loi 25-11 Art. 41 bis 3)', () => {
  it('emits metadata-only entries for auth, consultation, modification, and logout without leaking secrets', async () => {
    const auditEntries: ProxyAuditEntry[] = []
    const token = jwt(NOW_SECONDS + 3600)
    const matricule = '202131045678'
    const password = 'super-secret-password'
    const secretGradeBody = { moyenne: 15.75, secretNote: 'CONFIDENTIAL_GRADE_DATA' }

    const upstream = fakeUpstream((call) => {
      if (call.url.endsWith('/api/authentication/v1/')) {
        return jsonResponse({ token, uuid: UUID, expirationDate: '2026-10-29T13:00:00.000Z' })
      }
      if (call.url.endsWith('/api/authentication/v1/mfa/verifyToEnable')) {
        return jsonResponse({ valid: true, token })
      }
      return jsonResponse(secretGradeBody)
    })

    let now = NOW
    const proxy = createApiProxy({
      fetchUpstream: upstream.fetchUpstream,
      now: () => now,
      log: () => {},
      auditLog: (entry) => auditEntries.push(entry),
    })

    const send = (path: string, init: RequestInit = {}) =>
      proxy(new Request(new URL(path, WEB_ORIGIN), init))

    // 1. auth (login)
    await send('/api/authentication/v1/', {
      method: 'POST',
      headers: { origin: WEB_ORIGIN, 'content-type': 'application/json' },
      body: JSON.stringify({ username: matricule, password }),
    })

    // 2. consultation (GET with student UUID)
    now += 15
    await send(`/api/infos/bac/${UUID}/dias`, {
      method: 'GET',
      headers: { origin: WEB_ORIGIN, cookie: sessionCookie(token) },
    })

    // 3. modification (POST write other than login/logout)
    now += 20
    await send('/api/authentication/v1/mfa/verifyToEnable', {
      method: 'POST',
      headers: {
        origin: WEB_ORIGIN,
        'content-type': 'application/json',
        cookie: sessionCookie(token),
      },
      body: JSON.stringify({ mfaKey: '123456', secret: 'S' }),
    })

    // 4. logout
    now += 25
    await send('/api/session/logout', {
      method: 'POST',
      headers: { origin: WEB_ORIGIN, cookie: sessionCookie(token) },
    })

    expect(auditEntries).toHaveLength(4)
    expect(auditEntries.map((e) => e.operationType)).toEqual([
      'auth',
      'consultation',
      'modification',
      'logout',
    ])

    const [authEntry, consultEntry, modEntry, logoutEntry] = auditEntries

    expect(authEntry).toMatchObject({
      timestamp: new Date(NOW).toISOString(),
      operationType: 'auth',
      routeTemplate: '/api/authentication/v1/',
      method: 'POST',
      status: 200,
    })
    expect(authEntry?.subjectRef).toMatch(/^[0-9a-f]{16}$/)

    expect(consultEntry).toMatchObject({
      operationType: 'consultation',
      routeTemplate: '/api/infos/bac/{uuid}/dias',
      method: 'GET',
      status: 200,
    })
    expect(consultEntry?.subjectRef).toMatch(/^[0-9a-f]{16}$/)
    expect(consultEntry?.subjectRef).not.toBe(authEntry?.subjectRef)

    expect(modEntry).toMatchObject({
      operationType: 'modification',
      routeTemplate: '/api/authentication/v1/mfa/verifyToEnable',
      method: 'POST',
      status: 200,
      subjectRef: null,
    })

    expect(logoutEntry).toMatchObject({
      operationType: 'logout',
      routeTemplate: '/api/session/logout',
      method: 'POST',
      status: 204,
      subjectRef: null,
    })

    for (const entry of auditEntries) {
      const line = formatAuditLine(entry)
      expect(() => JSON.parse(line)).not.toThrow()
      expect(line).not.toContain(matricule)
      expect(line).not.toContain(password)
      expect(line).not.toContain(UUID)
      expect(line).not.toContain(token)
      expect(line).not.toContain('__Host-progres_session')
      expect(line).not.toContain('CONFIDENTIAL_GRADE_DATA')
    }
  })
})
