import { describe, expect, it, vi } from 'vitest'
import {
  asLevelId,
  asModuleId,
  asOfferId,
  asStudentUuid,
  browserSessionStore,
  cookieAuth,
  createProgresClient,
  InvalidCredentialsError,
  jwtExpiry,
  RequestTimeoutError,
  SESSION_STORAGE_KEY,
  SessionEndedError,
  TooManyAttemptsError,
  tokenAuth,
  UpstreamError,
  type AppealMotive,
  type CredentialStore,
  type FetchLike,
  type SessionIdentity,
  type SessionStore,
  type StorageLike,
} from '@progres/client'

const UUID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'

/** A JWT-shaped string carrying only the claims the client reads. */
const credential = (exp: number): string =>
  [
    'eyJhbGciOiJIUzI1NiJ9',
    btoa(JSON.stringify({ exp, iat: exp - 86_400 }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, ''),
    'signature',
  ].join('.')

interface RecordedCall {
  readonly url: string
  readonly init: RequestInit
  readonly body: unknown
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })

/** The upstream seam: a fake MESRS that records what the client sent. */
const fakeUpstream = (
  respond: (call: RecordedCall, index: number) => Response | Promise<Response>,
) => {
  const calls: RecordedCall[] = []
  const fetch: FetchLike = async (url, init = {}) => {
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : null
    const call: RecordedCall = { url, init, body }
    calls.push(call)
    return respond(call, calls.length - 1)
  }
  return { calls, fetch }
}

/** The browser store seam: identity only, held in memory for the test. */
const memoryStore = (): SessionStore & { readonly saved: SessionIdentity | null } => {
  let saved: SessionIdentity | null = null
  return {
    load: () => saved,
    save: (identity) => {
      saved = identity
    },
    clear: () => {
      saved = null
    },
    get saved() {
      return saved
    },
  }
}

const EXPIRES_AT = 1_800_000_000

describe('sign-in', () => {
  it('posts the password to the same-origin proxy and returns the stored identity', async () => {
    const upstream = fakeUpstream(() =>
      json({
        token: credential(EXPIRES_AT),
        uuid: UUID,
        userId: 42,
        idIndividu: 7,
        etablissementId: 3,
        userName: 'Amina',
        expirationDate: '2027-01-15T11:33:20Z',
      }),
    )
    const store = memoryStore()
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store,
      fetch: upstream.fetch,
    })

    const identity = await client.login({ username: 'S123456', password: 'secret' })

    expect(upstream.calls.map((call) => call.url)).toEqual(['/api/authentication/v1/'])
    expect(upstream.calls[0]?.body).toEqual({ username: 'S123456', password: 'secret' })
    expect(identity).toEqual({
      uuid: UUID,
      individualId: 7,
      establishmentId: 3,
      userId: 42,
      userName: 'Amina',
      matricule: 'S123456',
      expiresAt: EXPIRES_AT * 1000,
    })
    expect(store.saved).toEqual(identity)
  })

  it('never keeps the Credential in the identity or the browser store', async () => {
    const token = credential(EXPIRES_AT)
    const upstream = fakeUpstream(() => json({ token, uuid: UUID, userName: 'Amina' }))
    const store = memoryStore()
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store,
      fetch: upstream.fetch,
    })

    const identity = await client.login({ username: 'S123456', password: 'secret' })

    expect(JSON.stringify(identity)).not.toContain(token)
    expect(JSON.stringify(store.saved)).not.toContain(token)
    expect(JSON.stringify(client.session())).not.toContain(token)
  })

  it('never lets a login expiry field disagree with the Credential in either direction', async () => {
    for (const expirationDate of ['2031-01-01T00:00:00Z', '2020-01-01T00:00:00Z']) {
      const upstream = fakeUpstream(() =>
        json({ token: credential(EXPIRES_AT), uuid: UUID, expirationDate }),
      )
      const client = createProgresClient({
        baseUrls: { progres: '' },
        auth: cookieAuth(),
        store: memoryStore(),
        fetch: upstream.fetch,
      })

      const identity = await client.login({ username: 'S123456', password: 'secret' })

      expect(identity.expiresAt, expirationDate).toBe(EXPIRES_AT * 1000)
    }
  })

  it('prefers the Credential expiry over the login response field', async () => {
    const upstream = fakeUpstream(() =>
      json({
        token: credential(EXPIRES_AT),
        uuid: UUID,
        expirationDate: '2031-01-01T00:00:00Z',
      }),
    )
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store: memoryStore(),
      fetch: upstream.fetch,
    })

    const identity = await client.login({ username: 'S123456', password: 'secret' })

    expect(identity.expiresAt).toBe(EXPIRES_AT * 1000)
  })

  it('falls back to the login expiry field when the proxy stripped the Credential', async () => {
    const upstream = fakeUpstream(() =>
      json({ uuid: UUID, expirationDate: '2027-01-15T11:33:20Z' }),
    )
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store: memoryStore(),
      fetch: upstream.fetch,
    })

    const identity = await client.login({ username: 'S123456', password: 'secret' })

    expect(identity.expiresAt).toBe(Date.parse('2027-01-15T11:33:20Z'))
  })
})

describe('named failures', () => {
  const clientFor = (respond: (call: RecordedCall) => Response) => {
    const upstream = fakeUpstream(respond)
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store: memoryStore(),
      fetch: upstream.fetch,
    })
    return client
  }

  it('raises the same error for a wrong password and a rejected second factor', async () => {
    const client = clientFor(() => json({}, 403))

    await expect(client.login({ username: 'S123456', password: 'wrong' })).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    )
    await expect(
      client.login({ username: 'S123456', password: 'correct', code: '000000' }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError)
  })

  it('raises the rate-limit error on 429 with the retry hint', async () => {
    const client = clientFor(
      () =>
        new Response(JSON.stringify({ error: 'too_many_attempts' }), {
          status: 429,
          headers: { 'retry-after': '120' },
        }),
    )

    const failure = await client.login({ username: 'S123456', password: 'secret' }).catch((e) => e)

    expect(failure).toBeInstanceOf(TooManyAttemptsError)
    expect(failure.retryAfterSeconds).toBe(120)
  })

  it('raises the rate-limit error when the status check is limited', async () => {
    const client = clientFor(() => json({ error: 'too_many_attempts' }, 429))

    await expect(client.getMfaStatus('S123456')).rejects.toBeInstanceOf(TooManyAttemptsError)
  })

  it('raises the upstream error for any other rejection, never the credential one', async () => {
    const client = clientFor(() => json({ error: 'bad request' }, 400))

    await expect(client.login({ username: 'S123456', password: 'secret' })).rejects.toBeInstanceOf(
      UpstreamError,
    )
  })
})

describe('retries and timeouts', () => {
  it('retries a network failure and succeeds on the next attempt', async () => {
    let attempts = 0
    const upstream = fakeUpstream(() => {
      attempts += 1
      if (attempts === 1) throw new TypeError('fetch failed')
      return json({ mfaEnable: false })
    })
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store: memoryStore(),
      fetch: upstream.fetch,
    })

    await expect(client.getMfaStatus('S123456')).resolves.toBe(false)
    expect(attempts).toBe(2)
  })

  it('gives up after two retries when every attempt fails at the network level', async () => {
    let attempts = 0
    const fetch: FetchLike = async () => {
      attempts += 1
      throw new TypeError('fetch failed')
    }
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store: memoryStore(),
      fetch,
    })

    await expect(client.login({ username: 'S123456', password: 'secret' })).rejects.toBeInstanceOf(
      UpstreamError,
    )
    expect(attempts).toBe(3)
  })

  it('retries a 5xx at most twice, then reports the upstream error', async () => {
    const upstream = fakeUpstream(() => json({}, 503))
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store: memoryStore(),
      fetch: upstream.fetch,
    })

    await expect(client.getMfaStatus('S123456')).rejects.toBeInstanceOf(UpstreamError)
    expect(upstream.calls).toHaveLength(3)
  })

  it('does not retry a 4xx', async () => {
    const upstream = fakeUpstream(() => json({}, 400))
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store: memoryStore(),
      fetch: upstream.fetch,
    })

    await expect(client.login({ username: 'S123456', password: 'secret' })).rejects.toBeInstanceOf(
      UpstreamError,
    )
    expect(upstream.calls).toHaveLength(1)
  })

  it('cancels a timed-out request and does not retry it', async () => {
    let attempts = 0
    const observed: { signal: AbortSignal | null } = { signal: null }
    const fetch: FetchLike = (_url, init) => {
      attempts += 1
      observed.signal = init?.signal ?? null
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        )
      })
    }
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store: memoryStore(),
      fetch,
      timeoutMs: 20,
    })

    await expect(client.getMfaStatus('S123456')).rejects.toBeInstanceOf(RequestTimeoutError)
    expect(attempts).toBe(1)
    expect(observed.signal?.aborted).toBe(true)
  })
})

