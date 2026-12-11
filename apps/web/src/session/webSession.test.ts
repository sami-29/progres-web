import {
  InvalidCredentialsError,
  SESSION_STORAGE_KEY,
  SessionEndedError,
  UpstreamError,
  asStudentUuid,
  browserSessionStore,
  cookieAuth,
  createProgresClient,
  type FetchLike,
  type SessionIdentity,
  type SessionStore,
  type StorageLike,
} from '@progres/client'
import { YEAR_SELECTION_STORAGE_KEY } from '@progres/hooks/selection'
import { describe, expect, it, vi } from 'vitest'
import { REMEMBERED_MATRICULE_KEY } from './rememberedMatricule'
import { blockLocalStorageProperty, memoryStorage } from './storage.fixtures'
import {
  LOGOUT_PATH,
  LOGOUT_PENDING_KEY,
  SESSION_CHANNEL_NAME,
  browserSessionData,
  proxyLogout,
  resumePendingLogout,
  signInPathFor,
  startWebSession,
  type SessionChannel,
  type SessionChannelFactory,
  type SessionEndReason,
} from './webSession'

const UUID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'

const deferred = <T>(): { readonly promise: Promise<T>; resolve(value: T): void } => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

interface RecordedCall {
  readonly url: string
  readonly init: RequestInit
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })

/** The upstream seam: a fake MESRS that answers sign-in and then whatever the test says. */
const fakeUpstream = (
  respond: (call: RecordedCall, index: number) => Response | Promise<Response>,
) => {
  const calls: RecordedCall[] = []
  const fetch: FetchLike = async (url, init = {}) => {
    const call: RecordedCall = { url, init }
    calls.push(call)
    return respond(call, calls.length - 1)
  }
  return { calls, fetch }
}

const signedInUpstream = (
  respond: (call: RecordedCall, index: number) => Response | Promise<Response>,
) =>
  fakeUpstream((call, index) =>
    call.url === '/api/authentication/v1/' ? json({ uuid: UUID }) : respond(call, index),
  )

/** One tab's in-memory QueryClient, filled before a session ends. */
const memoryCache = (): { readonly entries: Map<string, unknown>; readonly clear: () => void } => {
  const entries = new Map<string, unknown>()
  return {
    entries,
    clear: () => {
      entries.clear()
    },
  }
}

interface Posted {
  readonly name: string
  readonly message: unknown
}

class FakeChannel implements SessionChannel {
  private readonly name: string
  private readonly posted: Posted[]
  private readonly hub: Map<string, FakeChannel[]>
  private readonly listeners = new Set<(event: MessageEvent<unknown>) => void>()
  private closed = false

  constructor(name: string, posted: Posted[], hub: Map<string, FakeChannel[]>) {
    this.name = name
    this.posted = posted
    this.hub = hub
    const channels = hub.get(name) ?? []
    channels.push(this)
    hub.set(name, channels)
  }

  postMessage(message: unknown): void {
    if (this.closed) return
    this.posted.push({ name: this.name, message })
    for (const peer of this.hub.get(this.name) ?? []) {
      if (peer !== this) peer.deliver(message)
    }
  }

  addEventListener(_type: 'message', listener: (event: MessageEvent<unknown>) => void): void {
    this.listeners.add(listener)
  }

  removeEventListener(_type: 'message', listener: (event: MessageEvent<unknown>) => void): void {
    this.listeners.delete(listener)
  }

  close(): void {
    this.closed = true
    this.listeners.clear()
  }

  deliver(message: unknown): void {
    if (this.closed) return
    for (const listener of [...this.listeners]) {
      listener({ data: message } as MessageEvent<unknown>)
    }
  }
}

/** A BroadcastChannel hub: a message reaches every other channel with the same name, not its sender. */
const fakeBroadcast = () => {
  const posted: Posted[] = []
  const hub = new Map<string, FakeChannel[]>()
  const factory: SessionChannelFactory = (name) => new FakeChannel(name, posted, hub)
  const emit = (name: string, message: unknown): void => {
    for (const channel of hub.get(name) ?? []) channel.deliver(message)
  }
  return { posted, factory, emit }
}

