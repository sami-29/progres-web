import { jwtExpiry, SessionEndedError, type FetchLike } from '@progres/client'
import { describe, expect, it } from 'vitest'
import { createMobileClient } from './client'
import { SESSION_KEY, type SecureStorage } from './session/secureSessionStore'

const UUID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
const UPSTREAM = 'https://progres.mesrs.dz'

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
  readonly init: RequestInit
}

/** The upstream seam: a fake MESRS that records what left the phone. */
const fakeUpstream = (respond: (call: Call) => Response) => {
  const calls: Call[] = []
  const fetch: FetchLike = async (url, init = {}) => {
    const call = { url, init }
    calls.push(call)
    return respond(call)
  }
  return { calls, fetch }
}

/** The device seam: `expo-secure-store`, faked as an in-memory key-value map. */
const fakeSecureStorage = (): SecureStorage & { readonly values: Map<string, string> } => {
  const values = new Map<string, string>()
  return {
    values,
    getItemAsync: async (key) => values.get(key) ?? null,
    setItemAsync: async (key, value) => {
      values.set(key, value)
    },
    deleteItemAsync: async (key) => {
      values.delete(key)
    },
  }
}

const storedEntry = (storage: { readonly values: Map<string, string> }) =>
  JSON.parse(storage.values.get(SESSION_KEY) ?? 'null') as {
    identity: { uuid: string } | null
    credential: string | null
  }

describe('mobile token sign-in', () => {
  it('signs in against the upstream host and keeps the Credential in secure storage', async () => {
    const token = credential(1_800_000_000)
    const upstream = fakeUpstream(() => json({ token, uuid: UUID, userName: 'Amina' }))
    const storage = fakeSecureStorage()

    const client = createMobileClient(storage, upstream.fetch)
    const identity = await client.login({ username: 'S123456', password: 'secret' })

    expect(upstream.calls.map((call) => call.url)).toEqual([`${UPSTREAM}/api/authentication/v1/`])
    expect(identity.uuid).toBe(UUID)
    expect(storedEntry(storage)).toEqual({
      identity: expect.objectContaining({ uuid: UUID }),
      credential: token,
    })
  })

  it('restores at startup from secure storage alone, then authorizes requests', async () => {
    const token = credential(1_800_000_000)
    const upstream = fakeUpstream((call) =>
      call.url.endsWith('/authentication/v1/')
        ? json({ token, uuid: UUID })
        : json({ mfaEnable: false }),
    )
    const storage = fakeSecureStorage()
    await createMobileClient(storage, upstream.fetch).login({
      username: 'S123456',
      password: 'secret',
    })
    upstream.calls.length = 0

    const restarted = createMobileClient(storage, upstream.fetch)
    const identity = await restarted.restore()

    expect(upstream.calls).toHaveLength(0)
    expect(identity?.uuid).toBe(UUID)
    expect(identity?.expiresAt).toBe(jwtExpiry(token))

    await restarted.getMfaStatus('S123456')
    expect(upstream.calls).toHaveLength(1)
    expect(new Headers(upstream.calls[0]!.init.headers).get('authorization')).toBe(token)
  })

  it('wipes the secure entry when the upstream ends the session', async () => {
    const token = credential(1_800_000_000)
    const upstream = fakeUpstream((call) =>
      call.url.endsWith('/authentication/v1/')
        ? json({ token, uuid: UUID })
        : json({ message: 'invalid or expired' }, 401),
    )
    const storage = fakeSecureStorage()
    const client = createMobileClient(storage, upstream.fetch)
    await client.login({ username: 'S123456', password: 'secret' })

    await expect(client.getMfaStatus('S123456')).rejects.toBeInstanceOf(SessionEndedError)

    expect(storage.values.has(SESSION_KEY)).toBe(false)
    expect(client.session()).toBeNull()
  })
})
