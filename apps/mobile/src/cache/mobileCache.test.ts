import { asStudentUuid, type SessionIdentity } from '@progres/client'
import {
  CACHE_OWNER_KEY,
  CACHE_STORAGE_KEY,
  createProgresQueryOptions,
  createQueryClient,
  createQueryPersistence,
  createStudentKeys,
  NoLiveSessionError,
  type KeyValueStore,
} from '@progres/hooks'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  signInToMobileCache,
  signOutAndWipeCache,
  startMobileCache,
  type MobileCache,
  type SignInRestart,
  type StartMobileCache,
} from './mobileCache'

const UUID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
const OTHER_UUID = '11111111-2222-3333-4444-555555555555'
const DAY = 24 * 60 * 60 * 1000
const NOW = Date.parse('2026-10-29T12:00:00Z')
const keys = createStudentKeys(UUID)
const otherKeys = createStudentKeys(OTHER_UUID)

/** The cache a sign-in restarted; a test that expects one must fail loudly otherwise. */
const restarted = (result: SignInRestart): MobileCache => {
  if (result.kind !== 'restarted') {
    throw new Error(`expected a restarted cache, got ${result.kind}`)
  }
  return result.cache
}

const memoryStore = (): KeyValueStore & { read(key: string): string | null } => {
  const items = new Map<string, string>()
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value)
    },
    removeItem: (key) => {
      items.delete(key)
    },
    read: (key) => items.get(key) ?? null,
  }
}

const identity = (uuid = UUID): SessionIdentity => ({
  uuid: asStudentUuid(uuid),
  individualId: null,
  establishmentId: null,
  userId: null,
  userName: null,
  expiresAt: null,
})

