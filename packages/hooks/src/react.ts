import { useCallback, useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { SessionIdentity } from '@progres/client'
import {
  createProgresQueryOptions,
  type ProgresQuerySpec,
  type SessionSource,
} from './queries'

const noSession = (): SessionIdentity | null => null

/** The live session as React state; a session end re-renders the screen read-only. */
export function useProgresSession(client: SessionSource): SessionIdentity | null {
  const subscribe = useCallback(
    (onChange: () => void) => client.onSessionEnded(onChange),
    [client],
  )
  const snapshot = useCallback(() => client.session(), [client])
  return useSyncExternalStore(subscribe, snapshot, noSession)
}

/**
 * The one hook screens call. A query is enabled only under a live session, and its key and
 * freshness tier come from the caller's factory key and declared tier.
 */
export function useProgresQuery<T>(client: SessionSource, spec: ProgresQuerySpec<T>) {
  const session = useProgresSession(client)
  const options = createProgresQueryOptions(client, spec)
  return useQuery({ ...options, enabled: options.enabled && session !== null })
}