describe('session end by expiry', () => {
  it('does not end a session whose expiry is beyond the timer cap', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-10-29T00:00:00Z'))
    try {
      const expiresAt = Math.floor(Date.now() / 1000) + 60 * 24 * 60 * 60
      const upstream = fakeUpstream(() =>
        json({ token: credential(expiresAt), uuid: UUID }),
      )
      const client = createProgresClient({
        baseUrls: { progres: '' },
        auth: cookieAuth(),
        store: memoryStore(),
        fetch: upstream.fetch,
      })
      const ended = vi.fn()
      client.onSessionEnded(ended)
      await client.login({ username: 'S123456', password: 'secret' })

      await vi.advanceTimersByTimeAsync(2_147_483_647)

      expect(ended).not.toHaveBeenCalled()
      expect(client.session()).not.toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('applies the 60-second rule on web from the proxy-supplied expiry alone', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-10-29T00:00:00Z'))
    try {
      const expiresAt = Math.floor(Date.now() / 1000) + 120
      // What the web proxy sends after moving the Credential into the cookie: no token, and
      // `expirationDate` is the JWT `exp` it just read, in ISO form.
      const upstream = fakeUpstream(() =>
        json({ uuid: UUID, expirationDate: new Date(expiresAt * 1000).toISOString() }),
      )
      const client = createProgresClient({
        baseUrls: { progres: '' },
        auth: cookieAuth(),
        store: memoryStore(),
        fetch: upstream.fetch,
      })
      const ended = vi.fn()
      client.onSessionEnded(ended)

      const identity = await client.login({ username: 'S123456', password: 'secret' })
      expect(identity.expiresAt).toBe(expiresAt * 1000)

      await vi.advanceTimersByTimeAsync(59_000)
      expect(ended).not.toHaveBeenCalled()

      await vi.advanceTimersByTimeAsync(1_000)
      expect(ended).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('ends the session 60 seconds before the Credential expires, once', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-10-29T00:00:00Z'))
    try {
      const expiresAt = Math.floor(Date.now() / 1000) + 120
      const upstream = fakeUpstream(() =>
        json({ token: credential(expiresAt), uuid: UUID }),
      )
      const store = memoryStore()
      const client = createProgresClient({
        baseUrls: { progres: '' },
        auth: cookieAuth(),
        store,
        fetch: upstream.fetch,
      })
      const ended = vi.fn()
      client.onSessionEnded(ended)

      await client.login({ username: 'S123456', password: 'secret' })

      await vi.advanceTimersByTimeAsync(59_000)
      expect(ended).not.toHaveBeenCalled()

      await vi.advanceTimersByTimeAsync(1_000)
      expect(ended).toHaveBeenCalledTimes(1)
      expect(client.session()).toBeNull()
      expect(store.saved).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('restore at startup', () => {
  const storedIdentity = (expiresAt: number | null): SessionIdentity => ({
    uuid: asStudentUuid(UUID),
    individualId: 7,
    establishmentId: 3,
    userId: 42,
    userName: 'Amina',
    expiresAt,
  })

  const storeWith = (identity: SessionIdentity | null) => {
    let saved = identity
    const store: SessionStore = {
      load: () => saved,
      save: (next) => {
        saved = next
      },
      clear: () => {
        saved = null
      },
    }
    return store
  }

  it('reads the stored identity without calling the upstream', async () => {
    const stored = storedIdentity(Date.now() + 60 * 60 * 1000)
    const upstream = fakeUpstream(() => json({}, 500))
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store: storeWith(stored),
      fetch: upstream.fetch,
    })

    await expect(client.restore()).resolves.toEqual(stored)
    expect(upstream.calls).toHaveLength(0)
  })

  it('keeps the matricule the student typed across a reload, for the card', async () => {
    const stored: SessionIdentity = {
      ...storedIdentity(Date.now() + 60 * 60 * 1000),
      matricule: '2026 16 0481742',
    }
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store: storeWith(stored),
      fetch: fakeUpstream(() => json({}, 500)).fetch,
    })

    await expect(client.restore()).resolves.toMatchObject({ matricule: '2026 16 0481742' })
  })

  it('is signed out when the store is empty, still without a request', async () => {
    const upstream = fakeUpstream(() => json({}, 500))
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store: storeWith(null),
      fetch: upstream.fetch,
    })

    await expect(client.restore()).resolves.toBeNull()
    expect(upstream.calls).toHaveLength(0)
  })

  it('is signed out and clears the store when the session ends within 60 seconds', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-10-29T00:00:00Z'))
    try {
      const stored = storedIdentity(Date.now() + 59_000)
      const store = storeWith(stored)
      const upstream = fakeUpstream(() => json({}, 500))
      const client = createProgresClient({
        baseUrls: { progres: '' },
        auth: cookieAuth(),
        store,
        fetch: upstream.fetch,
      })

      await expect(client.restore()).resolves.toBeNull()
      expect(await store.load()).toBeNull()
      expect(upstream.calls).toHaveLength(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('treats an unknown expiry as signed in', async () => {
    const stored = storedIdentity(null)
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store: storeWith(stored),
      fetch: fakeUpstream(() => json({}, 500)).fetch,
    })

    await expect(client.restore()).resolves.toEqual(stored)
  })
})

describe('browser session store', () => {
  const fakeStorage = (): StorageLike & { readonly values: Map<string, string> } => {
    const values = new Map<string, string>()
    return {
      values,
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => {
        values.set(key, value)
      },
      removeItem: (key) => {
        values.delete(key)
      },
    }
  }

  it('holds identity only, never a Credential', async () => {
    const storage = fakeStorage()
    const store = browserSessionStore(storage)
    await store.save({
      uuid: asStudentUuid(UUID),
      individualId: 7,
      establishmentId: 3,
      userId: 42,
      userName: 'Amina',
      expiresAt: 1_800_000_000_000,
    })

    const raw = storage.values.get(SESSION_STORAGE_KEY) ?? ''
    expect(raw).not.toContain('token')
    expect(await store.load()).toMatchObject({ uuid: UUID })
  })

  it('rejects a stored entry whose uuid is not a non-empty string', async () => {
    const storage = fakeStorage()
    const store = browserSessionStore(storage)

    for (const uuid of [42, '', null]) {
      storage.values.set(
        SESSION_STORAGE_KEY,
        JSON.stringify({ uuid, userId: 42, expiresAt: 1_800_000_000_000 }),
      )
      expect(await store.load()).toBeNull()
    }
  })

  it('rejects a stored entry whose uuid is malformed', async () => {
    const storage = fakeStorage()
    storage.values.set(
      SESSION_STORAGE_KEY,
      JSON.stringify({ uuid: 'not-a-uuid', expiresAt: 1_800_000_000_000 }),
    )

    expect(await browserSessionStore(storage).load()).toBeNull()
  })

  it('treats a corrupt entry as signed out and clears it', async () => {
    const storage = fakeStorage()
    storage.values.set(SESSION_STORAGE_KEY, '{nope')
    const store = browserSessionStore(storage)

    expect(await store.load()).toBeNull()
    await store.clear()
    expect(storage.values.has(SESSION_STORAGE_KEY)).toBe(false)
  })
})

describe('session end', () => {
  const signedIn = (respond: (call: RecordedCall, index: number) => Promise<Response> | Response) => {
    const upstream = fakeUpstream((call, index) =>
      call.url === '/api/authentication/v1/'
        ? json({ token: credential(EXPIRES_AT), uuid: UUID })
        : respond(call, index),
    )
    const store = memoryStore()
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store,
      fetch: upstream.fetch,
    })
    return { client, store, upstream }
  }

  it('does not end a live session on a 403', async () => {
    const { client, store } = signedIn(() => json({}, 403))
    const ended = vi.fn()
    client.onSessionEnded(ended)
    await client.login({ username: 'S123456', password: 'secret' })

    await expect(client.getMfaStatus('S123456')).rejects.toBeInstanceOf(UpstreamError)
    expect(ended).not.toHaveBeenCalled()
    expect(store.saved).not.toBeNull()
    expect(client.session()).not.toBeNull()
  })

  it('does not end a live session on a 400', async () => {
    const { client, store } = signedIn(() => json({}, 400))
    const ended = vi.fn()
    client.onSessionEnded(ended)
    await client.login({ username: 'S123456', password: 'secret' })

    await expect(client.getMfaStatus('S123456')).rejects.toBeInstanceOf(UpstreamError)
    expect(ended).not.toHaveBeenCalled()
    expect(store.saved).not.toBeNull()
  })

  it('ends the session once when two requests fail with 401 together', async () => {
    const { client, store, upstream } = signedIn(() => json({}, 401))
    const ended = vi.fn()
    client.onSessionEnded(ended)
    await client.login({ username: 'S123456', password: 'secret' })

    const results = await Promise.allSettled([
      client.getMfaStatus('S123456'),
      client.getMfaStatus('S123456'),
    ])

    const reasons = results.map((result) => (result.status === 'rejected' ? result.reason : null))
    for (const reason of reasons) expect(reason).toBeInstanceOf(SessionEndedError)
    expect(ended).toHaveBeenCalledTimes(1)
    expect(store.saved).toBeNull()
    expect(client.session()).toBeNull()
    // Sign-in plus the two failed requests: a 401 is never retried.
    expect(upstream.calls).toHaveLength(3)
  })

  it('rejects a request still in flight with the session-ended error, never retrying it', async () => {
    let hangingAttempts = 0
    const { client } = signedIn((call) => {
      if (call.url.endsWith('/mfa/isMfaEnabled') && hangingAttempts === 0) {
        hangingAttempts += 1
        return new Promise<Response>((_resolve, reject) => {
          call.init.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          )
        })
      }
      return json({}, 401)
    })
    const ended = vi.fn()
    client.onSessionEnded(ended)
    await client.login({ username: 'S123456', password: 'secret' })

    const inFlight = client.getMfaStatus('S123456')
    await Promise.resolve()
    const fails = client.getMfaStatus('S123456')

    await expect(inFlight).rejects.toBeInstanceOf(SessionEndedError)
    await expect(fails).rejects.toBeInstanceOf(SessionEndedError)
    expect(hangingAttempts).toBe(1)
    expect(ended).toHaveBeenCalledTimes(1)
  })

  it('never ends the session because a sign-in failed', async () => {
    let signInFails = false
    const upstream = fakeUpstream(() =>
      signInFails ? json({}, 401) : json({ token: credential(EXPIRES_AT), uuid: UUID }),
    )
    const store = memoryStore()
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store,
      fetch: upstream.fetch,
    })
    const ended = vi.fn()
    client.onSessionEnded(ended)

    await client.login({ username: 'S123456', password: 'secret' })
    signInFails = true

    await expect(client.login({ username: 'S123456', password: 'secret' })).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    )
    expect(ended).not.toHaveBeenCalled()
    expect(store.saved).not.toBeNull()
    expect(client.session()).not.toBeNull()
  })

  it('retries the store clear once when the first clear fails', async () => {
    let saved: SessionIdentity | null = null
    let clearCalls = 0
    const store: SessionStore = {
      load: () => saved,
      save: (identity) => {
        saved = identity
      },
      clear: () => {
        clearCalls += 1
        if (clearCalls === 1) throw new Error('storage unavailable')
        saved = null
      },
    }
    const upstream = fakeUpstream((call) =>
      call.url === '/api/authentication/v1/'
        ? json({ token: credential(EXPIRES_AT), uuid: UUID })
        : json({}, 401),
    )
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store,
      fetch: upstream.fetch,
    })

    await client.login({ username: 'S123456', password: 'secret' })
    await expect(client.getMfaStatus('S123456')).rejects.toBeInstanceOf(SessionEndedError)

    expect(clearCalls).toBe(2)
    expect(await store.load()).toBeNull()
    expect(await client.restore()).toBeNull()
  })

  it('does not rehydrate a stale entry after a session ended on purpose', async () => {
    let saved: SessionIdentity | null = null
    let clearCalls = 0
    const store: SessionStore = {
      load: () => saved,
      save: (identity) => {
        saved = identity
      },
      clear: () => {
        clearCalls += 1
        throw new Error('storage unavailable')
      },
    }
    const upstream = fakeUpstream((call) =>
      call.url === '/api/authentication/v1/'
        ? json({ token: credential(EXPIRES_AT), uuid: UUID })
        : json({}, 401),
    )
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store,
      fetch: upstream.fetch,
    })

    await client.login({ username: 'S123456', password: 'secret' })
    await expect(client.getMfaStatus('S123456')).rejects.toBeInstanceOf(SessionEndedError)

    expect(clearCalls).toBeGreaterThanOrEqual(2)
    expect(saved).not.toBeNull()
    expect(await client.restore()).toBeNull()
    expect(client.session()).toBeNull()
  })

  it('ignores a stale 401 that arrives after a new sign-in', async () => {
    const pending: { resolve: ((response: Response) => void) | null } = { resolve: null }
    let statusCalls = 0
    const upstream = fakeUpstream((call) => {
      if (call.url === '/api/authentication/v1/') {
        return json({ token: credential(EXPIRES_AT), uuid: UUID })
      }
      statusCalls += 1
      if (statusCalls === 1) {
        return new Promise<Response>((resolve) => {
          pending.resolve = resolve
        })
      }
      return json({}, 401)
    })
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store: memoryStore(),
      fetch: upstream.fetch,
    })
    const ended = vi.fn()
    client.onSessionEnded(ended)

    await client.login({ username: 'S123456', password: 'secret' })
    const stale = client.getMfaStatus('S123456')
    await Promise.resolve()
    await expect(client.getMfaStatus('S123456')).rejects.toBeInstanceOf(SessionEndedError)

    const fresh = await client.login({ username: 'S123456', password: 'secret' })
    pending.resolve?.(json({}, 401))

    await expect(stale).rejects.toBeInstanceOf(SessionEndedError)
    expect(client.session()).toEqual(fresh)
    expect(ended).toHaveBeenCalledTimes(1)
  })

  it('keeps the fresh session alive when a 401 issued under the previous session lands after a new sign-in', async () => {
    const pending: { resolve: ((response: Response) => void) | null } = { resolve: null }
    let statusCalls = 0
    const upstream = fakeUpstream((call) => {
      if (call.url === '/api/authentication/v1/') {
        return json({ token: credential(EXPIRES_AT), uuid: UUID })
      }
      statusCalls += 1
      if (statusCalls === 1) {
        return new Promise<Response>((resolve) => {
          pending.resolve = resolve
        })
      }
      return json({ mfaEnable: false })
    })
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store: memoryStore(),
      fetch: upstream.fetch,
    })
    const ended = vi.fn()
    client.onSessionEnded(ended)

    await client.login({ username: 'S123456', password: 'first' })
    const stale = client.getMfaStatus('S123456')
    const fresh = await client.login({ username: 'S123456', password: 'second' })
    pending.resolve?.(json({}, 401))

    await expect(stale).rejects.toBeInstanceOf(SessionEndedError)
    expect(client.session()).toEqual(fresh)
    expect(ended).toHaveBeenCalledTimes(0)
  })

  it('reports a 401 from a signed-out request as an upstream error, not a session end', async () => {
    const { client } = signedIn(() => json({}, 401))
    const ended = vi.fn()
    client.onSessionEnded(ended)

    await expect(client.getMfaStatus('S123456')).rejects.toBeInstanceOf(UpstreamError)
    expect(ended).not.toHaveBeenCalled()
  })
})

