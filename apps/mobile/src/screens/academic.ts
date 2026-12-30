import { UpstreamError, type Enrollment, type StudentUuid } from '@progres/client'
import { formatDate, interpolate, messages, pickLocalized, type Locale } from '@progres/i18n'
import {
  orderEnrollments,
  resolveFreshnessTier,
  resolveYearSelection,
  staleTimeFor,
  type FreshnessTier,
  type QueryStatus,
  type ScreenQueryResult,
  type SessionState,
  type YearSelection,
} from '@progres/hooks'
import { notSavedText, resolveState, showsAnswer } from './model'

/**
 * Every query-backed mobile screen declares these seven, in this order (ADR 0006, inventory
 * "The state contract"). The Saved copy is mobile-only; the gate is where a named condition
 * applies, and a screen with no gate simply never reaches it.
 */
export const SCREEN_STATES = [
  'loading',
  'empty',
  'error',
  'cached',
  'ready',
  'saved-copy',
  'gated',
] as const

export type ScreenKind = (typeof SCREEN_STATES)[number]

/** The enrollment a mobile screen reads: the persisted selection plus the student it belongs to. */
export interface AcademicScope {
  readonly uuid: StudentUuid
  readonly diaId: number
  readonly yearCode: string | null
}

/** A condition MESRS's own data puts on the screen: a reason and, for the first one, the year. */
export interface FrameGate {
  readonly reason: 'no-enrollment' | 'transport-not-activated'
  readonly year?: string | null
}

/** One enrollment as the year line shows it: the year, and the student's own filière label. */
export interface YearEntry {
  readonly diaId: number
  readonly yearCode: string | null
  readonly label: string
}

export interface AcademicFrameInput {
  readonly uuid: StudentUuid
  readonly enrollments: readonly Enrollment[]
  readonly currentYearCode: string | null
  readonly stored: YearSelection | null
  readonly locale: Locale
}

export interface AcademicFrame {
  /** Current year first, then the past years newest first. */
  readonly entries: readonly YearEntry[]
  readonly selected: YearSelection | null
  /** The enrollment the screen reads; `null` is the no-enrollment gate. */
  readonly scope: AcademicScope | null
  readonly gate: FrameGate | null
}

/** Upstream labels are data, not copy: show them in the script of the screen, else the other. */
const fieldLabel = (entry: Enrollment, locale: Locale): string => {
  return pickLocalized(entry.program.field, locale) ?? ''
}

/**
 * The one enrollment every academic screen reads, resolved from the same persisted selection web
 * uses (ADR 0006). A student with no enrollment is gated; nothing is invented for them.
 */
export function academicFrameOf(input: AcademicFrameInput): AcademicFrame {
  const ordered = orderEnrollments(input.enrollments, input.currentYearCode)
  const entries: readonly YearEntry[] = ordered.map((entry) => ({
    diaId: entry.id,
    yearCode: entry.yearCode,
    label: fieldLabel(entry, input.locale),
  }))
  const selected = resolveYearSelection({
    uuid: input.uuid,
    enrollments: ordered,
    currentYearCode: input.currentYearCode,
    stored: input.stored,
  })
  if (selected === null) {
    return {
      entries,
      selected: null,
      scope: null,
      gate: { reason: 'no-enrollment', year: input.currentYearCode },
    }
  }

  return {
    entries,
    selected,
    scope: { uuid: input.uuid, diaId: selected.diaId, yearCode: selected.yearCode },
    gate: null,
  }
}

/** A student with no enrollment at all: the one state every academic screen must declare. */
export const noEnrollmentFrame = (year: string | null): AcademicFrame => ({
  entries: [],
  selected: null,
  scope: null,
  gate: { reason: 'no-enrollment', year },
})

/** A past year is Settled, so a screen reading it never refetches (ADR 0004). */
export function staleTimeOf(
  base: FreshnessTier,
  scope: AcademicScope | null,
  currentYearCode: string | null,
): number {
  return staleTimeFor(resolveFreshnessTier(base, scope?.yearCode ?? null, currentYearCode))
}