interface Tab {
  readonly client: ReturnType<typeof createProgresClient>
  readonly storage: ReturnType<typeof memoryStorage>
  readonly store: SessionStore
  readonly cache: ReturnType<typeof memoryCache>
  readonly redirect: ReturnType<typeof vi.fn<(reason: SessionEndReason) => void>>
  readonly session: ReturnType<typeof startWebSession>
}

const openTab = (
  upstream: ReturnType<typeof fakeUpstream>,
  broadcast: ReturnType<typeof fakeBroadcast>,
  storage = memoryStorage(),
  logout: () => Promise<unknown> = async () => undefined,
): Tab => {
  const store = browserSessionStore(storage)
  const client = createProgresClient({
    baseUrls: { progres: '' },
    auth: cookieAuth(),
    store,
    fetch: upstream.fetch,
  })
  const cache = memoryCache()
  const redirect = vi.fn<(reason: SessionEndReason) => void>()
  const session = startWebSession({
    client,
    data: browserSessionData(cache.clear, store, storage),
    redirect,
    logout,
    channelFactory: broadcast.factory,
    storage,
  })
  return { client, storage, store, cache, redirect, session }
}

const signedInTab = async (
  respond: (call: RecordedCall, index: number) => Response | Promise<Response>,
  options: {
    readonly broadcast?: ReturnType<typeof fakeBroadcast>
    readonly storage?: ReturnType<typeof memoryStorage>
    readonly logout?: () => Promise<unknown>
  } = {},
) => {
  const upstream = signedInUpstream(respond)
  const tab = openTab(
    upstream,
    options.broadcast ?? fakeBroadcast(),
    options.storage ?? memoryStorage(),
    options.logout,
  )
  await tab.client.login({ username: 'S123456', password: 'secret' })
  tab.cache.entries.set(`progres/${UUID}/profile`, { name: 'Amina' })
  return { ...tab, upstream }
}