describe('Credential expiry', () => {
  it('reads the exp claim from a base64url payload', () => {
    expect(jwtExpiry(credential(EXPIRES_AT))).toBe(EXPIRES_AT * 1000)
  })

  it('rejects a millisecond-scale exp instead of reading it as seconds', () => {
    expect(jwtExpiry(credential(1_800_000_000_000))).toBeNull()
    expect(jwtExpiry(credential(Number.MAX_SAFE_INTEGER))).toBeNull()
  })

  it('returns null for a malformed token or a missing claim', () => {
    expect(jwtExpiry('not-a-token')).toBeNull()
    expect(jwtExpiry('header.%%%.signature')).toBeNull()
    expect(jwtExpiry(`header.${btoa('{"iat":1}')}.signature`)).toBeNull()
    expect(jwtExpiry(`header.${btoa('{"exp":"soon"}')}.signature`)).toBeNull()
  })
})

describe('two-phase sign-in', () => {
  it('checks the second factor with the matricule alone and never caches the answer', async () => {
    const upstream = fakeUpstream(() => json({ mfaEnable: true }))
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store: memoryStore(),
      fetch: upstream.fetch,
    })

    await expect(client.getMfaStatus('S123456')).resolves.toBe(true)
    await expect(client.getMfaStatus('S123456')).resolves.toBe(true)

    expect(upstream.calls.map((call) => call.url)).toEqual([
      '/api/authentication/v1/mfa/isMfaEnabled',
      '/api/authentication/v1/mfa/isMfaEnabled',
    ])
    expect(upstream.calls[0]?.body).toEqual({ username: 'S123456' })
  })

  it('sends the second factor only when the caller supplies one', async () => {
    const upstream = fakeUpstream(() => json({ token: credential(EXPIRES_AT), uuid: UUID }))
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store: memoryStore(),
      fetch: upstream.fetch,
    })

    await client.login({ username: 'S123456', password: 'secret' })
    await client.login({ username: 'S123456', password: 'secret', code: '123456' })

    expect(upstream.calls[0]?.body).toEqual({ username: 'S123456', password: 'secret' })
    expect(upstream.calls[1]?.body).toEqual({
      username: 'S123456',
      password: 'secret',
      mfaKey: '123456',
    })
  })

  it('omits the second factor when the code is empty or whitespace', async () => {
    const upstream = fakeUpstream(() => json({ token: credential(EXPIRES_AT), uuid: UUID }))
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store: memoryStore(),
      fetch: upstream.fetch,
    })

    await client.login({ username: 'S123456', password: 'secret', code: '' })
    await client.login({ username: 'S123456', password: 'secret', code: '   ' })

    expect(upstream.calls[0]?.body).toEqual({ username: 'S123456', password: 'secret' })
    expect(upstream.calls[1]?.body).toEqual({ username: 'S123456', password: 'secret' })
  })
})

