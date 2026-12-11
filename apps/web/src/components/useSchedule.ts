import type { StudentUuid } from '@progres/client'
import {
  browserKeyValueStore,
  createYearSelectionStore,
  type ScreenQueryResult,
  type SessionSource,
  type YearSelection,
  type YearSelectionStore,
} from '@progres/hooks/cache'
import { useEffect, useRef, useState } from 'preact/hooks'
import type { Boot } from '../session/boot'
import { webQueryCache, type WebQueryCache } from '../session/queryCache'
import { useRefetchPolicy } from '../session/useRefetchPolicy'
import { keepData } from './queryState'
import type { ScheduleRead } from './scheduleQueries'
import { loadYearContext, type YearContext, type YearContextClient } from './yearContext'

interface Scope extends YearContext {
  readonly uuid: StudentUuid
}

interface ScheduleOptions<C> {
  readonly boot: Boot<C>
  readonly cache?: WebQueryCache
  readonly store?: YearSelectionStore
}

/** Loads and switches the dedicated schedule screens, keeping rows only for the same enrollment. */
export function useSchedule<C extends YearContextClient & Partial<SessionSource>, T>(
  { boot, cache, store }: ScheduleOptions<C>,
  read: (input: ScheduleRead<C>) => Promise<ScreenQueryResult<T>>,
) {
  const { client, identity, online } = boot
  const selectionStore = useRef<YearSelectionStore | null>(null)
  const storeFor = (): YearSelectionStore =>
    store ?? (selectionStore.current ??= createYearSelectionStore({ store: browserKeyValueStore() }))
  const cacheFor = (): WebQueryCache => cache ?? webQueryCache()
  const [scope, setScope] = useState<Scope | null>(null)
  const [query, setQuery] = useState<ScreenQueryResult<T>>({ status: 'pending' })
  const run = useRef(0)

  const loadSelection = async (
    context: Scope,
    request: number,
    refresh: boolean,
  ): Promise<void> => {
    const selection = context.selected
    const enrollment = context.enrollments.find((entry) => entry.id === selection?.diaId)
    if (selection === null || enrollment === undefined) {
      setQuery({ status: 'success', data: null })
      return
    }

    const result = await read({
      queryClient: cacheFor().queryClient,
      client,
      selection,
      currentYearCode: context.currentYearCode,
      enrollment,
      refresh,
    })
    if (request === run.current) setQuery(result)
  }

  const load = async (refresh = false): Promise<void> => {
    const request = ++run.current
    setQuery((previous) => ({ status: 'pending', ...keepData(previous) }))
    try {
      if (client.session !== undefined && client.onSessionEnded !== undefined) {
        try {
          await cacheFor().start({
            session: () => client.session?.() ?? null,
            onSessionEnded: (listener) => client.onSessionEnded?.(listener) ?? (() => undefined),
          })
        } catch {
          // A storage failure still allows the screen to read through the in-memory cache.
        }
      }
      const context = {
        uuid: identity.uuid,
        ...await loadYearContext({
          client,
          queryClient: cacheFor().queryClient,
          store: storeFor(),
          uuid: identity.uuid,
          refresh,
        }),
      }
      if (request !== run.current) return
      if (scope?.selected?.diaId !== context.selected?.diaId) setQuery({ status: 'pending' })
      setScope(context)
      await loadSelection(context, request, refresh)
    } catch (error) {
      if (request === run.current) {
        setQuery((previous) => ({ status: 'error', error, ...keepData(previous) }))
      }
    }
  }

  const latestLoad = useRef(load)
  latestLoad.current = load
  useEffect(() => {
    void latestLoad.current()
    return () => { run.current += 1 }
  }, [])
  useRefetchPolicy(online, () => void latestLoad.current(true))

  const choose = (selection: YearSelection): void => {
    if (scope === null) return
    const next = { ...scope, selected: selection }
    const request = ++run.current
    setScope(next)
    setQuery({ status: 'pending' })
    void storeFor().write(selection)
    void loadSelection(next, request, false).catch((error: unknown) => {
      if (request === run.current) setQuery({ status: 'error', error })
    })
  }

  return { scope, query, choose, retry: () => void load(true) }
}
