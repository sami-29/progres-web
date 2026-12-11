import { describe, expect, it, vi } from 'vitest'
import { asStudentUuid, type SessionIdentity } from '@progres/client'
import {
  CACHE_OWNER_KEY,
  CACHE_STORAGE_KEY,
  bindSessionCache,
  createCacheIsolation,
  createQueryClient,
  createQueryPersistence,
  createStudentKeys,
  noStudentKey,
  startQueryCache,
  type KeyValueStore,
} from '@progres/hooks'

const OLD_UUID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
const NEW_UUID = '11111111-2222-3333-4444-555555555555'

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

/** A stored cache written by the previous student, plus its owner marker. */
const previousStudent = async (store: KeyValueStore) => {
  const queryClient = createQueryClient()
  const persistence = createQueryPersistence({ queryClient, store, buster: 'v1' })
  const keys = createStudentKeys(OLD_UUID)
  const isolation = createCacheIsolation({
    queryClient,
    persister: persistence.persister,
    store,
  })
  await isolation.prepare(OLD_UUID)
  queryClient.setQueryData(keys.profile(), { name: 'Old student' })
  await persistence.save()
  return { queryClient, persistence, keys, isolation }
}

describe('cache isolation', () => {
  it('wipes the previous student before the new student hydrates', async () => {
    const store = memoryStore()
    const previous = await previousStudent(store)

    const queryClient = createQueryClient()
    const persistence = createQueryPersistence({ queryClient, store, buster: 'v1' })
    const isolation = createCacheIsolation({
      queryClient,
      persister: persistence.persister,
      store,
    })

    await expect(isolation.prepare(NEW_UUID)).resolves.toBe(true)
    expect(await store.getItem(CACHE_STORAGE_KEY)).toBeNull()

    const [, ready] = persistence.start()
    await ready

    expect(queryClient.getQueryData(previous.keys.profile())).toBeUndefined()
    expect(await store.getItem(CACHE_OWNER_KEY)).toBe(NEW_UUID)
  })

  it('keeps the cache when the same student signs back in, whatever the uuid case', async () => {
    const store = memoryStore()
    const previous = await previousStudent(store)
    const isolation = createCacheIsolation({
      queryClient: previous.queryClient,
      persister: previous.persistence.persister,
      store,
    })

    await expect(isolation.prepare(OLD_UUID.toUpperCase())).resolves.toBe(false)

    expect(store.read(CACHE_STORAGE_KEY)).not.toBeNull()
    expect(await store.getItem(CACHE_OWNER_KEY)).toBe(OLD_UUID)
  })

  it('does not treat a disabled placeholder key as another student', async () => {
    const store = memoryStore()
    const queryClient = createQueryClient()
    const persistence = createQueryPersistence({ queryClient, store, buster: 'v1' })
    const keys = createStudentKeys(OLD_UUID)
    queryClient.setQueryData(keys.profile(), { name: 'Old student' })
    queryClient.setQueryData(noStudentKey('enrollments'), [])
    await persistence.save()

    const isolation = createCacheIsolation({
      queryClient,
      persister: persistence.persister,
      store,
    })

    await expect(isolation.prepare(OLD_UUID)).resolves.toBe(false)
    expect(store.read(CACHE_STORAGE_KEY)).not.toBeNull()
    expect(queryClient.getQueryData(noStudentKey('enrollments'))).toEqual([])
  })

  it('records the owner on first use without wiping anything', async () => {
    const store = memoryStore()
    const queryClient = createQueryClient()
    const persistence = createQueryPersistence({ queryClient, store, buster: 'v1' })
    const isolation = createCacheIsolation({
      queryClient,
      persister: persistence.persister,
      store,
    })

    await expect(isolation.prepare(OLD_UUID)).resolves.toBe(false)
    expect(await store.getItem(CACHE_OWNER_KEY)).toBe(OLD_UUID)
  })

  it('leaves a saved copy alone while there is no live session', async () => {
    const store = memoryStore()
    const previous = await previousStudent(store)
    const isolation = createCacheIsolation({
      queryClient: previous.queryClient,
      persister: previous.persistence.persister,
      store,
    })

    await expect(isolation.prepare(null)).resolves.toBe(false)
    expect(store.read(CACHE_STORAGE_KEY)).not.toBeNull()
    expect(await store.getItem(CACHE_OWNER_KEY)).toBe(OLD_UUID)
  })

  it('rejects a malformed uuid instead of attributing the cache to it', async () => {
    const store = memoryStore()
    const previous = await previousStudent(store)
    const isolation = createCacheIsolation({
      queryClient: previous.queryClient,
      persister: previous.persistence.persister,
      store,
    })

    await expect(isolation.prepare('not-a-uuid')).rejects.toThrow()
    expect(store.read(CACHE_STORAGE_KEY)).not.toBeNull()
    expect(await store.getItem(CACHE_OWNER_KEY)).toBe(OLD_UUID)
  })

  it('adopts an unmarked cache whose keys all belong to the student', async () => {
    const store = memoryStore()
    const previous = await previousStudent(store)
    await store.removeItem(CACHE_OWNER_KEY)
    const isolation = createCacheIsolation({
      queryClient: previous.queryClient,
      persister: previous.persistence.persister,
      store,
    })

    await expect(isolation.prepare(OLD_UUID)).resolves.toBe(false)
    expect(store.read(CACHE_STORAGE_KEY)).not.toBeNull()
    expect(await store.getItem(CACHE_OWNER_KEY)).toBe(OLD_UUID)
  })

  it('wipes a cache with no owner before a live student hydrates it', async () => {
    const store = memoryStore()
    const previous = await previousStudent(store)
    await store.removeItem(CACHE_OWNER_KEY)
    const queryClient = createQueryClient()
    const persistence = createQueryPersistence({ queryClient, store, buster: 'v1' })
    const isolation = createCacheIsolation({
      queryClient,
      persister: persistence.persister,
      store,
    })

    await expect(isolation.prepare(NEW_UUID)).resolves.toBe(true)
    expect(await store.getItem(CACHE_STORAGE_KEY)).toBeNull()
    expect(queryClient.getQueryData(previous.keys.profile())).toBeUndefined()
  })
})