// The disabled placeholder key lives in the one key factory, so the isolation layer understands
// its sentinel; the screens keep importing it from here.
export { noStudentKey } from '@progres/hooks'

/** The slice of a TanStack query result a screen resolves its state from. */
export interface ScreenQueryPart {
  readonly status: QueryStatus
  readonly data?: unknown
  readonly error?: unknown
  readonly dataUpdatedAt?: number
}

/** One TanStack query result as the slice a screen resolves its state from. */
export const queryPart = (result: {
  readonly status: QueryStatus
  readonly data?: unknown
  readonly error?: unknown
  readonly dataUpdatedAt?: number
}): ScreenQueryPart => ({
  status: result.status,
  data: result.data,
  error: result.error,
  dataUpdatedAt: result.dataUpdatedAt,
})

/** A screen with one read: its own result, with the type the screen knows it holds. */
export const singleQuery = <T,>(part: ScreenQueryPart): ScreenQueryResult<T> => ({
  status: part.status,
  data: part.data as T | undefined,
  error: part.error,
  ...(part.dataUpdatedAt === undefined ? {} : { dataUpdatedAt: part.dataUpdatedAt }),
})

/**
 * Several reads as one: any failure fails the screen (no partial answer is merged), any read
 * still in flight keeps it loading, and the screen is dated by its oldest write so the banner
 * never claims fresher data than it has.
 */
export function combineQueries<T>(
  parts: readonly ScreenQueryPart[],
  merge: (values: readonly unknown[]) => T,
): ScreenQueryResult<T> {
  const failed = parts.find((part) => part.status === 'error')
  if (failed !== undefined) return { status: 'error', error: failed.error }
  if (parts.some((part) => part.status === 'pending')) return { status: 'pending' }

  const dates = parts
    .map((part) => part.dataUpdatedAt)
    .filter((at): at is number => typeof at === 'number' && Number.isFinite(at))
  const data = merge(parts.map((part) => part.data))
  return dates.length === 0
    ? { status: 'success', data }
    : { status: 'success', data, dataUpdatedAt: Math.min(...dates) }
}

/** The frame's own reads (the enrollment, the current year) as the state a screen reports. */
export const frameQuery = (parts: readonly ScreenQueryPart[]): ScreenQueryResult<true> =>
  combineQueries(parts, () => true as const)

/**
 * MESRS unreachable: the client raises an `UpstreamError` with no status, and a hung request is
 * the same failure. That is what mobile calls offline, because RN ships no connectivity API and
 * this ticket adds no dependency for one.
 */
export function isUnreachable(error: unknown): boolean {
  return error instanceof UpstreamError && error.status === null
}

/** Online unless a read failed because MESRS could not be reached; a 5xx stays online. */
export function onlineFrom(parts: readonly ScreenQueryPart[]): boolean {
  return !parts.some((part) => part.status === 'error' && isUnreachable(part.error))
}

/** The one wording a frame shows: the gate's reason, or the screen's own Empty. */
export const stateMessage = (
  kind: ScreenKind,
  gate: string | null,
  empty: string,
): string | null => (kind === 'gated' ? gate : kind === 'empty' ? empty : null)

/**
 * The frame's own reads joined to the screen's. A failed enrollment read is an Error, never the
 * no-enrollment gate: MESRS being unreachable is not the same answer as "you are not enrolled".
 */
export function withFrame<T>(
  frame: ScreenQueryResult<true>,
  query: ScreenQueryResult<T>,
): ScreenQueryResult<T> {
  if (frame.status === 'error') return { status: 'error', error: frame.error }
  if (query.status === 'error') return query
  if (frame.status === 'pending' || query.status === 'pending') return { status: 'pending' }
  const dates = [frame.dataUpdatedAt, query.dataUpdatedAt].filter(
    (at): at is number => typeof at === 'number' && Number.isFinite(at),
  )
  const data = query.data as T
  return dates.length === 0
    ? { status: 'success', data }
    : { status: 'success', data, dataUpdatedAt: Math.min(...dates) }
}