describe('token auth', () => {
  /** The mobile store seam: identity and Credential held together, in memory. */
  const tokenStore = (initial: { identity?: SessionIdentity; credential?: string } = {}) => {
    let identity = initial.identity ?? null
    let credential = initial.credential ?? null
    const store: SessionStore & CredentialStore = {
      load: () => identity,
      save: (next) => {
        identity = next
      },
      clear: () => {
        identity = null
        credential = null
      },
      loadCredential: () => credential,
      saveCredential: (next) => {
        credential = next
      },
      clearCredential: () => {
        credential = null
      },
    }
    return {
      store,
      get identity() {
        return identity
      },
      get credential() {
        return credential
      },
    }
  }

  const identity = (expiresAt: number | null): SessionIdentity => ({
    uuid: asStudentUuid(UUID),
    individualId: 7,
    establishmentId: 3,
    userId: 42,
    userName: 'Amina',
    expiresAt,
  })

  const authorization = (call: RecordedCall): string | null =>
    new Headers(call.init.headers).get('authorization')

  const mobileClient = (store: SessionStore & CredentialStore, fetch: FetchLike) =>
    createProgresClient({
      baseUrls: { progres: 'https://progres.mesrs.dz' },
      auth: tokenAuth(store),
      store,
      fetch,
    })

  it('sends the Credential as the raw authorization header, never a bearer, only after sign-in', async () => {
    const token = credential(EXPIRES_AT)
    const upstream = fakeUpstream((call) =>
      call.url.endsWith('/authentication/v1/')
        ? json({ token, uuid: UUID })
        : json({ mfaEnable: false }),
    )
    const memory = tokenStore()
    const client = mobileClient(memory.store, upstream.fetch)

    await client.login({ username: 'S123456', password: 'secret' })
    expect(authorization(upstream.calls[0]!)).toBeNull()

    await client.getMfaStatus('S123456')
    expect(authorization(upstream.calls[1]!)).toBe(token)
    expect(new Headers(upstream.calls[1]!.init.headers).get('authorization')).not.toMatch(
      /^bearer /i,
    )
  })

  it('restores the Credential from the store locally, with no network call', async () => {
    const token = credential(EXPIRES_AT)
    const upstream = fakeUpstream(() => json({}, 500))
    const memory = tokenStore({
      identity: identity(Date.now() + 60 * 60 * 1000),
      credential: token,
    })
    const client = mobileClient(memory.store, upstream.fetch)

    await expect(client.restore()).resolves.toEqual(memory.identity)
    expect(upstream.calls).toHaveLength(0)

    await expect(client.getMfaStatus('S123456')).rejects.toBeInstanceOf(UpstreamError)
    expect(authorization(upstream.calls[0]!)).toBe(token)
  })

  it('is signed out when the stored identity has no Credential, and clears the leftover', async () => {
    const upstream = fakeUpstream(() => json({}, 500))
    const memory = tokenStore({
      identity: identity(Date.now() + 60 * 60 * 1000),
    })
    const client = mobileClient(memory.store, upstream.fetch)

    await expect(client.restore()).resolves.toBeNull()
    expect(memory.identity).toBeNull()
    expect(memory.credential).toBeNull()
    expect(upstream.calls).toHaveLength(0)
  })

  it('clears an expired session and its Credential without a request', async () => {
    const upstream = fakeUpstream(() => json({}, 500))
    const memory = tokenStore({
      identity: identity(Date.now() - 1_000),
      credential: credential(EXPIRES_AT),
    })
    const client = mobileClient(memory.store, upstream.fetch)

    await expect(client.restore()).resolves.toBeNull()
    expect(memory.identity).toBeNull()
    expect(memory.credential).toBeNull()
    expect(upstream.calls).toHaveLength(0)
  })

  it('treats a stored identity with no expiry as expired, failing closed', async () => {
    const upstream = fakeUpstream(() => json({}, 500))
    const memory = tokenStore({
      identity: identity(null),
      credential: credential(EXPIRES_AT),
    })
    const client = mobileClient(memory.store, upstream.fetch)

    await expect(client.restore()).resolves.toBeNull()
    expect(memory.identity).toBeNull()
    expect(memory.credential).toBeNull()
    expect(upstream.calls).toHaveLength(0)
  })

  it('drops the Credential from memory and from the store when the session ends', async () => {
    const token = credential(EXPIRES_AT)
    const upstream = fakeUpstream((call) =>
      call.url.endsWith('/authentication/v1/')
        ? json({ token, uuid: UUID })
        : json({}, 401),
    )
    const memory = tokenStore()
    const client = mobileClient(memory.store, upstream.fetch)
    await client.login({ username: 'S123456', password: 'secret' })

    await expect(client.getMfaStatus('S123456')).rejects.toBeInstanceOf(SessionEndedError)
    expect(memory.credential).toBeNull()
    expect(memory.identity).toBeNull()

    await expect(client.getMfaStatus('S123456')).rejects.toBeInstanceOf(UpstreamError)
    expect(authorization(upstream.calls[2]!)).toBeNull()
  })

  it('never puts the Credential in the identity or the login result', async () => {
    const token = credential(EXPIRES_AT)
    const upstream = fakeUpstream(() => json({ token, uuid: UUID, userName: 'Amina' }))
    const memory = tokenStore()
    const client = mobileClient(memory.store, upstream.fetch)

    const identity = await client.login({ username: 'S123456', password: 'secret' })

    expect(JSON.stringify(identity)).not.toContain(token)
    expect(JSON.stringify(memory.identity)).not.toContain(token)
    expect(memory.credential).toBe(token)
  })

  it('leaves no Credential behind when the identity cannot be stored', async () => {
    const token = credential(EXPIRES_AT)
    let stored: string | null = null
    const store: SessionStore & CredentialStore = {
      load: () => null,
      save: () => {
        throw new Error('disk full')
      },
      clear: () => {
        stored = null
      },
      loadCredential: () => stored,
      saveCredential: (next) => {
        stored = next
      },
      clearCredential: () => {
        stored = null
      },
    }
    const upstream = fakeUpstream((call) =>
      call.url.endsWith('/authentication/v1/')
        ? json({ token, uuid: UUID })
        : json({ mfaEnable: false }),
    )
    const client = mobileClient(store, upstream.fetch)

    await expect(client.login({ username: 'S123456', password: 'secret' })).rejects.toThrow(
      'disk full',
    )

    expect(stored).toBeNull()
    await client.getMfaStatus('S123456')
    expect(authorization(upstream.calls[1]!)).toBeNull()
  })
})
describe('CGU acceptance', () => {
  const signedInWith = (
    respond: (call: RecordedCall, index: number) => Promise<Response> | Response,
  ) => {
    const upstream = fakeUpstream((call, index) =>
      call.url === '/api/authentication/v1/'
        ? json({ token: credential(EXPIRES_AT), uuid: UUID })
        : respond(call, index),
    )
    const store = memoryStore()
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store,
      fetch: upstream.fetch,
    })
    return { client, upstream, store }
  }

  const studentUuid = asStudentUuid(UUID)

  it('reads the student record from the session uuid, with a plain GET', async () => {
    const { client, upstream } = signedInWith(() =>
      json({ id: 7, nomLatin: 'BENTALEB', accepter_cgu: true }),
    )
    await client.login({ username: 'S123456', password: 'secret' })

    const student = await client.getStudent(studentUuid)

    expect(upstream.calls[1]?.url).toBe(`/api/infos/bac/${UUID}/individu`)
    expect(upstream.calls[1]?.init.method).toBe('GET')
    expect(upstream.calls[1]?.body).toBeNull()
    expect(student.termsAccepted).toBe(true)
    expect(student.name.fr).toBe('BENTALEB')
  })

  it('reads a missing accepter_cgu as not accepted, so the gate blocks', async () => {
    const { client } = signedInWith(() => json({ id: 7, nomLatin: 'BENTALEB' }))
    await client.login({ username: 'S123456', password: 'secret' })

    await expect(client.getStudent(studentUuid)).resolves.toMatchObject({ termsAccepted: false })
  })

  it('accepts the terms with one write and no retry', async () => {
    const { client, upstream } = signedInWith(() => json({}))
    await client.login({ username: 'S123456', password: 'secret' })

    await client.acceptTerms(studentUuid)

    expect(upstream.calls[1]?.url).toBe(`/api/infos/acceptecgu/${UUID}`)
    expect(upstream.calls[1]?.init.method).toBe('POST')
    expect(upstream.calls).toHaveLength(2)
  })

  it('never retries the acceptance after a server error', async () => {
    const { client, upstream } = signedInWith(() => json({}, 500))
    await client.login({ username: 'S123456', password: 'secret' })

    await expect(client.acceptTerms(studentUuid)).rejects.toBeInstanceOf(UpstreamError)
    expect(upstream.calls).toHaveLength(2)
    expect(upstream.calls[1]?.url).toBe(`/api/infos/acceptecgu/${UUID}`)
  })

  it('never retries the acceptance after a network failure, which may have reached MESRS', async () => {
    let attempts = 0
    const { client } = signedInWith(() => {
      attempts += 1
      throw new TypeError('fetch failed')
    })
    await client.login({ username: 'S123456', password: 'secret' })

    const failure = await client.acceptTerms(studentUuid).catch((error) => error)

    expect(failure).toBeInstanceOf(UpstreamError)
    expect(failure.status).toBeNull()
    expect(attempts).toBe(1)
  })

  it('reports a refused acceptance without ending the session', async () => {
    const { client, store } = signedInWith(() => json({}, 403))
    await client.login({ username: 'S123456', password: 'secret' })

    await expect(client.acceptTerms(studentUuid)).rejects.toBeInstanceOf(UpstreamError)
    expect(client.session()).not.toBeNull()
    expect(store.saved).not.toBeNull()
  })

  it('does not end the session when the student record is forbidden', async () => {
    const { client, store } = signedInWith(() => json({}, 403))
    await client.login({ username: 'S123456', password: 'secret' })

    await expect(client.getStudent(studentUuid)).rejects.toBeInstanceOf(UpstreamError)
    expect(client.session()).not.toBeNull()
    expect(store.saved).not.toBeNull()
  })
})

