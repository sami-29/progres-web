import { shouldRetryQuery, staleTimeFor, type QueryKey } from '@progres/hooks'
import type { ScreenQueryResult, SessionState } from '@progres/hooks'
import type { createQueryClient } from '@progres/hooks'

/** The QueryClient the shared factory builds; mobile never reaches into TanStack directly. */
export type MobileQueryClient = ReturnType<typeof createQueryClient>

export interface ReadOptions<T> {
  readonly queryClient: MobileQueryClient
  readonly key: QueryKey
  readonly session: SessionState
  readonly fetch: () => Promise<T>
  readonly staleTime?: number
}

const resultOf = <T>(state: {
  readonly data: T | undefined
  readonly dataUpdatedAt: number
} | undefined): ScreenQueryResult<T> => {
  if (state === undefined || state.data === undefined) {
    return { status: 'success', data: null }
  }
  return { status: 'success', data: state.data, dataUpdatedAt: state.dataUpdatedAt }
}

/**
 * One read through the shared cache. A live session reads (a cached, fresh answer costs no
 * request); a Saved copy only reads what the cache already holds and can never fetch, which is
 * what makes "a Saved copy fires no request" true by construction rather than by discipline.
 */
export async function readThroughCache<T>(options: ReadOptions<T>): Promise<ScreenQueryResult<T>> {
  const staleTime = options.staleTime ?? staleTimeFor('slow')
  if (options.session === 'saved') {
    return resultOf(options.queryClient.getQueryState<T>(options.key))
  }

  try {
    await options.queryClient.fetchQuery({
      queryKey: options.key,
      queryFn: options.fetch,
      staleTime,
      retry: shouldRetryQuery,
    })
  } catch (error) {
    // A failed refetch over data keeps that data: the state resolver turns this into Cached.
    const previous = options.queryClient.getQueryState<T>(options.key)
    return previous?.data === undefined
      ? { status: 'error', error }
      : {
          status: 'error',
          error,
          data: previous.data,
          dataUpdatedAt: previous.dataUpdatedAt,
        }
  }
  return resultOf(options.queryClient.getQueryState<T>(options.key))
}