describe('a session that MESRS ends', () => {
  it('ends once when two requests fail with 401 together', async () => {
    const { client, upstream, cache, storage, redirect, session } = await signedInTab(() =>
      json({ error: 'Invalid or expired JWT' }, 401),
    )

    const results = await Promise.allSettled([
      client.getMfaStatus('S123456'),
      client.getMfaStatus('S123456'),
    ])
    await session.flush()

    for (const result of results) {
      expect(result.status).toBe('rejected')
      expect(result.status === 'rejected' ? result.reason : null).toBeInstanceOf(SessionEndedError)
    }
    expect(redirect).toHaveBeenCalledTimes(1)
    expect(redirect).toHaveBeenCalledWith('ended')
    expect(cache.entries.size).toBe(0)
    expect(storage.values.has(SESSION_STORAGE_KEY)).toBe(false)
    expect(upstream.calls).toHaveLength(3)
  })

  it('rejects a request still in flight with the session-ended error, never retrying it', async () => {
    let hanging = false
    const { client, upstream, cache, session } = await signedInTab((call) => {
      if (!hanging) {
        hanging = true
        return new Promise<Response>((_resolve, reject) => {
          call.init.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          )
        })
      }
      return json({}, 401)
    })

    const inFlight = client.getMfaStatus('S123456')
    await Promise.resolve()
    const fails = client.getMfaStatus('S123456')

    await expect(inFlight).rejects.toBeInstanceOf(SessionEndedError)
    await expect(fails).rejects.toBeInstanceOf(SessionEndedError)
    await session.flush()

    expect(hanging).toBe(true)
    expect(cache.entries.size).toBe(0)
    // Sign-in plus one attempt per request: an aborted request is never sent again.
    expect(upstream.calls).toHaveLength(3)
  })

  it('wipes and sends the student back when the client reports an expiry', async () => {
    const listeners = new Set<(identity: SessionIdentity) => void>()
    const storage = memoryStorage()
    const store = browserSessionStore(storage)
    const cache = memoryCache()
    const broadcast = fakeBroadcast()
    const redirect = vi.fn()
    const session = startWebSession({
      client: {
        onSessionEnded: (listener) => {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
        endSession: async () => undefined,
      },
      data: browserSessionData(cache.clear, store),
      redirect,
      channelFactory: broadcast.factory,
    })
    cache.entries.set(`progres/${UUID}/profile`, { name: 'Amina' })
    await store.save({
      uuid: asStudentUuid(UUID),
      individualId: null,
      establishmentId: null,
      userId: null,
      userName: null,
      expiresAt: null,
    })

    for (const listener of [...listeners]) {
      listener({
        uuid: asStudentUuid(UUID),
        individualId: null,
        establishmentId: null,
        userId: null,
        userName: null,
        expiresAt: null,
      })
    }
    await session.flush()

    expect(cache.entries.size).toBe(0)
    expect(storage.values.has(SESSION_STORAGE_KEY)).toBe(false)
    expect(broadcast.posted).toEqual([
      { name: SESSION_CHANNEL_NAME, message: { type: 'session-ended' } },
    ])
    expect(redirect).toHaveBeenCalledWith('ended')
    session.stop()
  })

  it('keeps a remembered matricule when MESRS ends the session, so Connexion can offer it', async () => {
    const storage = memoryStorage()
    storage.setItem(REMEMBERED_MATRICULE_KEY, 'S123456')
    const { client, cache, session, redirect } = await signedInTab(
      () => json({ error: 'Invalid or expired JWT' }, 401),
      { storage },
    )

    await expect(client.getMfaStatus('S123456')).rejects.toBeInstanceOf(SessionEndedError)
    await session.flush()

    expect(redirect).toHaveBeenCalledWith('ended')
    expect(cache.entries.size).toBe(0)
    expect(storage.values.has(SESSION_STORAGE_KEY)).toBe(false)
    expect(storage.values.get(REMEMBERED_MATRICULE_KEY)).toBe('S123456')
  })

  it('keeps a remembered matricule when another tab ends the session', async () => {
    const broadcast = fakeBroadcast()
    const storage = memoryStorage()
    storage.setItem(REMEMBERED_MATRICULE_KEY, 'S123456')
    const { session: other } = await signedInTab(() => json({}, 401), {
      broadcast,
      storage: memoryStorage(),
    })
    const { session, redirect } = await signedInTab(() => json({}, 500), { broadcast, storage })

    await other.signOut()
    await session.flush()

    expect(redirect).toHaveBeenCalledWith('signed-out')
    expect(storage.values.get(REMEMBERED_MATRICULE_KEY)).toBe('S123456')
  })

  it('still sends the student back when the channel refuses the message', async () => {
    const upstream = signedInUpstream(() => json({}, 401))
    const store = browserSessionStore(memoryStorage())
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store,
      fetch: upstream.fetch,
    })
    const redirect = vi.fn<(reason: SessionEndReason) => void>()
    const session = startWebSession({
      client,
      data: browserSessionData(() => undefined, store),
      redirect,
      channelFactory: () => ({
        postMessage: () => {
          throw new DOMException('closed', 'InvalidStateError')
        },
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        close: () => undefined,
      }),
    })
    await client.login({ username: 'S123456', password: 'secret' })

    await expect(client.getMfaStatus('S123456')).rejects.toBeInstanceOf(SessionEndedError)
    await session.flush()

    expect(redirect).toHaveBeenCalledWith('ended')
    session.stop()
  })

  it('never ends the session on a 403', async () => {
    const { client, cache, storage, redirect, session, upstream } = await signedInTab(() =>
      json({}, 403),
    )

    await expect(client.getMfaStatus('S123456')).rejects.toBeInstanceOf(UpstreamError)
    await session.flush()

    expect(upstream.calls).toHaveLength(2)
    expect(redirect).not.toHaveBeenCalled()
    expect(cache.entries.size).toBe(1)
    expect(storage.values.has(SESSION_STORAGE_KEY)).toBe(true)
  })

  it('never ends the session when a sign-in is refused', async () => {
    const upstream = fakeUpstream(() => json({}, 401))
    const broadcast = fakeBroadcast()
    const tab = openTab(upstream, broadcast)

    await expect(tab.client.login({ username: 'S123456', password: 'wrong' })).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    )
    await tab.session.flush()

    expect(tab.redirect).not.toHaveBeenCalled()
    expect(broadcast.posted).toHaveLength(0)
    expect(upstream.calls).toHaveLength(1)
  })
})