describe('grade appeals', () => {
  const signedInWith = (
    respond: (call: RecordedCall, index: number) => Promise<Response> | Response,
  ) => {
    const upstream = fakeUpstream((call, index) =>
      call.url === '/api/authentication/v1/'
        ? json({ token: credential(EXPIRES_AT), uuid: UUID })
        : respond(call, index),
    )
    const store = memoryStore()
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store,
      fetch: upstream.fetch,
    })
    return { client, upstream, store }
  }

  const MISSING_EXAM = "Absence de la note de l'examen"
  const MARKING_ERROR = 'erreur de notation'
  const diaId = 12
  const moduleId = asModuleId(9)

  it('sends the exam appeal as one bodyless POST with the fixed French motive encoded once', async () => {
    const { client, upstream } = signedInWith(() => json({}))
    await client.login({ username: 'S123456', password: 'secret' })

    await client.appealExamGrade(diaId, moduleId, MISSING_EXAM)

    const call = upstream.calls[1]!
    expect(call.url).toBe(
      "/api/infos/noteExamens/dia/12/9/recours/Absence%20de%20la%20note%20de%20l'examen",
    )
    expect(call.init.method).toBe('POST')
    expect(call.init.body).toBeUndefined()
    expect(call.init.headers).toBeUndefined()
  })

  it('sends the continuous-assessment appeal to its own path with the second French motive', async () => {
    const { client, upstream } = signedInWith(() => json({}))
    await client.login({ username: 'S123456', password: 'secret' })

    await client.appealAssessmentGrade(diaId, moduleId, MARKING_ERROR)

    expect(upstream.calls[1]?.url).toBe(
      '/api/infos/noteCC/dia/12/9/recours/erreur%20de%20notation',
    )
    expect(upstream.calls[1]?.init.body).toBeUndefined()
  })

  it('removes the official label\'s trailing space before encoding it once', async () => {
    const { client, upstream } = signedInWith(() => json({}))
    await client.login({ username: 'S123456', password: 'secret' })

    await client.appealExamGrade(diaId, moduleId, `${MISSING_EXAM} ` as AppealMotive)

    expect(upstream.calls[1]?.url).toBe(
      "/api/infos/noteExamens/dia/12/9/recours/Absence%20de%20la%20note%20de%20l'examen",
    )
  })

  it('counts a 2xx as the only sent answer', async () => {
    const { client } = signedInWith(() => json({ relevant: 'upstream text' }))
    await client.login({ username: 'S123456', password: 'secret' })

    await expect(client.appealExamGrade(diaId, moduleId, MARKING_ERROR)).resolves.toBeUndefined()
  })

  it('does not retry the appeal after a server error, so no second appeal is filed', async () => {
    const { client, upstream } = signedInWith(() => json({}, 500))
    await client.login({ username: 'S123456', password: 'secret' })

    await expect(client.appealAssessmentGrade(diaId, moduleId, MARKING_ERROR)).rejects.toBeInstanceOf(
      UpstreamError,
    )

    expect(upstream.calls).toHaveLength(2)
    expect(upstream.calls[1]?.url).toBe('/api/infos/noteCC/dia/12/9/recours/erreur%20de%20notation')
  })

  it('does not retry the appeal after a network failure, which may have reached MESRS', async () => {
    let attempts = 0
    const { client } = signedInWith(() => {
      attempts += 1
      throw new TypeError('fetch failed')
    })
    await client.login({ username: 'S123456', password: 'secret' })

    const failure = await client.appealExamGrade(diaId, moduleId, MISSING_EXAM).catch((error) => error)

    expect(failure).toBeInstanceOf(UpstreamError)
    expect(failure.status).toBeNull()
    expect(attempts).toBe(1)
  })
})

const deferred = <T>(): {
  readonly promise: Promise<T>
  resolve(value: T): void
} => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

describe('deliberate session end', () => {
  const signedInClient = (
    respond: (call: RecordedCall, index: number) => Response | Promise<Response>,
  ) => {
    const upstream = fakeUpstream((call, index) =>
      call.url === '/api/authentication/v1/' ? json({ uuid: UUID }) : respond(call, index),
    )
    const store = memoryStore()
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store,
      fetch: upstream.fetch,
    })
    return { client, store, upstream }
  }

  it('ends the session on purpose, clears the store and fires once', async () => {
    const { client, store, upstream } = signedInClient(() => json({}, 500))
    const ended = vi.fn()
    client.onSessionEnded(ended)
    await client.login({ username: 'S123456', password: 'secret' })
    const callsBefore = upstream.calls.length

    await client.endSession()

    expect(client.session()).toBeNull()
    expect(store.saved).toBeNull()
    expect(ended).toHaveBeenCalledTimes(1)
    await expect(client.restore()).resolves.toBeNull()
    expect(upstream.calls).toHaveLength(callsBefore)
  })

  it('issues no later data request after the end', async () => {
    const { client, upstream } = signedInClient(() => json({}, 500))
    await client.login({ username: 'S123456', password: 'secret' })
    await client.endSession()
    const callsBefore = upstream.calls.length

    await expect(client.getStudent(asStudentUuid(UUID))).rejects.toBeInstanceOf(SessionEndedError)
    await expect(client.acceptTerms(asStudentUuid(UUID))).rejects.toBeInstanceOf(SessionEndedError)

    expect(upstream.calls).toHaveLength(callsBefore)
  })

  it('rejects an in-flight request even when its answer arrives after the end', async () => {
    const late = deferred<Response>()
    const { client } = signedInClient((call) =>
      call.url.endsWith('/mfa/isMfaEnabled') ? late.promise : json({}, 500),
    )
    await client.login({ username: 'S123456', password: 'secret' })

    const request = client.getMfaStatus('S123456')
    await Promise.resolve()
    await client.endSession()
    late.resolve(json({ mfaEnable: false }))

    await expect(request).rejects.toBeInstanceOf(SessionEndedError)
  })

  it('fires one event when a 401 and a deliberate end race', async () => {
    const late = deferred<Response>()
    const { client, store } = signedInClient((call) =>
      call.url.endsWith('/mfa/isMfaEnabled') ? late.promise : json({}, 500),
    )
    const ended = vi.fn()
    client.onSessionEnded(ended)
    await client.login({ username: 'S123456', password: 'secret' })

    const request = client.getMfaStatus('S123456')
    await Promise.resolve()
    await client.endSession()
    late.resolve(json({}, 401))

    await expect(request).rejects.toBeInstanceOf(SessionEndedError)
    expect(ended).toHaveBeenCalledTimes(1)
    expect(store.saved).toBeNull()
  })

  it('does not resurrect a sign-in that ended while it was saving', async () => {
    const saveGate = deferred<void>()
    let persisted: SessionIdentity | null = null
    let saving = (): void => undefined
    const savingStarted = new Promise<void>((resolve) => {
      saving = resolve
    })
    const store: SessionStore = {
      load: () => persisted,
      save: (identity) => {
        persisted = identity
        saving()
        return saveGate.promise
      },
      clear: () => {
        persisted = null
      },
    }
    const upstream = fakeUpstream(() => json({ uuid: UUID }))
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store,
      fetch: upstream.fetch,
    })
    const ended = vi.fn()
    client.onSessionEnded(ended)

    const signIn = client.login({ username: 'S123456', password: 'secret' })
    await savingStarted
    await client.endSession()
    saveGate.resolve()

    await expect(signIn).rejects.toBeInstanceOf(SessionEndedError)
    expect(persisted).toBeNull()
    expect(client.session()).toBeNull()
    expect(ended).not.toHaveBeenCalled()
  })
})
describe('academic reads for the year selector', () => {
  const signedInWith = (
    respond: (call: RecordedCall, index: number) => Promise<Response> | Response,
  ) => {
    const upstream = fakeUpstream((call, index) =>
      call.url === '/api/authentication/v1/'
        ? json({ token: credential(EXPIRES_AT), uuid: UUID })
        : respond(call, index),
    )
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store: memoryStore(),
      fetch: upstream.fetch,
    })
    return { client, upstream }
  }

  it('reads the enrollments of the signed-in student with a plain GET', async () => {
    const { client, upstream } = signedInWith(() =>
      json([{ id: 12, anneeAcademiqueCode: '2026-2027' }]),
    )
    await client.login({ username: 'S123456', password: 'secret' })

    const enrollments = await client.getEnrollments(asStudentUuid(UUID))

    expect(upstream.calls[1]?.url).toBe(`/api/infos/bac/${UUID}/dias`)
    expect(upstream.calls[1]?.init.method).toBe('GET')
    expect(enrollments.map((row) => row.yearCode)).toEqual(['2026-2027'])
  })

  it('reads the current academic year, and reads an empty answer as none', async () => {
    const { client, upstream } = signedInWith((call) =>
      call.url === '/api/infos/AnneeAcademiqueEncours'
        ? json({ id: 4, code: '2026-2027' })
        : json(null),
    )
    await client.login({ username: 'S123456', password: 'secret' })

    await expect(client.getCurrentYear()).resolves.toEqual({ id: 4, code: '2026-2027' })
    expect(upstream.calls[1]?.url).toBe('/api/infos/AnneeAcademiqueEncours')
    expect(upstream.calls[1]?.init.method).toBe('GET')

    const { client: empty } = signedInWith(() => json(null))
    await empty.login({ username: 'S123456', password: 'secret' })
    await expect(empty.getCurrentYear()).resolves.toBeNull()
  })

  it('reads the group and the section of one enrollment', async () => {
    const { client, upstream } = signedInWith(() =>
      json([{ id: 7, nomGroupePedagogique: 'Groupe 1', nomSection: 'Section B' }]),
    )
    await client.login({ username: 'S123456', password: 'secret' })

    const groups = await client.getGroups(42)

    expect(upstream.calls[1]?.url).toBe('/api/infos/dia/42/groups')
    expect(groups).toEqual([{ id: 7, name: 'Groupe 1', section: 'Section B', period: null }])
  })

  it('sends no academic read at all without a live session', async () => {
    const { client, upstream } = signedInWith(() => json([]))

    await expect(client.getEnrollments(asStudentUuid(UUID))).rejects.toBeInstanceOf(
      SessionEndedError,
    )
    await expect(client.getGroups(42)).rejects.toBeInstanceOf(SessionEndedError)
    await expect(client.getCurrentYear()).rejects.toBeInstanceOf(SessionEndedError)
    expect(upstream.calls).toHaveLength(0)
  })

  it('reports a failed academic read as an upstream error, never as data', async () => {
    const { client } = signedInWith(() => json({}, 403))
    await client.login({ username: 'S123456', password: 'secret' })

    await expect(client.getEnrollments(asStudentUuid(UUID))).rejects.toBeInstanceOf(UpstreamError)
  })
})