/** No gate before the year is read: an unanswered list of enrollments is not "no enrollment". */
export const frameGate = (
  context: ScreenQueryResult<true>,
  frame: Pick<AcademicFrame, 'scope' | 'gate'>,
): FrameGate | null =>
  context.status === 'pending' && frame.scope === null ? null : (frame.gate ?? null)

/** What a screen already holds for the year it shows, and when MESRS answered it. */
export interface HeldRead<T> {
  readonly data: T
  readonly dataUpdatedAt: number
}

/**
 * A payload already held survives a failed refetch, the year's reads included: the screen dates
 * it instead of dropping it.
 */
export function keepHeld<T>(
  frame: ScreenQueryResult<true>,
  query: ScreenQueryResult<T>,
  held: HeldRead<T> | null,
): { readonly frame: ScreenQueryResult<true>; readonly query: ScreenQueryResult<T> } {
  const failed = [frame, query].find((part) => part.status === 'error')
  if (failed === undefined || held === null) return { frame, query }
  return {
    frame: { status: 'success', data: true },
    query: { status: 'error', error: failed.error, ...held },
  }
}

/** A screen whose own state is the frame's alone (Situation administrative reads per segment). */
export const noScreenRead: ScreenQueryResult<true> = { status: 'success', data: true }

export interface ScreenViewInput<T> {
  /** The enrollment and current-year reads every screen shares. */
  readonly frame: ScreenQueryResult<true>
  readonly query: ScreenQueryResult<T>
  readonly session: SessionState
  readonly online: boolean
  readonly now: number
  readonly staleTime: number
  readonly gate?: FrameGate | null
  /** A composite payload says what empty means for it; the default is `null` or `[]`. */
  readonly isEmpty?: (data: T) => boolean
}

export interface ScreenView<T> {
  readonly kind: ScreenKind
  /** What the frame renders; `null` whenever there is nothing to show. */
  readonly data: T | null
  /** The dated Cached banner. A Saved copy is dated by the shell's own banner instead. */
  readonly banner: string | null
  /** The gate's wording, when a named condition put the screen in the Gated state. */
  readonly gate: string | null
}

const isMissing = <T,>(data: T): boolean =>
  data === null || data === undefined || (Array.isArray(data) && data.length === 0)

/** The one gate the data itself declares, and the no-enrollment gate the frame declares. */
export function gateText(locale: Locale, gate: FrameGate): string {
  const copy = messages[locale].gates
  if (gate.reason === 'transport-not-activated') return copy.transportNotActivated
  return gate.year === null || gate.year === undefined
    ? copy.noEnrollmentNoYear
    : interpolate(copy.noEnrollment, { year: gate.year })
}

/**
 * The state a mobile screen renders, from the shared resolver with the mobile platform: a Saved
 * copy survives a session end here, and only here. An error over data stays Cached, and an empty
 * is never worded as an error.
 */
export function screenView<T>(input: ScreenViewInput<T>, locale: Locale): ScreenView<T> {
  const query = withFrame(input.frame, input.query)
  // A frame that failed is an Error, so its gate must not stand in front of the cause.
  const gate = input.frame.status === 'error' ? null : (input.gate ?? null)
  const resolved = resolveState({
    query,
    session: input.session,
    online: input.online,
    now: input.now,
    staleTime: input.staleTime,
    gate,
  })

  const empty = input.isEmpty ?? isMissing
  const shown = 'data' in resolved ? (resolved.data as T | null) : null
  const present = shown !== null && !empty(shown)

  const banner =
    resolved.kind === 'cached'
      ? interpolate(
          resolved.reason === 'offline' ? messages[locale].banner.offline : messages[locale].banner.stale,
          { date: formatDate(locale, resolved.fetchedAt) },
        )
      : null
  const wording =
    notSavedText(resolved, locale) ??
    (resolved.kind === 'gated' && gate !== null ? gateText(locale, gate) : null)

  const kind: ScreenKind = showsAnswer(resolved) && !present ? 'empty' : resolved.kind

  return { kind, data: present ? shown : null, banner, gate: wording }
}
