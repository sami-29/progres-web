import { asStudentUuid, type SessionIdentity } from '@progres/client'
import {
  CACHE_OWNER_KEY,
  CACHE_STORAGE_KEY,
  createQueryClient,
  createStudentKeys,
  type KeyValueStore,
} from '@progres/hooks'
import { describe, expect, it } from 'vitest'
import { startMobileCache, type MobileCache, type MobileCacheOptions } from './mobileCache'
import { createMobileShell, type ShellStatus } from './mobileShell'

const UUID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
const OTHER_UUID = '11111111-2222-3333-4444-555555555555'
const keys = createStudentKeys(UUID)

const identity = (uuid = UUID): SessionIdentity => ({
  uuid: asStudentUuid(uuid),
  individualId: null,
  establishmentId: null,
  userId: null,
  userName: null,
  expiresAt: null,
})

/** The phone store, with the failures a locked or corrupt database produces. */
interface TestStore extends KeyValueStore {
  read(key: string): string | null
  readonly failures: { read: boolean; write: boolean; remove: boolean }
}

const testStore = (): TestStore => {
  const items = new Map<string, string>()
  const failures = { read: false, write: false, remove: false }
  const locked = (): Error => new Error('database is locked')
  return {
    getItem: async (key) => {
      if (failures.read) throw locked()
      return items.get(key) ?? null
    },
    setItem: async (key, value) => {
      if (failures.write) throw locked()
      items.set(key, value)
    },
    removeItem: async (key) => {
      if (failures.remove) throw locked()
      items.delete(key)
    },
    read: (key) => items.get(key) ?? null,
    failures,
  }
}