describe('the profile photo and the enrollments', () => {
  const signedInWith = (
    respond: (call: RecordedCall, index: number) => Response | Promise<Response>,
  ) => {
    const upstream = fakeUpstream((call, index) =>
      call.url === '/api/authentication/v1/'
        ? json({ token: credential(EXPIRES_AT), uuid: UUID })
        : respond(call, index),
    )

    const store = memoryStore()
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store,
      fetch: upstream.fetch,
    })
    return { client, upstream, store }
  }

  const studentUuid = asStudentUuid(UUID)

  const bytes = (body: string, contentType: string): Response =>
    new Response(new TextEncoder().encode(body), {
      status: 200,
      headers: { 'content-type': contentType },
    })

  it('reads the enrollments from the plural path and normalises them', async () => {
    const { client, upstream } = signedInWith(() =>
      json([
        {
          id: 11,
          uuid: '3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a',
          anneeAcademiqueCode: '2026-2027',
          niveauLibelleLongLt: 'Master 2',
          niveauLibelleLongAr: 'ماستر 2',
          llEtablissementLatin: 'USTHB',
          llEtablissementArabe: 'جامعة هواري بومدين',
          ofLlFiliere: 'Informatique',
        },
      ]),
    )
    await client.login({ username: 'S123456', password: 'secret' })

    const enrollments = await client.getEnrollments(studentUuid)

    expect(upstream.calls[1]?.url).toBe(`/api/infos/bac/${UUID}/dias`)
    expect(upstream.calls[1]?.init.method).toBe('GET')
    expect(enrollments).toHaveLength(1)
    expect(enrollments[0]).toMatchObject({
      yearCode: '2026-2027',
      level: { fr: 'Master 2', ar: 'ماستر 2' },
      institution: { fr: 'USTHB', ar: 'جامعة هواري بومدين' },
    })
  })

  it('reads the registration number and the establishment id as sent', async () => {
    const { client } = signedInWith(() =>
      json([{ id: 5, etablissementId: 3, numeroInscription: ' 20241234567 ' }, { id: 6 }]),
    )
    await client.login({ username: 'S123456', password: 'secret' })

    const [first, second] = await client.getEnrollments(studentUuid)

    expect(first).toMatchObject({ establishmentId: 3, registrationNumber: ' 20241234567 ' })
    expect(second).toMatchObject({ establishmentId: null, registrationNumber: null })
  })

  it('answers no enrollments when MESRS answers nothing', async () => {
    const { client } = signedInWith(() => json(null))

    await client.login({ username: 'S123456', password: 'secret' })

    await expect(client.getEnrollments(studentUuid)).resolves.toEqual([])
  })

  it('answers the photo as a data URL the markup can show', async () => {
    const { client, upstream } = signedInWith(() => bytes('hello', 'image/png'))

    await client.login({ username: 'S123456', password: 'secret' })
    const photo = await client.getStudentPhoto(studentUuid)

    expect(upstream.calls[1]?.url).toBe(`/api/infos/image/${UUID}`)
    expect(upstream.calls[1]?.init.method).toBe('GET')
    expect(photo).toBe('data:image/png;base64,aGVsbG8=')
  })

  it('encodes raw binary JPEG bytes once as a data URL', async () => {
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])
    const expectedBase64 = btoa(String.fromCharCode(...jpegBytes))
    const { client } = signedInWith(
      () =>
        new Response(jpegBytes, {
          status: 200,
          headers: { 'content-type': 'image/jpeg' },
        }),
    )

    await client.login({ username: 'S123456', password: 'secret' })
    const photo = await client.getStudentPhoto(studentUuid)

    expect(photo).toBe(`data:image/jpeg;base64,${expectedBase64}`)
  })

  it('does not double-encode the base64 JPEG text MESRS sends with image/jpeg', async () => {
    // Captured wire shape (docs/research/mesrs-authenticated-shapes.md, R3 image):
    // MESRS labels base64 JPEG text as `image/jpeg;charset=UTF-8`.
    const jpegBytes = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    ])
    const base64Jpeg = btoa(String.fromCharCode(...jpegBytes))
    const { client } = signedInWith(() =>
      bytes(`${base64Jpeg}\n`, 'image/jpeg;charset=UTF-8'),
    )

    await client.login({ username: 'S123456', password: 'secret' })
    const photo = await client.getStudentPhoto(studentUuid)

    expect(photo).toBe(`data:image/jpeg;base64,${base64Jpeg}`)
    const decoded = atob((photo ?? '').split(',')[1] ?? '')
    expect([decoded.charCodeAt(0), decoded.charCodeAt(1), decoded.charCodeAt(2)]).toEqual([
      0xff, 0xd8, 0xff,
    ])
  })

  it('does not double-encode base64 PNG text', async () => {
    const pngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ])
    const base64Png = btoa(String.fromCharCode(...pngBytes))
    const { client } = signedInWith(() => bytes(base64Png, 'image/png;charset=UTF-8'))
    await client.login({ username: 'S123456', password: 'secret' })

    expect(await client.getStudentPhoto(studentUuid)).toBe(`data:image/png;base64,${base64Png}`)
  })

  it('answers no photo when MESRS has none on file', async () => {
    const { client } = signedInWith(() => json({}, 404))

    await client.login({ username: 'S123456', password: 'secret' })

    await expect(client.getStudentPhoto(studentUuid)).resolves.toBeNull()
  })

  it('answers no photo when the body is empty or not an image', async () => {
    const empty = signedInWith(() => bytes('', 'image/jpeg'))
    const notAnImage = signedInWith(() => bytes('{"error":"none"}', 'application/json'))
    await empty.client.login({ username: 'S123456', password: 'secret' })
    await notAnImage.client.login({ username: 'S123456', password: 'secret' })

    await expect(empty.client.getStudentPhoto(studentUuid)).resolves.toBeNull()
    await expect(notAnImage.client.getStudentPhoto(studentUuid)).resolves.toBeNull()
  })

  it('refuses a server error rather than pretending there is no photo or no enrollment', async () => {
    const photo = signedInWith(() => json({}, 500))
    const enrollments = signedInWith(() => json({}, 500))
    await photo.client.login({ username: 'S123456', password: 'secret' })
    await enrollments.client.login({ username: 'S123456', password: 'secret' })

    await expect(photo.client.getStudentPhoto(studentUuid)).rejects.toBeInstanceOf(UpstreamError)
    await expect(enrollments.client.getEnrollments(studentUuid)).rejects.toBeInstanceOf(
      UpstreamError,
    )
    // One attempt plus the two allowed retries, as for any read.
    expect(photo.upstream.calls).toHaveLength(4)
    expect(enrollments.upstream.calls).toHaveLength(4)
  })

  it('sends no photo or enrollment request once the session ended', async () => {
    const { client, upstream } = signedInWith(() => json({}))
    await client.login({ username: 'S123456', password: 'secret' })
    await client.endSession()
    const callsBefore = upstream.calls.length

    await expect(client.getStudentPhoto(studentUuid)).rejects.toBeInstanceOf(SessionEndedError)
    await expect(client.getEnrollments(studentUuid)).rejects.toBeInstanceOf(SessionEndedError)
    expect(upstream.calls).toHaveLength(callsBefore)
  })

  describe('establishment logo', () => {
    const jpegBase64 = btoa(
      String.fromCharCode(0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01),
    )
    const pngBase64 = btoa(
      String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d),
    )

    const logoOf = async (respond: () => Response | Promise<Response>) => {
      const { client, upstream } = signedInWith(respond)
      await client.login({ username: 'S123456', password: 'secret' })
      return { client, upstream }
    }

    it('reads the read-only logo route and answers a base64 JSON string as a data URL', async () => {
      const { client, upstream } = await logoOf(() => json(jpegBase64))

      expect(await client.getEstablishmentLogo(3)).toBe(`data:image/jpeg;base64,${jpegBase64}`)
      expect(upstream.calls[1]?.url).toBe('/api/infos/logoEtablissement/3')
      expect(upstream.calls[1]?.init.method).toBe('GET')
    })

    it('takes the image type from the bytes, with or without a data: prefix or a JSON wrapper', async () => {
      const raw = await logoOf(() => bytes(pngBase64, 'text/plain'))
      expect(await raw.client.getEstablishmentLogo(3)).toBe(`data:image/png;base64,${pngBase64}`)

      const prefixed = await logoOf(() => json(`data:image/jpeg;base64,${pngBase64}`))
      expect(await prefixed.client.getEstablishmentLogo(3)).toBe(
        `data:image/png;base64,${pngBase64}`,
      )

      const wrapped = await logoOf(() => json(`${jpegBase64.slice(0, 8)}\n${jpegBase64.slice(8)}`))
      expect(await wrapped.client.getEstablishmentLogo(3)).toBe(
        `data:image/jpeg;base64,${jpegBase64}`,
      )
    })

    it('answers null for an empty, non-image, oversized or failed answer', async () => {
      const cases: Array<() => Response> = [
        () => json(''),
        () => json(null),
        () => json({ error: 'none' }),
        () => json('aGVsbG8gd29ybGQ='),
        () => json(`data:text/html;base64,${btoa('<script>x</script>')}`),
        () => json('not base64 at all !!'),
        () => json(`${jpegBase64}${'A'.repeat(1_000_001)}`),
        () => bytes('', 'application/json'),
        () => json({}, 404),
        () => json({}, 403),
        () => json({}, 500),
      ]
      for (const respond of cases) {
        const { client } = await logoOf(respond)
        await expect(client.getEstablishmentLogo(3)).resolves.toBeNull()
      }
    })

    it('answers null when the network fails, but still ends the session on a 401', async () => {
      const down = await logoOf(() => {
        throw new TypeError('offline')
      })
      await expect(down.client.getEstablishmentLogo(3)).resolves.toBeNull()

      const rejected = await logoOf(() => json({}, 401))
      await expect(rejected.client.getEstablishmentLogo(3)).rejects.toBeInstanceOf(
        SessionEndedError,
      )
      expect(rejected.client.session()).toBeNull()
    })

    it('sends nothing once the session ended', async () => {
      const { client, upstream } = await logoOf(() => json(jpegBase64))
      await client.endSession()
      const callsBefore = upstream.calls.length

      await expect(client.getEstablishmentLogo(3)).rejects.toBeInstanceOf(SessionEndedError)
      expect(upstream.calls).toHaveLength(callsBefore)
    })
  })
})

