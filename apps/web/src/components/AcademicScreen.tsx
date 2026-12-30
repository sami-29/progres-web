import type {
  AcademicYear,
  Enrollment,
  SessionIdentity,
  StudentUuid,
} from '@progres/client'
import { formatDate, interpolate, pickLocalized, type Locale } from '@progres/i18n'
import { messages } from '../copy'
import {
  createStudentKeys,
  shouldRetryQuery,
  type QueryKey,
  type SessionSource,
  type StudentKeys,
} from '@progres/hooks/cache'
import { staleTimeFor, resolveFreshnessTier } from '@progres/hooks/freshness'
import { browserKeyValueStore } from '@progres/hooks/persistence'
import {
  createYearSelectionStore,
  orderEnrollments,
  resolveYearSelection,
  type YearSelection,
  type YearSelectionStore,
} from '@progres/hooks/selection'
import {
  resolveScreenState,
  type ScreenGate,
  type ScreenQueryResult,
  type ScreenState,
} from '@progres/hooks/state'
import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { href } from '../routes'
import { bootScreen, type Boot } from '../session/boot'
import { webQueryCache, type WebQueryCache } from '../session/queryCache'
import { DataRegion } from './DataRegion'
import { StateView } from './ScreenStates'
import { YearBar, type YearBarEnrollment } from './YearBar'
import type { CguClient } from './CguGate'
import type { ScreenFrame } from './ScreenFrame'

/** The session and year reads every academic screen shares (t35). */
export interface AcademicClient {
  /** Local only: the identity of a session already signed in, or `null`. */
  restore(): Promise<SessionIdentity | null>
  getEnrollments(uuid: StudentUuid): Promise<Enrollment[]>
  getCurrentYear(): Promise<AcademicYear | null>
  /** The live session, when the client has one; the cache uses it to attribute the copy. */
  session?(): SessionIdentity | null
  onSessionEnded?(listener: (identity: SessionIdentity) => void): () => void
}

/** The year a screen reads: the persisted selection's enrollment (ADR 0006). */
export interface AcademicScope {
  readonly uuid: StudentUuid
  readonly diaId: number
  readonly yearCode: string | null
}

export interface AcademicScreenProps<T, C extends AcademicClient> {
  readonly locale: Locale
  /** The screen's root class and skeleton, shared by its Ready and Loading frames. */
  readonly frame: ScreenFrame
  readonly title: string
  /** Where a student with no session goes; defaults to this locale's Connexion. */
  readonly signIn?: string
  /** Every state this screen declares, in the contract's order. */
  readonly states: readonly string[]
  /** Injected in tests; the page uses the client the boot module makes. */
  readonly client?: C
  /** Injected in tests; the page's client answers the CGU gate. */
  readonly gateClient?: CguClient | null
  /**
   * The query key the screen's own read is cached under. Every key comes from the one factory,
   * and carries the student, the year and the enrollment (ADR 0004, ADR 0006).
   */
  readonly queryKey: (keys: StudentKeys, scope: AcademicScope) => QueryKey
  /** Injected in tests; the page uses the web query cache (IndexedDB). */
  readonly cache?: WebQueryCache
  readonly store?: YearSelectionStore
  readonly isOnline?: () => boolean
  readonly now?: () => number
  readonly onLeave?: (href: string) => void
  /** The screen's Empty wording; an error is never worded as an empty. */
  readonly empty: string
  /** Optional extra note shown below `empty` when the whole screen is empty. */
  readonly emptyDetail?: string
  /** The screen's own reads for one enrollment; `null`-ish answers become Empty. */
  readonly load: (client: C, scope: AcademicScope) => Promise<T>
  /** Defaults to `null` or `[]`; Situation administrative has no single payload. */
  readonly isEmpty?: (data: T) => boolean
  /** A named condition in the data blocks the screen (the transport gate). */
  readonly gateOf?: (data: T) => ScreenGate | null
  /** The body; it gets the boot module's client for reads of its own (Situation's segments). */
  readonly children: (data: T, state: ScreenState<T>, client: C) => ComponentChildren
}

/** Upstream labels are data, not copy: show them in the script of the screen, else the other. */
const fieldLabel = (entry: Enrollment, locale: Locale): string => {
  return pickLocalized(entry.program.field, locale) ?? ''
}

const isMissing = <T,>(data: T): boolean =>
  data === null || data === undefined || (Array.isArray(data) && data.length === 0)

/**
 * The frame every administrative and service screen shares: it owns the session, the year
 * selection and the YearBar gates, and hands the selected enrollment to the screen's own read.
 * Loading never replaces data already on screen and a failed refetch over data stays Cached.
 */
