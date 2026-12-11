import { afterEach, describe, expect, it, vi } from 'vitest'
import { QueryObserver, focusManager, onlineManager } from '@tanstack/react-query'
import {
  asStudentUuid,
  RequestTimeoutError,
  SessionEndedError,
  TooManyAttemptsError,
  UpstreamError,
  type SessionIdentity,
} from '@progres/client'
import {
  createProgresQueryOptions,
  createQueryClient,
  createStudentKeys,
  NoLiveSessionError,
  QUERY_CACHE_MAX_AGE_MS,
  shouldRetryQuery,
} from '@progres/hooks'

const UUID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
const DAY = 24 * 60 * 60 * 1000
const MINUTE = 60 * 1000
const NOW = Date.parse('2026-10-29T12:00:00Z')

const identity = (): SessionIdentity => ({
  uuid: asStudentUuid(UUID),
  individualId: null,
  establishmentId: null,
  userId: null,
  userName: null,
  expiresAt: null,
})

const identityFor = (uuid: string): SessionIdentity => ({
  ...identity(),
  uuid: asStudentUuid(uuid),
})

/** The fake client seam: only the session facts the hooks read. */
const fakeClient = (session: SessionIdentity | null) => {
  let current = session
  const listeners = new Set<(ended: SessionIdentity) => void>()
  return {
    session: () => current,
    onSessionEnded: (listener: (ended: SessionIdentity) => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    start: (next: SessionIdentity) => {
      current = next
    },
    end: () => {
      const ended = current
      current = null
      if (ended !== null) for (const listener of listeners) listener(ended)
    },
  }
}

describe('query client defaults', () => {
  it('is offline-first, refetches on focus and reconnect, and never polls', () => {
    const defaults = createQueryClient().getDefaultOptions().queries

    expect(defaults?.networkMode).toBe('offlineFirst')
    expect(defaults?.refetchOnWindowFocus).toBe(true)
    expect(defaults?.refetchOnReconnect).toBe(true)
    expect(defaults?.refetchInterval).toBe(false)
    // A 30-day setTimeout overflows the timer limit; entries live until the session wipes them.
    expect(defaults?.gcTime).toBe(Number.POSITIVE_INFINITY)
    expect(QUERY_CACHE_MAX_AGE_MS).toBe(30 * DAY)
  })
})

describe('retry policy', () => {
  it('retries a network failure or a 5xx at most twice', () => {
    expect(shouldRetryQuery(0, new UpstreamError(null))).toBe(true)
    expect(shouldRetryQuery(1, new UpstreamError(503))).toBe(true)
    expect(shouldRetryQuery(2, new UpstreamError(503))).toBe(false)
    expect(shouldRetryQuery(0, new UpstreamError(500))).toBe(true)
  })

  it('never retries a client error, a timeout or a session end', () => {
    expect(shouldRetryQuery(0, new UpstreamError(404))).toBe(false)
    expect(shouldRetryQuery(0, new UpstreamError(400))).toBe(false)
    expect(shouldRetryQuery(0, new TooManyAttemptsError())).toBe(false)
    expect(shouldRetryQuery(0, new RequestTimeoutError())).toBe(false)
    expect(shouldRetryQuery(0, new SessionEndedError())).toBe(false)
    expect(shouldRetryQuery(0, new NoLiveSessionError())).toBe(false)
    expect(shouldRetryQuery(0, new Error('unexpected'))).toBe(false)
  })
})

describe('query gating', () => {
  it('runs no query without a live session', async () => {
    const queryClient = createQueryClient()
    const client = fakeClient(null)
    const keys = createStudentKeys(UUID)
    const fetch = vi.fn(async () => ({ name: 'Amina' }))
    const options = createProgresQueryOptions(client, {
      key: keys.profile(),
      tier: 'slow',
      fetch,
    })

    expect(options.enabled).toBe(false)
    await expect(queryClient.fetchQuery(options)).rejects.toBeInstanceOf(NoLiveSessionError)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('runs a query under the live session and the factory key', async () => {
    const queryClient = createQueryClient()
    const client = fakeClient(identity())
    const keys = createStudentKeys(UUID)
    const fetch = vi.fn(async ({ session }: { session: SessionIdentity }) => ({
      uuid: session.uuid,
    }))

    const options = createProgresQueryOptions(client, {
      key: keys.profile(),
      tier: 'slow',
      fetch,
    })

    await expect(queryClient.fetchQuery(options)).resolves.toEqual({ uuid: UUID })
    expect(options.enabled).toBe(true)
    expect(options.queryKey).toEqual(['progres', UUID, 'profile'])
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('refuses a key built for another student under a live session', async () => {
    const queryClient = createQueryClient()
    const otherUuid = '11111111-2222-3333-4444-555555555555'
    const client = fakeClient(identity())
    const keys = createStudentKeys(otherUuid)
    const fetch = vi.fn(async () => 'other student data')
    const options = createProgresQueryOptions(client, {
      key: keys.profile(),
      tier: 'slow',
      fetch,
    })

    await expect(queryClient.fetchQuery(options)).rejects.toBeInstanceOf(NoLiveSessionError)
    expect(options.enabled).toBe(false)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('matches an uppercase session uuid to the lowercase factory key', async () => {
    const queryClient = createQueryClient()
    const client = fakeClient(identityFor(UUID.toUpperCase()))
    const keys = createStudentKeys(UUID)
    const fetch = vi.fn(async () => 'value')
    const options = createProgresQueryOptions(client, {
      key: keys.profile(),
      tier: 'slow',
      fetch,
    })

    await expect(queryClient.fetchQuery(options)).resolves.toBe('value')
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})

describe('refetch triggers', () => {
  afterEach(() => {
    focusManager.setFocused(undefined)
    onlineManager.setOnline(true)
  })

  const observe = () => {
    const queryClient = createQueryClient()
    const keys = createStudentKeys(UUID)
    const client = fakeClient(identity())
    const fetch = vi.fn(async () => 'value')
    const options = createProgresQueryOptions(client, { key: keys.profile(), tier: 'slow', fetch })
    const observer = new QueryObserver(
      queryClient,
      queryClient.defaultQueryOptions({
        ...options,
        // A slow query is only refetched by a trigger once it is stale; keep this test about the trigger.
        staleTime: 0,
      }),
    )
    // The framework provider mounts the client; that is what subscribes to focus and connectivity.
    queryClient.mount()
    const unsubscribe = observer.subscribe(() => undefined)
    const stop = () => {
      unsubscribe()
      queryClient.unmount()
    }
    return { fetch, stop }
  }

  const settle = () => new Promise((resolve) => setTimeout(resolve, 25))

  it('refetches when the window regains focus', async () => {
    const { fetch, stop } = observe()
    await settle()

    focusManager.setFocused(false)
    focusManager.setFocused(true)
    await settle()

    expect(fetch).toHaveBeenCalledTimes(2)
    stop()
  })

  it('refetches when connectivity returns', async () => {
    const { fetch, stop } = observe()
    await settle()

    onlineManager.setOnline(false)
    onlineManager.setOnline(true)
    await settle()

    expect(fetch).toHaveBeenCalledTimes(2)
    stop()
  })
})

describe('tier cadence through the query client', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  const configured = (tier: 'settled' | 'slow' | 'live') => {
    const queryClient = createQueryClient()
    const client = fakeClient(identity())
    const keys = createStudentKeys(UUID)
    const fetch = vi.fn(async () => 'value')
    const options = createProgresQueryOptions(client, { key: keys.profile(), tier, fetch })
    const ensure = async () => {
      await queryClient.ensureQueryData({ ...options, revalidateIfStale: true })
      // `ensureQueryData` starts a stale refetch in the background and returns the cached value.
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    return { queryClient, options, fetch, ensure }
  }

  it('never refetches Settled data', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
    const { ensure, fetch } = configured('settled')

    await ensure()
    vi.setSystemTime(NOW + 400 * DAY)
    await ensure()

    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('refetches Slow data only after 24 hours', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
    const { ensure, fetch } = configured('slow')

    await ensure()
    vi.setSystemTime(NOW + DAY - 1)
    await ensure()
    expect(fetch).toHaveBeenCalledTimes(1)

    vi.setSystemTime(NOW + DAY + 1)
    await ensure()
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('refetches Live data after 15 minutes', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
    const { ensure, fetch } = configured('live')

    await ensure()
    vi.setSystemTime(NOW + 15 * MINUTE - 1)
    await ensure()
    expect(fetch).toHaveBeenCalledTimes(1)

    vi.setSystemTime(NOW + 15 * MINUTE + 1)
    await ensure()
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})