describe('timetable and exam schedule reads', () => {
  const signedInWith = (
    respond: (call: RecordedCall, index: number) => Promise<Response> | Response,
  ) => {
    const upstream = fakeUpstream((call, index) =>
      call.url === '/api/authentication/v1/'
        ? json({ token: credential(EXPIRES_AT), uuid: UUID })
        : respond(call, index),
    )
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store: memoryStore(),
      fetch: upstream.fetch,
    })
    return { client, upstream }
  }

  it('reads the weekly timetable of one enrollment with a plain GET', async () => {
    const { client, upstream } = signedInWith(() =>
      json([{ id: 1, day: 1, hourlyRangeStart: '08:00:00', mcLibelleFr: 'Algorithmique' }]),
    )
    await client.login({ username: 'S123456', password: 'secret' })

    const sessions = await client.getTimetable(42)

    expect(upstream.calls[1]?.url).toBe('/api/infos/seanceEmploi/inscription/42')
    expect(upstream.calls[1]?.init.method).toBe('GET')
    expect(sessions).toEqual([
      {
        id: 1,
        day: 1,
        startsAt: '08:00',
        endsAt: null,
        room: null,
        apCode: null,
        module: { fr: 'Algorithmique', ar: null },
        period: null,
      },
    ])
  })

  it('reads the exam schedule of one offer and level with a plain GET', async () => {
    const { client, upstream } = signedInWith(() =>
      json([{ dateExamen: '2027-01-12T00:00:00', heureDebut: '09:00:00', duree: 90 }]),
    )
    await client.login({ username: 'S123456', password: 'secret' })

    const exams = await client.getExamSchedule(asOfferId(10), asLevelId(2))

    expect(upstream.calls[1]?.url).toBe('/api/infos/Examens/10/niveau/2/examens')
    expect(upstream.calls[1]?.init.method).toBe('GET')
    expect(exams.map((exam) => exam.startsAt)).toEqual(['09:00'])
  })

  it('answers no rows when MESRS answers nothing, never an invented row', async () => {
    const { client } = signedInWith(() => json(null))
    await client.login({ username: 'S123456', password: 'secret' })

    await expect(client.getTimetable(42)).resolves.toEqual([])
    await expect(client.getExamSchedule(asOfferId(10), asLevelId(2))).resolves.toEqual([])
  })

  it('reports a failed read as an upstream error, never as data', async () => {
    const { client } = signedInWith(() => json({}, 403))
    await client.login({ username: 'S123456', password: 'secret' })

    await expect(client.getTimetable(42)).rejects.toBeInstanceOf(UpstreamError)
    await expect(client.getExamSchedule(asOfferId(10), asLevelId(2))).rejects.toBeInstanceOf(
      UpstreamError,
    )
  })

  it('sends neither read without a live session', async () => {
    const { client, upstream } = signedInWith(() => json([]))

    await expect(client.getTimetable(42)).rejects.toBeInstanceOf(SessionEndedError)
    await expect(client.getExamSchedule(asOfferId(10), asLevelId(2))).rejects.toBeInstanceOf(
      SessionEndedError,
    )
    expect(upstream.calls).toHaveLength(0)
  })
})

describe('the notes reads: periods, exam grades and continuous assessment', () => {
  const signedInWith = (
    respond: (call: RecordedCall, index: number) => Promise<Response> | Response,
  ) => {
    const upstream = fakeUpstream((call, index) =>
      call.url === '/api/authentication/v1/'
        ? json({ token: credential(EXPIRES_AT), uuid: UUID })
        : respond(call, index),
    )
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store: memoryStore(),
      fetch: upstream.fetch,
    })
    return { client, upstream }
  }

  const periods = [
    { id: 1, rank: 1, label: { fr: 'Semestre 1', ar: 'السداسي 1' } },
    { id: 2, rank: 2, label: { fr: 'Semestre 2', ar: 'السداسي 2' } },
  ]

  it('reads the periods of a level with a plain GET', async () => {
    const { client, upstream } = signedInWith(() =>
      json([
        { id: 1, rang: 1, libelleLongLt: 'Semestre 1', libelleLongAr: 'السداسي 1' },
        { id: 2, rang: 2, libelleLongLt: 'Semestre 2', libelleLongAr: 'السداسي 2' },
      ]),
    )
    await client.login({ username: 'S123456', password: 'secret' })

    const rows = await client.getPeriods(asLevelId(7))

    expect(upstream.calls[1]?.url).toBe('/api/infos/niveau/7/periodes')
    expect(upstream.calls[1]?.init.method).toBe('GET')
    expect(rows).toEqual(periods)
  })

  it('reads the exam grades and resolves each period from idPeriode', async () => {
    const { client, upstream } = signedInWith(() =>
      json([{ rattachementMcId: 9, idPeriode: 2, noteExamen: 14, rattachementMcCoefficient: 3 }]),
    )
    await client.login({ username: 'S123456', password: 'secret' })

    const grades = await client.getExamGrades(42, periods)

    expect(upstream.calls[1]?.url).toBe('/api/infos/planningSession/dia/42/noteExamens')
    expect(upstream.calls[1]?.init.method).toBe('GET')
    expect(grades).toHaveLength(1)
    expect(grades[0]?.moduleId).toBe(9)
    expect(grades[0]?.score).toBe(14)
    expect(grades[0]?.coefficient).toBe(3)
    expect(grades[0]?.period).toEqual({ fr: 'Semestre 2', ar: 'السداسي 2' })
  })

  it('reads the continuous-assessment grades with the label they carry', async () => {
    const { client, upstream } = signedInWith(() =>
      json([
        {
          llPeriode: 'Semestre 1',
          llPeriodeAr: 'السداسي 1',
          rattachementMcMcLibelleFr: 'Algorithmique',
          note: 11,
        },
      ]),
    )
    await client.login({ username: 'S123456', password: 'secret' })

    const grades = await client.getCcGrades(42)

    expect(upstream.calls[1]?.url).toBe('/api/infos/controleContinue/dia/42/notesCC')
    expect(upstream.calls[1]?.init.method).toBe('GET')
    expect(grades[0]?.module).toEqual({ fr: 'Algorithmique', ar: null })
    expect(grades[0]?.period).toEqual({ fr: 'Semestre 1', ar: 'السداسي 1' })
    expect(grades[0]?.score).toBe(11)
  })

  it('reads an empty answer as no periods and no grades', async () => {
    const { client } = signedInWith(() => json(null))
    await client.login({ username: 'S123456', password: 'secret' })

    await expect(client.getPeriods(asLevelId(7))).resolves.toEqual([])
    await expect(client.getExamGrades(42, [])).resolves.toEqual([])
    await expect(client.getCcGrades(42)).resolves.toEqual([])
  })

  it('sends no notes read without a live session', async () => {
    const { client, upstream } = signedInWith(() => json([]))

    await expect(client.getPeriods(asLevelId(7))).rejects.toBeInstanceOf(SessionEndedError)
    await expect(client.getExamGrades(42, [])).rejects.toBeInstanceOf(SessionEndedError)
    await expect(client.getCcGrades(42)).rejects.toBeInstanceOf(SessionEndedError)
    expect(upstream.calls).toHaveLength(0)
  })

  it('reports a failed notes read as an upstream error, never as no grades', async () => {
    const { client } = signedInWith(() => json({}, 403))
    await client.login({ username: 'S123456', password: 'secret' })

    await expect(client.getPeriods(asLevelId(7))).rejects.toBeInstanceOf(UpstreamError)
    await expect(client.getExamGrades(42, [])).rejects.toBeInstanceOf(UpstreamError)
    await expect(client.getCcGrades(42)).rejects.toBeInstanceOf(UpstreamError)
  })
})