describe('cache startup', () => {
  const deferred = <T>() => {
    let resolve!: (value: T) => void
    const promise = new Promise<T>((settle) => {
      resolve = settle
    })
    return { promise, resolve }
  }

  const clientWith = (uuid: string) => {
    const session: SessionIdentity = {
      uuid: asStudentUuid(uuid),
      individualId: null,
      establishmentId: null,
      userId: null,
      userName: null,
      expiresAt: null,
    }
    let current: SessionIdentity | null = session
    const listeners = new Set<(ended: SessionIdentity) => void>()
    return {
      session: () => current,
      onSessionEnded: (listener: (ended: SessionIdentity) => void) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
      end: () => {
        const ended = current
        current = null
        if (ended !== null) for (const listener of listeners) listener(ended)
      },
    }
  }

  it('wipes the previous student before hydrating the new one', async () => {
    const store = memoryStore()
    const previous = await previousStudent(store)
    const queryClient = createQueryClient()

    const running = await startQueryCache({
      client: clientWith(NEW_UUID),
      queryClient,
      platform: 'web',
      store,
      buster: 'v1',
    })
    await running.ready

    expect(queryClient.getQueryData(previous.keys.profile())).toBeUndefined()
    expect(await store.getItem(CACHE_OWNER_KEY)).toBe(NEW_UUID)
    running.stop()
  })

  it('hydrates the same student’s cache on a reload', async () => {
    const store = memoryStore()
    const previous = await previousStudent(store)
    const queryClient = createQueryClient()

    const running = await startQueryCache({
      client: clientWith(OLD_UUID),
      queryClient,
      platform: 'web',
      store,
      buster: 'v1',
    })
    await running.ready

    expect(queryClient.getQueryData(previous.keys.profile())).toEqual({ name: 'Old student' })
    running.stop()
  })

  it('hydrates a Saved copy when there is no live session', async () => {
    const store = memoryStore()
    const previous = await previousStudent(store)
    const queryClient = createQueryClient()
    const noSession = {
      session: () => null,
      onSessionEnded: () => () => undefined,
    }

    const running = await startQueryCache({
      client: noSession,
      queryClient,
      platform: 'mobile',
      store,
      buster: 'v1',
    })
    await running.ready

    expect(queryClient.getQueryData(previous.keys.profile())).toEqual({ name: 'Old student' })
    running.stop()
  })

  it('leaves nothing on web when the tab starts signed out', async () => {
    const store = memoryStore()
    const previous = await previousStudent(store)
    const queryClient = createQueryClient()
    const noSession = {
      session: () => null,
      onSessionEnded: () => () => undefined,
    }

    const running = await startQueryCache({
      client: noSession,
      queryClient,
      platform: 'web',
      store,
      buster: 'v1',
    })
    await running.ready

    expect(queryClient.getQueryData(previous.keys.profile())).toBeUndefined()
    expect(await store.getItem(CACHE_STORAGE_KEY)).toBeNull()
    expect(await store.getItem(CACHE_OWNER_KEY)).toBeNull()
    running.stop()
  })

  it('does not re-hydrate after a session end during hydration', async () => {
    const store = memoryStore()
    await previousStudent(store)
    const persisted = store.read(CACHE_STORAGE_KEY)
    const gate = deferred<string | null>()
    let held = false
    const slowStore: KeyValueStore = {
      getItem: (key) => {
        if (key === CACHE_STORAGE_KEY && !held) {
          held = true
          return gate.promise
        }
        return store.getItem(key)
      },
      setItem: (key, value) => store.setItem(key, value),
      removeItem: (key) => store.removeItem(key),
    }
    const client = clientWith(OLD_UUID)
    const queryClient = createQueryClient()

    const running = await startQueryCache({
      client,
      queryClient,
      platform: 'web',
      store: slowStore,
      buster: 'v1',
    })
    client.end()
    await new Promise((resolve) => setTimeout(resolve, 0))
    gate.resolve(persisted)
    await running.flush()

    expect(queryClient.getQueryCache().getAll()).toHaveLength(0)
    expect(await store.getItem(CACHE_STORAGE_KEY)).toBeNull()
    running.stop()
  })

  it('drops foreign keys in a mobile saved copy', async () => {
    const store = memoryStore()
    const keysA = createStudentKeys(OLD_UUID)
    const keysB = createStudentKeys(NEW_UUID)
    const seed = createQueryClient()
    const seedPersistence = createQueryPersistence({ queryClient: seed, store, buster: 'v1' })
    seed.setQueryData(keysA.profile(), 'student A')
    seed.setQueryData(keysB.profile(), 'student B')
    await seedPersistence.save()
    await store.setItem(CACHE_OWNER_KEY, OLD_UUID)
    const noSession = {
      session: () => null,
      onSessionEnded: () => () => undefined,
    }

    const queryClient = createQueryClient()
    const running = await startQueryCache({
      client: noSession,
      queryClient,
      platform: 'mobile',
      store,
      buster: 'v1',
    })
    await running.ready

    expect(queryClient.getQueryData(keysA.profile())).toBe('student A')
    expect(queryClient.getQueryData(keysB.profile())).toBeUndefined()
    running.stop()
  })

  it('drops foreign keys even when the owner marker matches', async () => {
    const store = memoryStore()
    const keysA = createStudentKeys(OLD_UUID)
    const keysB = createStudentKeys(NEW_UUID)
    const seed = createQueryClient()
    const seedPersistence = createQueryPersistence({ queryClient: seed, store, buster: 'v1' })
    seed.setQueryData(keysA.profile(), 'student A')
    seed.setQueryData(keysB.profile(), 'student B')
    await seedPersistence.save()
    await store.setItem(CACHE_OWNER_KEY, OLD_UUID)

    const queryClient = createQueryClient()
    const running = await startQueryCache({
      client: clientWith(OLD_UUID),
      queryClient,
      platform: 'web',
      store,
      buster: 'v1',
    })
    await running.ready

    expect(queryClient.getQueryData(keysA.profile())).toBe('student A')
    expect(queryClient.getQueryData(keysB.profile())).toBeUndefined()
    const stored = JSON.parse(store.read(CACHE_STORAGE_KEY) ?? '{}')
    expect(stored.clientState.queries).toHaveLength(1)
    expect(stored.clientState.queries[0].queryKey).toEqual(keysA.profile())
    running.stop()
  })
})

