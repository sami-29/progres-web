import type { FetchLike } from '@progres/client'
import { describe, expect, it } from 'vitest'
import { createMobileClient } from '../client'
import type { SecureStorage } from '../session/secureSessionStore'
import { createSignInFlow, type SignInFailure, type SignInStep } from './flow'

const UUID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'

const credential = (exp: number): string =>
  [
    'eyJhbGciOiJIUzI1NiJ9',
    btoa(JSON.stringify({ exp, iat: exp - 86_400 }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, ''),
    'signature',
  ].join('.')

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })

interface Call {
  readonly url: string
  readonly body: Record<string, unknown> | null
}

const fakeUpstream = (respond: (call: Call) => Response | Promise<Response>) => {
  const calls: Call[] = []
  const fetch: FetchLike = async (url, init = {}) => {
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : null
    const call = { url, body }
    calls.push(call)
    return respond(call)
  }
  return { calls, fetch }
}

const fakeSecureStorage = (): SecureStorage => {
  const values = new Map<string, string>()
  return {
    getItemAsync: async (key) => values.get(key) ?? null,
    setItemAsync: async (key, value) => {
      values.set(key, value)
    },
    deleteItemAsync: async (key) => {
      values.delete(key)
    },
  }
}

const flowWith = (respond: (call: Call) => Response | Promise<Response>) => {
  const upstream = fakeUpstream(respond)
  const client = createMobileClient(fakeSecureStorage(), upstream.fetch)
  return { flow: createSignInFlow(client), upstream, client }
}

const login = (mfaEnable = false) => (call: Call) =>
  call.url.endsWith('/mfa/isMfaEnabled')
    ? json({ mfaEnable })
    : json({ token: credential(1_800_000_000), uuid: UUID })

const stepOf = (flow: { state(): { step: SignInStep } }): SignInStep => flow.state().step
const failureOf = (flow: { state(): { failure: SignInFailure | null } }) => flow.state().failure

describe('sign-in flow', () => {
  it('checks the matricule first, then signs a password-only account in', async () => {
    const { flow, upstream } = flowWith(login(false))
    expect(stepOf(flow)).toBe('idle')

    await flow.begin('  S123456  ')
    expect(stepOf(flow)).toBe('password')
    expect(upstream.calls[0]?.body).toEqual({ username: 'S123456' })
    expect(upstream.calls).toHaveLength(1)

    await flow.submitPassword('secret')
    expect(stepOf(flow)).toBe('signedIn')
    expect(upstream.calls[1]?.body).toEqual({ username: 'S123456', password: 'secret' })
    expect(JSON.stringify(flow.state())).not.toContain('secret')
  })

  it('asks for the second factor only when the account has one, sending both together', async () => {
    const { flow, upstream } = flowWith(login(true))
    await flow.begin('S123456')

    expect(stepOf(flow)).toBe('secondFactor')
    expect(upstream.calls).toHaveLength(1)

    await flow.submitSecondFactor('123456', 'secret')
    expect(stepOf(flow)).toBe('signedIn')
    expect(upstream.calls[1]?.body).toEqual({
      username: 'S123456',
      password: 'secret',
      mfaKey: '123456',
    })
    expect(upstream.calls.filter((call) => call.body?.password === 'secret')).toHaveLength(1)
  })

  it('returns to the password step with the same error for a wrong password or code', async () => {
    const { flow } = flowWith((call) =>
      call.url.endsWith('/mfa/isMfaEnabled')
        ? json({ mfaEnable: false })
        : json({}, 403),
    )
    await flow.begin('S123456')

    await flow.submitPassword('secret')

    expect(stepOf(flow)).toBe('password')
    expect(failureOf(flow)).toBe('invalidCredentials')
  })

  it('keeps an MFA student on the code step when the second factor is rejected', async () => {
    const { flow } = flowWith((call) =>
      call.url.endsWith('/mfa/isMfaEnabled')
        ? json({ mfaEnable: true })
        : json({}, 403),
    )
    await flow.begin('S123456')
    await flow.submitSecondFactor('000000', 'secret')

    expect(stepOf(flow)).toBe('secondFactor')
    expect(failureOf(flow)).toBe('invalidCredentials')
  })

  it('maps a 429 to the rate-limit state', async () => {
    const { flow } = flowWith((call) =>
      call.url.endsWith('/mfa/isMfaEnabled')
        ? json({ mfaEnable: false })
        : new Response('', { status: 429, headers: { 'retry-after': '120' } }),
    )
    await flow.begin('S123456')

    await flow.submitPassword('secret')

    expect(stepOf(flow)).toBe('password')
    expect(failureOf(flow)).toBe('tooManyAttempts')
  })

  it('distinguishes a network failure from an upstream error', async () => {
    const offline = flowWith((call) => {
      if (call.url.endsWith('/mfa/isMfaEnabled')) return json({ mfaEnable: false })
      throw new TypeError('Network request failed')
    })
    await offline.flow.begin('S123456')
    await offline.flow.submitPassword('secret')
    expect(failureOf(offline.flow)).toBe('offline')
    expect(offline.upstream.calls).toHaveLength(4)

    const broken = flowWith((call) =>
      call.url.endsWith('/mfa/isMfaEnabled') ? json({ mfaEnable: false }) : json({}, 500),
    )
    await broken.flow.begin('S123456')
    await broken.flow.submitPassword('secret')
    expect(failureOf(broken.flow)).toBe('upstream')
    expect(broken.upstream.calls).toHaveLength(4)
  })

  it('reports an offline status check on the matricule step', async () => {
    const { flow } = flowWith(() => {
      throw new TypeError('Network request failed')
    })

    await flow.begin('S123456')

    expect(stepOf(flow)).toBe('idle')
    expect(failureOf(flow)).toBe('offline')
  })

  it('back returns to the matricule step and clears the password field', async () => {
    const { flow } = flowWith(login(true))
    await flow.begin('S123456')
    expect(stepOf(flow)).toBe('secondFactor')
    const beforePassword = flow.state().passwordEntry

    flow.back()

    expect(stepOf(flow)).toBe('idle')
    expect(flow.state().passwordEntry).toBeGreaterThan(beforePassword)
  })

  it('keeps the credentials on screen when they are refused', async () => {
    const { flow } = flowWith((call) =>
      call.url.endsWith('/mfa/isMfaEnabled') ? json({ mfaEnable: false }) : json({}, 403),
    )
    await flow.begin('S123456')
    const beforePassword = flow.state().passwordEntry

    await flow.submitPassword('secret')

    expect(stepOf(flow)).toBe('password')
    expect(flow.state().passwordEntry).toBe(beforePassword)
    expect(JSON.stringify(flow.state())).not.toContain('secret')
  })
})