describe('the home announcements', () => {
  const signedInWith = (
    respond: (call: RecordedCall, index: number) => Response | Promise<Response>,
  ) => {
    const upstream = fakeUpstream((call, index) =>
      call.url === '/api/authentication/v1/'
        ? json({ token: credential(EXPIRES_AT), uuid: UUID })
        : respond(call, index),
    )
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store: memoryStore(),
      fetch: upstream.fetch,
    })
    return { client, upstream }
  }
  it('reads the banner list from its path, in GET, with the title pair normalised', async () => {
    const { client, upstream } = signedInWith(() =>
      json([
        {
          id: 3,
          titleFr: 'Annonce',
          titleAr: 'إعلان',
          titleEn: 'News',
          descriptionFr: 'Texte',
          descriptionAr: null,
          url: 'https://example.test/news',
          image: null,
        },
      ]),
    )
    await client.login({ username: 'S123456', password: 'secret' })
    const rows = await client.listAnnouncements()

    expect(upstream.calls[1]?.url).toBe('/api/infos/bannerInformations')
    expect(upstream.calls[1]?.init.method).toBe('GET')
    expect(rows).toEqual([
      {
        id: 3,
        title: { fr: 'Annonce', ar: 'إعلان' },
        description: { fr: 'Texte', ar: null },
        url: 'https://example.test/news',
        image: null,
      },
    ])
  })

  it('reads an absent answer as no announcement, never as a failure', async () => {
    const { client } = signedInWith(() => json(null))

    await client.login({ username: 'S123456', password: 'secret' })

    await expect(client.listAnnouncements()).resolves.toEqual([])
  })

  it('sends no announcement read without a live session', async () => {
    const { client, upstream } = signedInWith(() => json([]))

    await expect(client.listAnnouncements()).rejects.toBeInstanceOf(SessionEndedError)
    expect(upstream.calls).toHaveLength(0)
  })
})

describe('the transcript, discharge and services reads', () => {
  const signedInWith = (
    respond: (call: RecordedCall, index: number) => Response | Promise<Response>,
  ) => {
    const upstream = fakeUpstream((call, index) =>
      call.url === '/api/authentication/v1/'
        ? json({ token: credential(EXPIRES_AT), uuid: UUID })
        : respond(call, index),
    )
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store: memoryStore(),
      fetch: upstream.fetch,
    })
    return { client, upstream }
  }
  const studentUuid = asStudentUuid(UUID)

  it('reads the period bilans from the plural dias path and normalises them', async () => {
    const { client, upstream } = signedInWith(() =>
      json([
        {
          periodeLibelleFr: 'Semestre 1',
          moyenneSemestre: 12,
          creditAcquis: 30,
          bilanUes: [{ ueLibelleFr: 'UEF1', moyenne: 13, credit: 18, bilanMcs: [] }],
        },
      ]),
    )
    await client.login({ username: 'S123456', password: 'secret' })
    const periods = await client.listPeriodReports(studentUuid, 12)

    expect(upstream.calls[1]?.url).toBe(`/api/infos/bac/${UUID}/dias/12/periode/bilans`)
    expect(upstream.calls[1]?.init.method).toBe('GET')
    expect(periods[0]?.period).toEqual({ fr: 'Semestre 1', ar: null })
    expect(periods[0]?.units[0]?.unit).toEqual({ fr: 'UEF1', ar: null })
  })

  it('takes the first element of the annual report array and reads [] as missing', async () => {
    const first = signedInWith(() =>
      json([
        { moyenne: 11.5, creditAcquis: 60, typeDecisionLibelleFr: 'Admis' },
        { moyenne: 3, creditAcquis: 0, typeDecisionLibelleFr: 'Ajourné' },
      ]),
    )
    const empty = signedInWith(() => json([]))
    await first.client.login({ username: 'S123456', password: 'secret' })
    await empty.client.login({ username: 'S123456', password: 'secret' })

    const annual = await first.client.getAnnualReport(studentUuid, 12)
    expect(first.upstream.calls[1]?.url).toBe(`/api/infos/bac/${UUID}/dia/12/annuel/bilan`)
    expect(annual?.average).toBe(11.5)
    expect(annual?.decision.fr).toBe('Admis')
    await expect(empty.client.getAnnualReport(studentUuid, 12)).resolves.toBeNull()
  })

  it('reads the five discharge levels from the quitus array', async () => {
    const { client, upstream } = signedInWith(() =>
      json([
        {
          sit_dep: true,
          sit_bf: false,
          sit_bf_motif_rejet: 'Dossier incomplet',
          sit_bc: null,
          sit_ru: 'Quitus',
          sit_brs: null,
        },
      ]),
    )
    await client.login({ username: 'S123456', password: 'secret' })

    const discharge = await client.getDischarge(studentUuid)

    expect(upstream.calls[1]?.url).toBe(`/api/infos/bac/${UUID}/quitus`)
    expect(upstream.calls[1]?.init.method).toBe('GET')
    expect(discharge?.department.status).toBe('cleared')
    expect(discharge?.faculty.status).toBe('blocked')
    expect(discharge?.faculty.rejectionReason).toBe('Dossier incomplet')
    expect(discharge?.library.status).toBe('unknown')
  })

  it('reads null and [] as no discharge at all', async () => {
    const rows = signedInWith(() => json([]))
    const none = signedInWith(() => json(null))
    await rows.client.login({ username: 'S123456', password: 'secret' })
    await none.client.login({ username: 'S123456', password: 'secret' })

    await expect(rows.client.getDischarge(studentUuid)).resolves.toBeNull()
    await expect(none.client.getDischarge(studentUuid)).resolves.toBeNull()
  })

  it('reads the four Situation endpoints, whose only capture was empty', async () => {
    const { client, upstream } = signedInWith((call) =>
      call.url.endsWith('/absences') || call.url.endsWith('/exclusions')
        ? json([])
        : json(null),
    )
    await client.login({ username: 'S123456', password: 'secret' })

    await expect(client.listAbsences(studentUuid)).resolves.toBeNull()
    await expect(client.listExclusions(studentUuid)).resolves.toBeNull()
    await expect(client.getAcademicLeave(studentUuid)).resolves.toBeNull()
    await expect(client.listDebts(studentUuid)).resolves.toBeNull()

    expect(upstream.calls.map((call) => call.url)).toEqual([
      '/api/authentication/v1/',
      `/api/infos/bac/${UUID}/absences`,
      `/api/infos/bac/${UUID}/exclusions`,
      `/api/infos/bac/${UUID}/conges`,
      `/api/infos/dettes/${UUID}`,
    ])
    expect(upstream.calls.slice(1).every((call) => call.init.method === 'GET')).toBe(true)
  })

  it('reads the transport request, the SETRAM card and the bare wilaya string', async () => {
    const { client, upstream } = signedInWith((call) => {
      if (call.url.includes('demandeTransport')) {
        return json({ id: 3, qrCodeCardSetram: 'SETRAM/abc', transportPayed: true })
      }
      if (call.url.includes('getCardeTransportSetram')) {
        return json({ qrCodeCardSetram: 'CARD/abc', dateExpirationCardSetram: '2027-10-01' })
      }
      return json('16')
    })
    await client.login({ username: 'S123456', password: 'secret' })

    const request = await client.getTransportRequest(studentUuid, 12)
    const card = await client.getSetramCard(studentUuid, 12)
    const wilaya = await client.getRegistrationWilaya(12)

    expect(upstream.calls.map((call) => call.url)).toEqual([
      '/api/authentication/v1/',
      `/api/infos/demandeTransport/${UUID}/12`,
      `/api/infos/getCardeTransportSetram/${UUID}/12`,
      '/api/infos/wilayaInscription/12',
    ])
    expect(request).toEqual({
      id: 3,
      requestedAt: null,
      cardExpiresAt: null,
      qrCode: 'SETRAM/abc',
      paid: true,
    })
    expect(card).toEqual({ qrCode: 'CARD/abc', expiresAt: '2027-10-01' })
    expect(wilaya).toBe('16')
  })

  it('reads the accommodation history, where null is no record', async () => {
    const { client, upstream } = signedInWith(() =>
      json([{ anneeAcademiqueLibelleFr: '2025-2026', llPrestataire: 'ONOU', llResidence: 'R' }]),
    )
    await client.login({ username: 'S123456', password: 'secret' })

    const rows = await client.listAccommodationRequests(studentUuid)

    expect(upstream.calls[1]?.url).toBe(`/api/infos/bac/${UUID}/demandesHebregement`)
    expect(rows[0]?.provider).toBe('ONOU')
    expect(rows[0]?.pavilion).toBeNull()
  })

  it('sends none of these reads without a live session', async () => {
    const { client, upstream } = signedInWith(() => json(null))

    await expect(client.listPeriodReports(studentUuid, 12)).rejects.toBeInstanceOf(
      SessionEndedError,
    )
    await expect(client.getAnnualReport(studentUuid, 12)).rejects.toBeInstanceOf(SessionEndedError)
    await expect(client.getDischarge(studentUuid)).rejects.toBeInstanceOf(SessionEndedError)
    await expect(client.listAbsences(studentUuid)).rejects.toBeInstanceOf(SessionEndedError)
    await expect(client.listExclusions(studentUuid)).rejects.toBeInstanceOf(SessionEndedError)
    await expect(client.getAcademicLeave(studentUuid)).rejects.toBeInstanceOf(SessionEndedError)
    await expect(client.listDebts(studentUuid)).rejects.toBeInstanceOf(SessionEndedError)
    await expect(client.getTransportRequest(studentUuid, 12)).rejects.toBeInstanceOf(
      SessionEndedError,
    )
    await expect(client.getSetramCard(studentUuid, 12)).rejects.toBeInstanceOf(SessionEndedError)
    await expect(client.getRegistrationWilaya(12)).rejects.toBeInstanceOf(SessionEndedError)
    await expect(client.listAccommodationRequests(studentUuid)).rejects.toBeInstanceOf(
      SessionEndedError,
    )
    expect(upstream.calls).toHaveLength(0)
  })
})