describe('session end', () => {
  const identity = (): SessionIdentity => ({
    uuid: asStudentUuid(OLD_UUID),
    individualId: null,
    establishmentId: null,
    userId: null,
    userName: null,
    expiresAt: null,
  })

  const fakeClient = () => {
    let current: SessionIdentity | null = identity()
    const listeners = new Set<(ended: SessionIdentity) => void>()
    return {
      session: () => current,
      onSessionEnded: (listener: (ended: SessionIdentity) => void) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
      end: () => {
        const ended = current
        current = null
        if (ended !== null) for (const listener of listeners) listener(ended)
      },
    }
  }

  it('wipes the query cache, the persisted cache and the owner on web', async () => {
    const store = memoryStore()
    const client = fakeClient()
    const queryClient = createQueryClient()
    const persistence = createQueryPersistence({ queryClient, store, buster: 'v1' })
    const keys = createStudentKeys(OLD_UUID)
    const isolation = createCacheIsolation({
      queryClient,
      persister: persistence.persister,
      store,
    })
    await isolation.prepare(OLD_UUID)
    queryClient.setQueryData(keys.profile(), { name: 'Amina' })
    await persistence.save()

    const stopPersisting = vi.fn()
    const binding = bindSessionCache({
      client,
      isolation,
      platform: 'web',
      stopPersisting,
    })
    client.end()
    await binding.flush()
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(stopPersisting).toHaveBeenCalledTimes(1)
    expect(queryClient.getQueryData(keys.profile())).toBeUndefined()
    expect(await store.getItem(CACHE_STORAGE_KEY)).toBeNull()
    expect(await store.getItem(CACHE_OWNER_KEY)).toBeNull()
    binding.stop()
  })

  it('keeps the cache as a Saved copy on mobile', async () => {
    const store = memoryStore()
    const client = fakeClient()
    const queryClient = createQueryClient()
    const persistence = createQueryPersistence({ queryClient, store, buster: 'v1' })
    const keys = createStudentKeys(OLD_UUID)
    const isolation = createCacheIsolation({
      queryClient,
      persister: persistence.persister,
      store,
    })
    await isolation.prepare(OLD_UUID)
    queryClient.setQueryData(keys.profile(), { name: 'Amina' })
    await persistence.save()

    const stopPersisting = vi.fn()
    const binding = bindSessionCache({
      client,
      isolation,
      platform: 'mobile',
      stopPersisting,
    })
    client.end()
    await binding.flush()

    expect(stopPersisting).not.toHaveBeenCalled()
    expect(queryClient.getQueryData(keys.profile())).toEqual({ name: 'Amina' })
    expect(store.read(CACHE_STORAGE_KEY)).not.toBeNull()
    binding.stop()
  })
})