export function AcademicScreen<T, C extends AcademicClient>(props: AcademicScreenProps<T, C>) {
  const frame = { ...props.frame, title: props.title, states: props.states }
  return bootScreen<C>(props, { frame }, (boot) => <AcademicBody<T, C> {...props} boot={boot} />)
}

function AcademicBody<T, C extends AcademicClient>(
  props: AcademicScreenProps<T, C> & { readonly boot: Boot<C> },
) {
  const locale = props.locale
  const client = props.boot.client
  const online = props.boot.online
  const copy = messages[locale]

  const clock = useRef(props.now ?? Date.now)
  clock.current = props.now ?? Date.now

  const [academic, setAcademic] = useState<ScreenQueryResult<true>>({ status: 'pending' })
  const [uuid, setUuid] = useState<StudentUuid | null>(null)
  const [entries, setEntries] = useState<YearBarEnrollment[]>([])
  const [currentYearCode, setCurrentYearCode] = useState<string | null>(null)
  const [selected, setSelected] = useState<YearSelection | null>(null)
  const [query, setQuery] = useState<ScreenQueryResult<T>>({ status: 'pending' })

  const academicRun = useRef(0)
  const dataRun = useRef(0)

  const createdStore = useRef<YearSelectionStore | null>(null)
  const store = (): YearSelectionStore => {
    if (props.store !== undefined) return props.store
    createdStore.current ??= createYearSelectionStore({ store: browserKeyValueStore() })
    return createdStore.current
  }

  const createdCache = useRef<WebQueryCache | null>(null)
  const cache = (): WebQueryCache => {
    if (props.cache !== undefined) return props.cache
    createdCache.current ??= webQueryCache()
    return createdCache.current
  }

  /** One read through the page cache; a failure over data keeps that data, which resolves Cached. */
  const readQuery = async <T,>(
    key: QueryKey,
    queryFn: () => Promise<T>,
    staleTime: number,
  ): Promise<ScreenQueryResult<T>> => {
    const queryClient = cache().queryClient
    try {
      await queryClient.query({
        queryKey: key,
        queryFn,
        staleTime,
        retry: shouldRetryQuery,
      })
      const state = queryClient.getQueryState<T>(key)
      return { status: 'success', data: state?.data ?? null, dataUpdatedAt: state?.dataUpdatedAt }
    } catch (error) {
      const state = queryClient.getQueryState<T>(key)
      return {
        status: 'error',
        error,
        ...(state?.data === undefined
          ? {}
          : { data: state.data, dataUpdatedAt: state.dataUpdatedAt }),
      }
    }
  }

  const keys = useRef<StudentKeys | null>(null)

  const loadAcademic = async (): Promise<void> => {
    const run = (academicRun.current += 1)
    setAcademic({ status: 'pending' })
    try {
      const identity = props.boot.identity
      try {
        // Wipe-before-hydrate, then the persisted copy is readable (#34). A test double with no
        // session reads through the cache without attributing it.
        const source: SessionSource | null =
          client.session !== undefined && client.onSessionEnded !== undefined
            ? {
                session: () => client.session?.() ?? null,
                onSessionEnded: (listener) =>
                  client.onSessionEnded?.(listener) ?? (() => undefined),
              }
            : null
        if (source !== null) await cache().start(source)
      } catch {
        // A cache that cannot start is not the screen's failure: the reads below still run.
      }
      const studentKeys = createStudentKeys(identity.uuid)
      keys.current = studentKeys
      const [enrollmentsRead, yearRead] = await Promise.all([
        readQuery(
          studentKeys.enrollments(),
          () => client.getEnrollments(identity.uuid),
          staleTimeFor('slow'),
        ),
        readQuery(
          studentKeys.currentYear(),
          () => client.getCurrentYear(),
          staleTimeFor('slow'),
        ),
      ])
      if (run !== academicRun.current) return
      if (
        (enrollmentsRead.status === 'error' && enrollmentsRead.data === undefined) ||
        (yearRead.status === 'error' && yearRead.data === undefined)
      ) {
        setAcademic({ status: 'error', error: enrollmentsRead.error ?? yearRead.error })
        return
      }
      const enrollments = Array.isArray(enrollmentsRead.data) ? enrollmentsRead.data : []
      const yearCode = yearRead.data?.code ?? null
      const ordered = orderEnrollments(enrollments, yearCode)
      const stored = await store().read(identity.uuid)
      if (run !== academicRun.current) return
      setUuid(identity.uuid)
      setEntries(
        ordered.map((entry) => ({
          diaId: entry.id,
          yearCode: entry.yearCode,
          label: fieldLabel(entry, locale),
        })),
      )
      setCurrentYearCode(yearCode)
      setSelected(
        resolveYearSelection({
          uuid: identity.uuid,
          enrollments: ordered,
          currentYearCode: yearCode,
          stored,
        }),
      )
      setAcademic({ status: 'success', data: true, dataUpdatedAt: clock.current() })
    } catch (error) {
      if (run === academicRun.current) setAcademic({ status: 'error', error })
    }
  }

  const latestAcademic = useRef(loadAcademic)
  latestAcademic.current = loadAcademic
  const latestLoad = useRef(props.load)
  latestLoad.current = props.load

  useEffect(() => {
    void latestAcademic.current()
  }, [])

  const scope: AcademicScope | null =
    uuid !== null && selected !== null
      ? { uuid, diaId: selected.diaId, yearCode: selected.yearCode }
      : null
  const scopeKey = scope === null ? '' : `${scope.uuid}:${scope.diaId}:${scope.yearCode ?? ''}`

  const loadData = async (target: AcademicScope): Promise<void> => {
    const run = (dataRun.current += 1)
    const studentKeys = keys.current
    setQuery({ status: 'pending' })
    if (studentKeys === null) return
    const tier = resolveFreshnessTier('slow', target.yearCode, currentYearCode)
    const read = await readQuery(
      props.queryKey(studentKeys, target),
      () => latestLoad.current(client, target),
      staleTimeFor(tier),
    )
    if (run === dataRun.current) setQuery(read)
  }

  useEffect(() => {
    if (scope === null) {
      dataRun.current += 1
      setQuery({ status: 'pending' })
      return
    }
    void loadData(scope)
    // `scopeKey` names every fact the read depends on, so a year switch is a new read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey])

  const choose = (selection: YearSelection): void => {
    setSelected(selection)
    void store().write(selection)
  }

  const gate: ScreenGate | null =
    scope === null
      ? { reason: 'no-enrollment' }
      : query.data !== undefined && query.data !== null && props.gateOf !== undefined
        ? props.gateOf(query.data)
        : null
  const staleTime = staleTimeFor(
    resolveFreshnessTier('slow', selected?.yearCode ?? null, currentYearCode),
  )
  const resolved: ScreenState<T> = resolveScreenState({
    query,
    session: 'live',
    online,
    now: clock.current(),
    staleTime,
    platform: 'web',
    gate,
  })

  const empty = props.isEmpty !== undefined ? props.isEmpty : (data: T) => isMissing(data)
  // The resolver calls `[]` and `null` empty; a screen with a composite payload says so itself.
  const dataIsEmpty =
    (resolved.kind === 'ready' || resolved.kind === 'cached') && empty(resolved.data)
  const frame = (): string => {
    if (academic.status === 'pending') return 'loading'
    if (academic.status === 'error') return 'error'
    if (scope === null) return 'gated'
    return dataIsEmpty ? 'empty' : resolved.kind
  }
  const busy = academic.status === 'pending' || resolved.kind === 'loading'

  const banner =
    resolved.kind !== 'cached'
      ? null
      : interpolate(
          resolved.reason === 'offline' ? copy.banner.offline : copy.banner.stale,
          { date: formatDate(locale, resolved.fetchedAt) },
        )

  return (
    <main
      class={props.frame.className}
      data-state={frame()}
      data-states={props.states.join(' ')}
      aria-busy={busy ? 'true' : 'false'}
    >
      <h1>{props.title}</h1>

      {academic.status === 'pending' && <StateView kind="loading" />}

      {academic.status === 'error' && (
        <StateView
          kind="error"
          message={copy.state.error}
          retryLabel={copy.state.retry}
          onRetry={() => void loadAcademic()}
        />
      )}

      {academic.status === 'success' && uuid !== null && (
        <YearBar
          locale={locale}
          uuid={uuid}
          enrollments={entries}
          currentYearCode={currentYearCode}
          selected={selected}
          onSelect={choose}
          enrollmentsHref={href(locale, 'enrollments')}
        />
      )}

      {academic.status === 'success' && scope !== null && (
        <>
          {banner !== null && (
            <p class="guide-cached" role="status">
              {banner}
            </p>
          )}

          <DataRegion
            locale={locale}
            busy={resolved.kind === 'loading'}
            placeholder={<StateView kind="loading" />}
          >
            {resolved.kind === 'error' && (
              <StateView
                kind="error"
                message={copy.state.error}
                retryLabel={copy.state.retry}
                onRetry={() => void loadData(scope)}
              />
            )}

            {(resolved.kind === 'empty' || dataIsEmpty) && (
              <StateView kind="empty" message={props.empty} detail={props.emptyDetail} />
            )}

            {((resolved.kind === 'ready' || resolved.kind === 'cached') && !dataIsEmpty) ||
            (resolved.kind === 'gated' && !empty(resolved.data as T))
              ? props.children(resolved.data as T, resolved, client)
              : null}
          </DataRegion>
        </>
      )}
    </main>
  )
}
