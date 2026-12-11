/** @vitest-environment happy-dom */
import { asStudentUuid, type SessionIdentity, type SessionStore } from '@progres/client'
import {
  CACHE_OWNER_KEY,
  createStudentKeys,
  resolveScreenState,
  staleTimeFor,
  type KeyValueStore,
} from '@progres/hooks'
import { CACHE_STORAGE_KEY } from '@progres/hooks/persistence'
import { describe, expect, it, vi } from 'vitest'
import { browserSessionData, startWebSession } from './webSession'
import { clearWebQueryCache, createWebQueryCache } from './queryCache'

const UUID = asStudentUuid('3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a')
const NOW = new Date(2026, 9, 27, 12, 0, 0).getTime()
const DAY = 24 * 60 * 60 * 1000

const identity: SessionIdentity = {
  uuid: UUID,
  individualId: 7,
  establishmentId: 3,
  userId: 42,
  userName: 'Amina',
  matricule: '2026 16 0481742',
  expiresAt: null,
}

const live = () => ({
  session: () => identity,
  onSessionEnded: () => () => undefined,
})

const memoryStore = (
  entries = new Map<string, string>(),
): KeyValueStore & { readonly entries: Map<string, string> } => ({
  entries,
  getItem: (key) => entries.get(key) ?? null,
  setItem: (key, value) => {
    entries.set(key, value)
  },
  removeItem: (key) => {
    entries.delete(key)
  },
})

const silentStore = (): SessionStore => ({
  load: () => null,
  save: () => undefined,
  clear: () => undefined,
})

const keys = createStudentKeys(UUID)
const read = { start: NOW, end: NOW, marker: 'read' }
const queryFn = vi.fn(async () => read)

describe('the web query cache', () => {
  it('hydrates what the last visit read, so an offline reload is Cached and never Error', async () => {
    const store = memoryStore()

    const first = createWebQueryCache({ store })
    await first.start(live())
    await first.queryClient.query({
      queryKey: keys.enrollments(),
      queryFn,
      staleTime: staleTimeFor('slow'),
    })
    await first.flush()
    first.stop()
    expect(await store.getItem(CACHE_STORAGE_KEY)).not.toBeNull()

    const second = createWebQueryCache({ store })
    await second.start(live())

    const hydrated = second.queryClient.getQueryState(keys.enrollments())
    expect(hydrated?.data).toEqual(read)
    const state = resolveScreenState({
      query: {
        status: 'error',
        error: new Error('offline'),
        data: hydrated?.data,
        dataUpdatedAt: hydrated?.dataUpdatedAt,
      },
      session: 'live',
      online: false,
      now: NOW + 2 * DAY,
      staleTime: staleTimeFor('slow'),
      platform: 'web',
    })
    expect(state.kind).toBe('cached')
    // The persisted copy was read, not fetched again.
    expect(queryFn).toHaveBeenCalledTimes(1)
  })

  it('leaves no query data behind when the student signs out', async () => {
    const store = memoryStore()
    const cache = createWebQueryCache({ store })
    await cache.start(live())
    await cache.queryClient.query({ queryKey: keys.profile(), queryFn })
    await cache.flush()
    expect(cache.queryClient.getQueryCache().getAll()).toHaveLength(1)
    expect(await store.getItem(CACHE_STORAGE_KEY)).not.toBeNull()

    const redirect = vi.fn()
    const session = startWebSession({
      client: {
        onSessionEnded: () => () => undefined,
        endSession: async () => undefined,
      },
      data: browserSessionData(() => cache.clear(), silentStore()),
      redirect,
      logout: async () => undefined,
      channelFactory: null,
    })
    await session.signOut()

    expect(cache.queryClient.getQueryCache().getAll()).toHaveLength(0)
    expect(await store.getItem(CACHE_STORAGE_KEY)).toBeNull()
    expect(await store.getItem(CACHE_OWNER_KEY)).toBeNull()
    expect(redirect).toHaveBeenCalledWith('signed-out')
    session.stop()
  })

  it('wipes the same data from the page-level cache on a sign-out', async () => {
    const store = memoryStore()
    await store.setItem(CACHE_STORAGE_KEY, JSON.stringify({ stale: true }))
    await store.setItem(CACHE_OWNER_KEY, UUID)

    await clearWebQueryCache({ store })

    expect(await store.getItem(CACHE_STORAGE_KEY)).toBeNull()
    expect(await store.getItem(CACHE_OWNER_KEY)).toBeNull()
  })
})
