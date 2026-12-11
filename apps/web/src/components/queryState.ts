import {
  shouldRetryQuery,
  type QueryClient,
  type QueryKey,
  type ScreenQueryResult,
} from '@progres/hooks/cache'

/**
 * What a retry or a refetch keeps: the data already on screen and the instant it arrived.
 * Loading never replaces content, and a failed refetch over that data resolves as Cached.
 */
export function keepData<T>(
  previous: ScreenQueryResult<T>,
): Pick<ScreenQueryResult<T>, 'data' | 'dataUpdatedAt'> {
  return {
    ...(previous.data === undefined ? {} : { data: previous.data }),
    ...(previous.dataUpdatedAt === undefined ? {} : { dataUpdatedAt: previous.dataUpdatedAt }),
  }
}

/** Reads through the web cache and preserves a prior answer when a refresh fails. */
export async function readWebQuery<T>(
  queryClient: QueryClient,
  queryKey: QueryKey,
  queryFn: () => Promise<T>,
  staleTime: number,
): Promise<ScreenQueryResult<T>> {
  try {
    const data = await queryClient.query({ queryKey, queryFn, staleTime, retry: shouldRetryQuery })
    return { status: 'success', data, dataUpdatedAt: queryClient.getQueryState(queryKey)?.dataUpdatedAt }
  } catch (error) {
    const cached = queryClient.getQueryState<T>(queryKey)
    return {
      status: 'error',
      error,
      ...(cached?.data === undefined
        ? {}
        : { data: cached.data, dataUpdatedAt: cached.dataUpdatedAt }),
    }
  }
}