describe('signing out on purpose', () => {
  it('clears the query cache and the browser store, then tells the other tabs', async () => {
    const logout = vi.fn(async () => undefined)
    const broadcast = fakeBroadcast()
    const { client, upstream, cache, storage, redirect, session } = await signedInTab(
      () => json({}, 500),
      { broadcast, logout },
    )
    const ended = vi.fn()
    client.onSessionEnded(ended)
    const callsBefore = upstream.calls.length

    await session.signOut()

    expect(logout).toHaveBeenCalledTimes(1)
    expect(client.session()).toBeNull()
    expect(ended).toHaveBeenCalledTimes(1)
    expect(cache.entries.size).toBe(0)
    expect(storage.values.has(SESSION_STORAGE_KEY)).toBe(false)
    await expect(client.restore()).resolves.toBeNull()
    expect(upstream.calls).toHaveLength(callsBefore)
    expect(broadcast.posted).toEqual([
      { name: SESSION_CHANNEL_NAME, message: { type: 'session-ended', signedOut: true } },
    ])
    expect(redirect).toHaveBeenCalledWith('signed-out')
  })

  it('wipes the previous student’s year selection too', async () => {
    const storage = memoryStorage()
    storage.setItem(
      YEAR_SELECTION_STORAGE_KEY,
      JSON.stringify({ uuid: UUID, diaId: 12, yearCode: '2026-2027' }),
    )
    const { session } = await signedInTab(() => json({}, 500), { storage })

    await session.signOut()

    expect(storage.values.has(YEAR_SELECTION_STORAGE_KEY)).toBe(false)
  })

  it('erases a remembered matricule when the student signs out while a session end is under way', async () => {
    const storage = memoryStorage()
    storage.setItem(REMEMBERED_MATRICULE_KEY, 'S123456')
    const { client, session, redirect } = await signedInTab(() => json({}, 401), { storage })

    await expect(client.getMfaStatus('S123456')).rejects.toBeInstanceOf(SessionEndedError)
    await session.signOut()
    await session.flush()

    expect(redirect).toHaveBeenCalledTimes(1)
    expect(storage.values.has(REMEMBERED_MATRICULE_KEY)).toBe(false)
  })

  it('erases a remembered matricule before the logout request is sent', async () => {
    const storage = memoryStorage()
    storage.setItem(REMEMBERED_MATRICULE_KEY, 'S123456')
    let keptWhenSent: boolean | null = null
    const logout = vi.fn(async () => {
      keptWhenSent = storage.values.has(REMEMBERED_MATRICULE_KEY)
      return new Response(null, { status: 204 })
    })
    const { session } = await signedInTab(() => json({}, 500), { storage, logout })

    await session.signOut()

    expect(logout).toHaveBeenCalledTimes(1)
    expect(keptWhenSent).toBe(false)
    expect(storage.values.has(REMEMBERED_MATRICULE_KEY)).toBe(false)
  })

  it('erases a remembered matricule even when the logout request fails', async () => {
    const storage = memoryStorage()
    storage.setItem(REMEMBERED_MATRICULE_KEY, 'S123456')
    const logout = vi.fn(async () => {
      throw new TypeError('fetch failed')
    })
    const { session, redirect } = await signedInTab(() => json({}, 500), { storage, logout })

    await session.signOut()

    expect(storage.values.has(REMEMBERED_MATRICULE_KEY)).toBe(false)
    expect(redirect).toHaveBeenCalledWith('signed-out')
  })

  it('still signs out when the store refuses to erase the remembered matricule', async () => {
    const storage = memoryStorage()
    const refusing: StorageLike = {
      getItem: storage.getItem,
      setItem: storage.setItem,
      removeItem: (key) => {
        if (key === REMEMBERED_MATRICULE_KEY) throw new DOMException('blocked', 'SecurityError')
        storage.removeItem(key)
      },
    }
    const { cache, session, redirect } = await signedInTab(() => json({}, 500), {
      storage: { ...refusing, values: storage.values },
    })

    await session.signOut()

    expect(cache.entries.size).toBe(0)
    expect(storage.values.has(SESSION_STORAGE_KEY)).toBe(false)
    expect(redirect).toHaveBeenCalledWith('signed-out')
  })

  it('leaves a retry marker when the logout request fails, so the next page can clear it', async () => {
    const storage = memoryStorage()
    const logout = vi.fn(async () => {
      throw new TypeError('fetch failed')
    })
    const { cache, session } = await signedInTab(() => json({}, 500), { storage, logout })

    await session.signOut()

    expect(cache.entries.size).toBe(0)
    expect(storage.values.get(LOGOUT_PENDING_KEY)).toBe('1')

    const retryFetch = vi.fn(async () => new Response(null, { status: 204 }))
    await expect(resumePendingLogout(retryFetch, storage)).resolves.toBe(true)
    expect(retryFetch).toHaveBeenCalledWith(LOGOUT_PATH, {
      method: 'POST',
      credentials: 'same-origin',
    })
    expect(storage.values.has(LOGOUT_PENDING_KEY)).toBe(false)
  })

  it('keeps the marker when the retried logout is still refused', async () => {
    const storage = memoryStorage()
    storage.setItem(LOGOUT_PENDING_KEY, '1')
    const refused = vi.fn(async () => new Response(null, { status: 503 }))

    await expect(resumePendingLogout(refused, storage)).resolves.toBe(false)

    expect(storage.values.has(LOGOUT_PENDING_KEY)).toBe(true)
  })

  it('posts nothing, and never rejects, when reading localStorage itself throws', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 204 }))
    const restore = blockLocalStorageProperty()
    try {
      await expect(resumePendingLogout(fetch)).resolves.toBe(false)
    } finally {
      restore()
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it('posts nothing when no logout is pending', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 204 }))

    await expect(resumePendingLogout(fetch, memoryStorage())).resolves.toBe(false)

    expect(fetch).not.toHaveBeenCalled()
  })

  it('clears the student’s data even when the logout request fails', async () => {
    const logout = vi.fn(async () => {
      throw new TypeError('fetch failed')
    })
    const { cache, storage, redirect, session } = await signedInTab(() => json({}, 500), {
      logout,
    })

    await session.signOut()

    expect(cache.entries.size).toBe(0)
    expect(storage.values.has(SESSION_STORAGE_KEY)).toBe(false)
    expect(redirect).toHaveBeenCalledWith('signed-out')
  })

  it('clears the retry marker after a successful logout', async () => {
    const storage = memoryStorage()
    const logout = vi.fn(async () => new Response(null, { status: 204 }))
    const { session } = await signedInTab(() => json({}, 500), { storage, logout })

    await session.signOut()

    expect(storage.values.has(LOGOUT_PENDING_KEY)).toBe(false)
  })

  it('signs out once, however often it is asked', async () => {
    const logout = vi.fn(async () => undefined)
    const { redirect, session } = await signedInTab(() => json({}, 500), { logout })

    await session.signOut()
    await session.signOut()

    expect(logout).toHaveBeenCalledTimes(1)
    expect(redirect).toHaveBeenCalledTimes(1)
  })

  it('retries a wipe that fails once, then still returns to sign in', async () => {
    let attempts = 0
    const { cache, redirect, session } = await signedInTab(() => json({}, 500))
    const clearCache = (): void => {
      attempts += 1
      if (attempts === 1) throw new Error('IndexedDB unavailable')
      cache.entries.clear()
    }
    const tab = startWebSession({
      client: { onSessionEnded: () => () => undefined, endSession: async () => undefined },
      data: { clearCache, clearIdentity: () => undefined },
      redirect,
      channelFactory: null,
    })

    await tab.signOut()

    expect(attempts).toBe(2)
    expect(cache.entries.size).toBe(0)
    expect(redirect).toHaveBeenCalledWith('signed-out')
    tab.stop()
    session.stop()
  })

  it('still returns to sign in when the channel refuses the message', async () => {
    const logout = vi.fn(async () => undefined)
    const { client, store, redirect, session } = await signedInTab(() => json({}, 500), { logout })
    const tab = startWebSession({
      client,
      data: browserSessionData(() => undefined, store),
      redirect,
      logout,
      channelFactory: () => ({
        postMessage: () => {
          throw new DOMException('closed', 'InvalidStateError')
        },
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        close: () => undefined,
      }),
    })

    await tab.signOut()

    expect(redirect).toHaveBeenCalledWith('signed-out')
    tab.stop()
    session.stop()
  })
})