/** The secure store, sessions included: one mutable fake for the whole app. */
const fakeClient = (initial: SessionIdentity | null) => {
  let current = initial
  const listeners = new Set<(ended: SessionIdentity) => void>()
  return {
    restore: async () => current,
    session: () => current,
    onSessionEnded: (listener: (ended: SessionIdentity) => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    setSession: (next: SessionIdentity | null) => {
      current = next
    },
    emitEnded: (ended: SessionIdentity) => {
      current = null
      for (const listener of listeners) listener(ended)
    },
    endSession: async () => {
      const ended = current
      current = null
      if (ended !== null) for (const listener of listeners) listener(ended)
    },
  }
}

/** Records every cache the shell started, so a test can drive and count the restarts. */
const started = () => {
  const caches: MobileCache[] = []
  const startCache = async (options: MobileCacheOptions): Promise<MobileCache> => {
    const cache = await startMobileCache(options)
    caches.push(cache)
    return cache
  }
  return { caches, startCache }
}

const shellOver = (options: {
  client: ReturnType<typeof fakeClient>
  store: TestStore
  queryClient: ReturnType<typeof createQueryClient>
  startCache: (options: MobileCacheOptions) => Promise<MobileCache>
}) => {
  const seen: ShellStatus[] = []
  const shell = createMobileShell({ ...options, onStatus: (next) => seen.push(next) })
  return { shell, seen }
}

/** Student A's Saved copy on the phone, written through the real cache, then left alone. */
const withSavedCopy = async (store: TestStore, queryClient: ReturnType<typeof createQueryClient>) => {
  const running = started()
  const live = shellOver({ client: fakeClient(identity()), store, queryClient, startCache: running.startCache })
  await live.shell.boot()
  queryClient.setQueryData(keys.profile(), 'student A')
  await running.caches[0]?.save()
  live.shell.dispose()
}

describe('mobile shell boot', () => {
  it('renders the destinations when the session restores', async () => {
    const store = testStore()
    const queryClient = createQueryClient()
    const running = started()
    const { shell, seen } = shellOver({
      client: fakeClient(identity()),
      store,
      queryClient,
      startCache: running.startCache,
    })

    await shell.boot()

    expect(shell.status()).toBe('signedIn')
    expect(seen).toEqual(['signedIn'])
    shell.dispose()
  })

  it('shows the Saved copy only while the owner marker names the cached student', async () => {
    const store = testStore()
    const queryClient = createQueryClient()
    await withSavedCopy(store, queryClient)

    const running = started()
    const saved = shellOver({
      client: fakeClient(null),
      store,
      queryClient: createQueryClient(),
      startCache: running.startCache,
    })
    await saved.shell.boot()

    expect(saved.shell.status()).toBe('saved')
    expect(running.caches[0]?.queryClient.getQueryData(keys.profile())).toBe('student A')
    saved.shell.dispose()

    // The same phone with no marker names nobody: an unattributable cache is never a Saved copy.
    await store.removeItem(CACHE_OWNER_KEY)
    const orphan = shellOver({
      client: fakeClient(null),
      store,
      queryClient: createQueryClient(),
      startCache: started().startCache,
    })
    await orphan.shell.boot()
    expect(orphan.shell.status()).toBe('signedOut')
    orphan.shell.dispose()
  })
})

describe('mobile shell session end', () => {
  it('reaches a status even when the upstream uuid is not canonical', async () => {
    const store = testStore()
    const queryClient = createQueryClient()
    const client = fakeClient(identity())
    const running = started()
    const { shell } = shellOver({ client, store, queryClient, startCache: running.startCache })
    await shell.boot()
    queryClient.setQueryData(keys.profile(), 'Amina')

    // `login` accepts any non-empty string upstream, so this identity is reachable.
    client.emitEnded(identity('not-a-uuid'))

    expect(shell.status()).toBe('saved')
    shell.dispose()
  })

  it('is signed out when a bad-uuid session ends over an empty cache', async () => {
    const store = testStore()
    const client = fakeClient(identity())
    const running = started()
    const { shell } = shellOver({
      client,
      store,
      queryClient: createQueryClient(),
      startCache: running.startCache,
    })
    await shell.boot()

    client.emitEnded(identity('not-a-uuid'))

    expect(shell.status()).toBe('signedOut')
    shell.dispose()
  })
})

describe('mobile shell boot failure after hydration', () => {
  it('clears a hydrated cache that fails late and never signs the next student in over it', async () => {
    const store = testStore()
    const queryClient = createQueryClient()
    await withSavedCopy(store, queryClient)
    expect(store.read(CACHE_STORAGE_KEY)).not.toBeNull()

    const client = fakeClient(null)
    // The boot hydrates student A's blob, then fails once at the owner-marker read: the late
    // failure a locked database or a full disk produces after the data is already in memory.
    // The following sign-in starts normally, as it would once the fault clears.
    let failNext = true
    const lateFailure = async (options: MobileCacheOptions): Promise<MobileCache> => {
      const cache = await startMobileCache(options)
      await cache.ready
      if (!failNext) return cache
      failNext = false
      return { ...cache, ready: Promise.reject(new Error('database is locked')) }
    }
    const { shell } = shellOver({ client, store, queryClient, startCache: lateFailure })
    await shell.boot()

    expect(shell.status()).toBe('signedOut')
    // Fail closed: the hydrated entry and the stored copy are gone, not merely forgotten.
    expect(queryClient.getQueryData(keys.profile())).toBeUndefined()
    expect(store.read(CACHE_STORAGE_KEY)).toBeNull()
    expect(store.read(CACHE_OWNER_KEY)).toBeNull()

    // The next student signs in over the same client: nothing of A's may be readable at any point.
    client.setSession(identity(OTHER_UUID))
    await shell.signIn()
    expect(shell.status()).toBe('signedIn')
    expect(queryClient.getQueryData(keys.profile())).toBeUndefined()
    shell.dispose()
  })
})

describe('mobile shell deliberate logout', () => {
  it('wipes the copy and the owner marker from one shell call and ends signed out', async () => {
    const store = testStore()
    const queryClient = createQueryClient()
    const client = fakeClient(identity())
    const running = started()
    const { shell, seen } = shellOver({
      client,
      store,
      queryClient,
      startCache: running.startCache,
    })
    await shell.boot()
    expect(shell.status()).toBe('signedIn')
    queryClient.setQueryData(keys.profile(), 'Amina')
    await running.caches[0]?.save()

    await shell.logout()

    expect(shell.status()).toBe('signedOut')
    expect(seen.at(-1)).toBe('signedOut')
    expect(client.session()).toBeNull()
    expect(queryClient.getQueryData(keys.profile())).toBeUndefined()
    expect(store.read(CACHE_STORAGE_KEY)).toBeNull()
    expect(store.read(CACHE_OWNER_KEY)).toBeNull()
    shell.dispose()
  })

  it('still ends signed out and wipes when the session end rejects', async () => {
    const store = testStore()
    const queryClient = createQueryClient()
    const client = fakeClient(identity())
    const running = started()
    const { shell } = shellOver({ client, store, queryClient, startCache: running.startCache })
    await shell.boot()
    queryClient.setQueryData(keys.profile(), 'Amina')
    await running.caches[0]?.save()
    client.endSession = async () => {
      throw new Error('already gone')
    }

    await expect(shell.logout()).resolves.toBeUndefined()

    expect(shell.status()).toBe('signedOut')
    expect(queryClient.getQueryData(keys.profile())).toBeUndefined()
    expect(store.read(CACHE_STORAGE_KEY)).toBeNull()
    expect(store.read(CACHE_OWNER_KEY)).toBeNull()
    shell.dispose()
  })
})

describe('mobile shell sign-in over a Saved copy', () => {
  it('refuses the destinations when the restart and the wipe both fail', async () => {
    const store = testStore()
    const queryClient = createQueryClient()
    await withSavedCopy(store, queryClient)

    const client = fakeClient(null)
    const running = started()
    const { shell } = shellOver({ client, store, queryClient, startCache: running.startCache })
    await shell.boot()
    expect(shell.status()).toBe('saved')

    // The second student signs in and the store stops answering: the restart dies where the
    // uuid comparison reads the owner marker, and the wipe cannot be proven either.
    client.setSession(identity(OTHER_UUID))
    store.failures.read = true
    store.failures.write = true
    store.failures.remove = true
    await shell.signIn()

    // The copy may still be on the phone, so the app must not hydrate it: it stays on the
    // sign-in route rather than showing the new student's data over the old copy.
    expect(shell.status()).toBe('signedOut')
    expect(queryClient.getQueryData(keys.profile())).toBeUndefined()
    shell.dispose()
  })

  it('deletes the old copy when the restart fails but the store can still delete', async () => {
    const store = testStore()
    const queryClient = createQueryClient()
    await withSavedCopy(store, queryClient)

    const client = fakeClient(null)
    const running = started()
    const { shell } = shellOver({ client, store, queryClient, startCache: running.startCache })
    await shell.boot()
    expect(shell.status()).toBe('saved')

    client.setSession(identity(OTHER_UUID))
    // Only reads fail: the restart cannot complete, but the wipe can still be proven.
    store.failures.read = true
    await shell.signIn()

    expect(shell.status()).toBe('signedIn')
    expect(store.read(CACHE_STORAGE_KEY)).toBeNull()
    expect(store.read(CACHE_OWNER_KEY)).toBeNull()
    shell.dispose()

    // Nothing is left for the next launch to hydrate either.
    store.failures.read = false
    const next = started()
    const relaunch = shellOver({
      client: fakeClient(null),
      store,
      queryClient: createQueryClient(),
      startCache: next.startCache,
    })
    await relaunch.shell.boot()

    expect(relaunch.shell.status()).toBe('signedOut')
    expect(next.caches[0]?.queryClient.getQueryData(keys.profile())).toBeUndefined()
    relaunch.shell.dispose()
  })

  it('runs one restart for two overlapping sign-in notifications', async () => {
    const store = testStore()
    const queryClient = createQueryClient()
    await withSavedCopy(store, queryClient)

    const client = fakeClient(null)
    const running = started()
    const { shell } = shellOver({ client, store, queryClient, startCache: running.startCache })
    await shell.boot()
    const before = running.caches.length

    // The sign-in screen's effect can fire twice while the first restart is still in flight.
    client.setSession(identity(OTHER_UUID))
    await Promise.all([shell.signIn(), shell.signIn()])

    // One restart means one tracked persister: no second subscription survives outside wipe().
    expect(running.caches.length - before).toBe(1)
    expect(shell.status()).toBe('signedIn')
    shell.dispose()
  })
})