/** The fake client seam: session facts only, plus a recorder for any network attempt. */
const fakeClient = (session: SessionIdentity | null) => {
  let current = session
  const listeners = new Set<(ended: SessionIdentity) => void>()
  const fetch = vi.fn(async () => {
    throw new Error('a Saved copy must never fire a request')
  })
  const end = (): void => {
    const ended = current
    current = null
    if (ended !== null) for (const listener of listeners) listener(ended)
  }
  return {
    fetch,
    session: () => current,
    onSessionEnded: (listener: (ended: SessionIdentity) => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    start: (next: SessionIdentity | null) => {
      current = next
    },
    end,
    endSession: async () => {
      end()
    },
  }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('mobile cache persistence', () => {
  it('persists a live student’s data in the phone store and hydrates it on the next start', async () => {
    const store = memoryStore()
    const live = fakeClient(identity())
    const first = await startMobileCache({ client: live, store })
    first.queryClient.setQueryData(keys.profile(), { name: 'Amina' })
    await first.save()
    first.stop()

    const saved = await startMobileCache({ client: fakeClient(null), store })
    await saved.ready

    expect(saved.queryClient.getQueryData(keys.profile())).toEqual({ name: 'Amina' })
    saved.stop()
  })

  it('reads a cache written under the shared schema buster, not a mobile fork', async () => {
    const store = memoryStore()
    const seedClient = createQueryClient()
    // The web persistence defaults to CACHE_SCHEMA_VERSION and QUERY_CACHE_MAX_AGE_MS.
    const seed = createQueryPersistence({ queryClient: seedClient, store })
    await store.setItem(CACHE_OWNER_KEY, UUID)
    seedClient.setQueryData(keys.profile(), 'written by the shared layer')
    await seed.save()

    const saved = await startMobileCache({ client: fakeClient(null), store })
    await saved.ready

    expect(saved.queryClient.getQueryData(keys.profile())).toBe('written by the shared layer')
    saved.stop()
  })

  it('discards the Saved copy 30 days after its last write', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
    const store = memoryStore()
    const live = fakeClient(identity())
    const first = await startMobileCache({ client: live, store })
    first.queryClient.setQueryData(keys.profile(), 'Amina')
    await first.save()
    first.stop()

    vi.setSystemTime(NOW + 30 * DAY + 1)
    const saved = await startMobileCache({ client: fakeClient(null), store })
    await saved.ready

    expect(saved.queryClient.getQueryData(keys.profile())).toBeUndefined()
    expect(await store.getItem(CACHE_STORAGE_KEY)).toBeNull()
    saved.stop()
  })

  it('wipes a different uuid before the new student’s data hydrates', async () => {
    const store = memoryStore()
    const live = fakeClient(identity())
    const first = await startMobileCache({ client: live, store })
    first.queryClient.setQueryData(keys.profile(), 'old student')
    await first.save()

    const saved = await startMobileCache({ client: fakeClient(null), store })
    await saved.ready
    expect(saved.queryClient.getQueryData(keys.profile())).toBe('old student')

    const next = restarted(
      await signInToMobileCache(saved, { client: fakeClient(identity(OTHER_UUID)), store }),
    )

    // The comparison and wipe have already run; hydration comes after.
    expect(next.queryClient.getQueryData(keys.profile())).toBeUndefined()
    expect(await store.getItem(CACHE_STORAGE_KEY)).toBeNull()
    await next.ready

    expect(next.queryClient.getQueryData(keys.profile())).toBeUndefined()
    expect(await store.getItem(CACHE_OWNER_KEY)).toBe(OTHER_UUID)
    next.stop()
  })

  it('keeps the Saved copy when the same student signs back in', async () => {
    const store = memoryStore()
    const live = fakeClient(identity())
    const first = await startMobileCache({ client: live, store })
    first.queryClient.setQueryData(keys.profile(), 'Amina')
    await first.save()

    const saved = await startMobileCache({ client: fakeClient(null), store })
    await saved.ready

    const next = restarted(
      await signInToMobileCache(saved, { client: fakeClient(identity()), store }),
    )
    await next.ready

    expect(next.queryClient.getQueryData(keys.profile())).toBe('Amina')
    expect(await store.getItem(CACHE_OWNER_KEY)).toBe(UUID)
    next.stop()
  })

  it('observes a rejected ready after hydration and fails closed', async () => {
    const store = memoryStore()
    const live = fakeClient(identity())
    const first = await startMobileCache({ client: live, store })
    first.queryClient.setQueryData(keys.profile(), 'student A')
    await first.save()

    const saved = await startMobileCache({ client: fakeClient(null), store })
    await saved.ready
    expect(saved.queryClient.getQueryData(keys.profile())).toBe('student A')

    // The restart starts and hydrates, then its `ready` rejects: a prune or save that fails
    // after the blob is in memory. The sign-in must not report success while it is unobserved.
    const hydratesThenRejects: StartMobileCache = async (options) => {
      const cache = await startMobileCache(options)
      await cache.ready
      return { ...cache, ready: Promise.reject(new Error('database is locked')) }
    }
    const result = await signInToMobileCache(
      saved,
      { client: fakeClient(identity(OTHER_UUID)), store },
      hydratesThenRejects,
    )

    // Fail closed: the failed restart is wiped and proven before sign-in may continue.
    expect(result).toEqual({ kind: 'wiped' })
    expect(saved.queryClient.getQueryData(keys.profile())).toBeUndefined()
    expect(await store.getItem(CACHE_STORAGE_KEY)).toBeNull()
    expect(await store.getItem(CACHE_OWNER_KEY)).toBeNull()
  })

  it('keeps the cache on a session end and wipes it only on a deliberate logout', async () => {
    const store = memoryStore()
    const live = fakeClient(identity())
    const running = await startMobileCache({ client: live, store })
    running.queryClient.setQueryData(keys.profile(), 'Amina')
    await running.save()

    live.end()
    await running.flush()

    expect(running.queryClient.getQueryData(keys.profile())).toBe('Amina')
    expect(await store.getItem(CACHE_STORAGE_KEY)).not.toBeNull()

    await signOutAndWipeCache(live, running)

    expect(running.queryClient.getQueryData(keys.profile())).toBeUndefined()
    expect(await store.getItem(CACHE_STORAGE_KEY)).toBeNull()
    expect(await store.getItem(CACHE_OWNER_KEY)).toBeNull()
    running.stop()
  })

  it('deletes the previous copy when the restart cannot be completed', async () => {
    const store = memoryStore()
    const live = fakeClient(identity())
    const first = await startMobileCache({ client: live, store })
    first.queryClient.setQueryData(keys.profile(), 'student A')
    await first.save()

    const saved = await startMobileCache({ client: fakeClient(null), store })
    await saved.ready
    expect(saved.queryClient.getQueryData(keys.profile())).toBe('student A')

    // The restart dies where `prepare` reads the owner marker: a locked or corrupt database,
    // a full disk. The old copy and its marker would otherwise survive a new sign-in.
    const broken: StartMobileCache = async () => {
      throw new Error('database is locked')
    }
    const result = await signInToMobileCache(
      saved,
      { client: fakeClient(identity(OTHER_UUID)), store },
      broken,
    )

    // Fail closed: the wipe is proven before the caller may show the new student's data.
    expect(result).toEqual({ kind: 'wiped' })
    expect(await store.getItem(CACHE_STORAGE_KEY)).toBeNull()
    expect(await store.getItem(CACHE_OWNER_KEY)).toBeNull()

    // Nothing is left for the next launch to hydrate as a Saved copy.
    const relaunch = await startMobileCache({ client: fakeClient(null), store })
    await relaunch.ready
    expect(relaunch.queryClient.getQueryData(keys.profile())).toBeUndefined()
    relaunch.stop()
  })

  it('reports a blocked restart when the wipe cannot be proven either', async () => {
    const items = new Map<string, string>()
    let deletionsFail = false
    const store: KeyValueStore = {
      getItem: (key) => items.get(key) ?? null,
      setItem: (key, value) => {
        items.set(key, value)
      },
      removeItem: async (key) => {
        if (deletionsFail) throw new Error('database is locked')
        items.delete(key)
      },
    }

    const live = fakeClient(identity())
    const first = await startMobileCache({ client: live, store })
    first.queryClient.setQueryData(keys.profile(), 'student A')
    await first.save()
    const saved = await startMobileCache({ client: fakeClient(null), store })
    await saved.ready

    deletionsFail = true
    const result = await signInToMobileCache(
      saved,
      { client: fakeClient(identity(OTHER_UUID)), store },
      async () => {
        throw new Error('database is locked')
      },
    )

    expect(result).toEqual({ kind: 'blocked' })
    // The copy is still on the phone, so the caller must refuse to hydrate it...
    expect(items.get(CACHE_STORAGE_KEY)).not.toBeNull()
    // ...and the in-memory cache is cleared first, so a render cannot show it either.
    expect(saved.queryClient.getQueryData(keys.profile())).toBeUndefined()
  })

  it('wipes the copy even when the deliberate logout fails to end the session', async () => {
    const store = memoryStore()
    const live = fakeClient(identity())
    const running = await startMobileCache({ client: live, store })
    running.queryClient.setQueryData(keys.profile(), 'Amina')
    await running.save()

    const failingEnd = { endSession: async () => Promise.reject(new Error('already gone')) }
    await expect(signOutAndWipeCache(failingEnd, running)).rejects.toThrow('already gone')

    expect(await store.getItem(CACHE_STORAGE_KEY)).toBeNull()
    expect(await store.getItem(CACHE_OWNER_KEY)).toBeNull()
    running.stop()
  })

  it('fires no query while the cache is a Saved copy', async () => {
    const store = memoryStore()
    const client = fakeClient(null)
    const saved = await startMobileCache({ client, store })
    await saved.ready

    const fetch = vi.fn(async () => 'never requested')
    const options = createProgresQueryOptions(client, {
      key: keys.profile(),
      tier: 'slow',
      fetch,
    })

    expect(options.enabled).toBe(false)
    await expect(saved.queryClient.fetchQuery(options)).rejects.toBeInstanceOf(NoLiveSessionError)
    expect(fetch).not.toHaveBeenCalled()
    expect(client.fetch).not.toHaveBeenCalled()
    saved.stop()
  })

  it('prunes a cached entry that belongs to another student in the Saved copy', async () => {
    const store = memoryStore()
    const seedClient = createQueryClient()
    const seed = createQueryPersistence({ queryClient: seedClient, store })
    seedClient.setQueryData(keys.profile(), 'student A')
    seedClient.setQueryData(otherKeys.profile(), 'student B')
    await seed.save()
    await store.setItem(CACHE_OWNER_KEY, UUID)

    const saved = await startMobileCache({ client: fakeClient(null), store })
    await saved.ready

    expect(saved.queryClient.getQueryData(keys.profile())).toBe('student A')
    expect(saved.queryClient.getQueryData(otherKeys.profile())).toBeUndefined()
    saved.stop()
  })
})

describe('Saved copy ownership', () => {
  it('shows nothing from a cache with no owner marker', async () => {
    const store = memoryStore()
    const seedClient = createQueryClient()
    const seed = createQueryPersistence({ queryClient: seedClient, store })
    seedClient.setQueryData(keys.profile(), 'unattributable')
    await seed.save()

    const saved = await startMobileCache({ client: fakeClient(null), store })
    await saved.ready

    // No owner names the one uuid a Saved copy may show, so nothing is kept.
    expect(saved.queryClient.getQueryData(keys.profile())).toBeUndefined()
    const persisted = JSON.parse(store.read(CACHE_STORAGE_KEY) ?? '{"clientState":{"queries":[]}}')
    expect(persisted.clientState.queries).toEqual([])
    saved.stop()
  })
})