describe('the other open tabs', () => {
  it('wipes their cache and store and returns to sign in, without echoing the message', async () => {
    const broadcast = fakeBroadcast()
    const storage = memoryStorage()
    const tabA = await signedInTab(() => json({}, 500), { broadcast, storage })
    const tabBUpstream = signedInUpstream(() => json({}, 500))
    const tabB = openTab(tabBUpstream, broadcast, storage)
    await tabB.client.login({ username: 'S123456', password: 'secret' })
    tabB.cache.entries.set(`progres/${UUID}/profile`, { name: 'Amina' })

    await tabA.session.signOut()
    await tabB.session.flush()

    expect(tabA.cache.entries.size).toBe(0)
    expect(tabB.cache.entries.size).toBe(0)
    expect(storage.values.has(SESSION_STORAGE_KEY)).toBe(false)
    expect(tabA.client.session()).toBeNull()
    expect(tabB.client.session()).toBeNull()
    expect(tabA.redirect).toHaveBeenCalledWith('signed-out')
    expect(tabB.redirect).toHaveBeenCalledWith('signed-out')
    expect(broadcast.posted).toHaveLength(1)
  })

  it('tells a tab that another tab ended the session without a sign-out, so it can say so', async () => {
    const broadcast = fakeBroadcast()
    const storage = memoryStorage()
    const tabA = await signedInTab(() => json({}, 500), { broadcast, storage })
    const tabB = openTab(signedInUpstream(() => json({}, 500)), broadcast, storage)
    await tabB.client.login({ username: 'S123456', password: 'secret' })

    await tabA.session.endIdle()
    await tabB.session.flush()

    expect(tabA.redirect).toHaveBeenCalledWith('ended')
    expect(tabB.redirect).toHaveBeenCalledWith('remote')
    expect(broadcast.posted).toEqual([
      { name: SESSION_CHANNEL_NAME, message: { type: 'session-ended' } },
    ])
  })

  it('does not let a sign-in finishing in another tab resurrect the session', async () => {
    const broadcast = fakeBroadcast()
    const storage = memoryStorage()
    const tabA = await signedInTab(() => json({}, 500), { broadcast, storage })
    const late = deferred<Response>()
    const tabBUpstream = fakeUpstream((call) =>
      call.url === '/api/authentication/v1/' ? late.promise : json({}, 500),
    )
    const tabB = openTab(tabBUpstream, broadcast, storage)
    const signIn = tabB.client.login({ username: 'S123456', password: 'secret' })
    await Promise.resolve()

    await tabA.session.signOut()
    late.resolve(json({ uuid: UUID }))

    await expect(signIn).rejects.toBeInstanceOf(SessionEndedError)
    await tabB.session.flush()
    expect(tabB.client.session()).toBeNull()
    expect(storage.values.has(SESSION_STORAGE_KEY)).toBe(false)
    expect(tabB.redirect).toHaveBeenCalledWith('signed-out')
  })

  it('ignores a message that is not a session end', async () => {
    const broadcast = fakeBroadcast()
    const { cache, storage, redirect } = await signedInTab(() => json({}, 500), { broadcast })

    broadcast.emit(SESSION_CHANNEL_NAME, { type: 'something-else' })
    await Promise.resolve()

    expect(cache.entries.size).toBe(1)
    expect(storage.values.has(SESSION_STORAGE_KEY)).toBe(true)
    expect(redirect).not.toHaveBeenCalled()
  })

  it('stops listening and closes its channel when the page goes away', async () => {
    const broadcast = fakeBroadcast()
    const { client, cache, redirect, session } = await signedInTab(() => json({}, 401), { broadcast })

    session.stop()
    await expect(client.getMfaStatus('S123456')).rejects.toBeInstanceOf(SessionEndedError)
    broadcast.emit(SESSION_CHANNEL_NAME, { type: 'session-ended' })
    await Promise.resolve()

    expect(cache.entries.size).toBe(1)
    expect(redirect).not.toHaveBeenCalled()
  })
})

describe('the proxy logout call', () => {
  it('posts to the same-origin logout route', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 204 }))

    await proxyLogout(fetch)()

    expect(fetch).toHaveBeenCalledWith(LOGOUT_PATH, {
      method: 'POST',
      credentials: 'same-origin',
    })
  })
})

describe('the moment a session starts ending', () => {
  const tabWithEnding = (broadcast: ReturnType<typeof fakeBroadcast>) => {
    const listeners = new Set<() => void>()
    const order: string[] = []
    const onEnding = vi.fn((reason: SessionEndReason) => {
      order.push(`ending:${reason}`)
    })
    const session = startWebSession({
      client: {
        onSessionEnded: (listener) => {
          listeners.add(listener as () => void)
          return () => listeners.delete(listener as () => void)
        },
      },
      data: {
        clearCache: () => {
          order.push('wipe')
        },
        clearIdentity: () => undefined,
      },
      redirect: (reason) => {
        order.push(`redirect:${reason}`)
      },
      onEnding,
      channelFactory: broadcast.factory,
      storage: memoryStorage(),
    })
    const end = () => {
      for (const listener of [...listeners]) listener()
    }
    return { session, onEnding, order, end }
  }

  it('tells the page at once, before the wipe, so no student data stays on screen', async () => {
    const tab = tabWithEnding(fakeBroadcast())

    tab.end()
    expect(tab.onEnding).toHaveBeenCalledWith('ended')

    await tab.session.flush()
    expect(tab.order).toEqual(['ending:ended', 'wipe', 'redirect:ended'])
  })

  it('tells a tab that learns of the end from another tab', async () => {
    const broadcast = fakeBroadcast()
    const tab = tabWithEnding(broadcast)

    broadcast.emit(SESSION_CHANNEL_NAME, { type: 'session-ended' })

    expect(tab.onEnding).toHaveBeenCalledWith('remote')
    await tab.session.flush()
    expect(tab.order.at(-1)).toBe('redirect:remote')
  })

  it('tells the page once on a deliberate sign-out, however often it is asked', async () => {
    const tab = tabWithEnding(fakeBroadcast())

    const first = tab.session.signOut()
    expect(tab.onEnding).toHaveBeenCalledWith('signed-out')
    tab.end()
    await Promise.all([first, tab.session.signOut()])

    expect(tab.onEnding).toHaveBeenCalledTimes(1)
  })
})

describe('the sign-in path a session end leads to', () => {
  it('marks every end the student did not choose, and only those', () => {
    expect(signInPathFor('/fr/connexion', 'ended')).toBe('/fr/connexion?ended=1')
    expect(signInPathFor('/fr/connexion', 'remote')).toBe('/fr/connexion?ended=1')
    expect(signInPathFor('/fr/connexion', 'signed-out')).toBe('/fr/connexion')
  })
})
