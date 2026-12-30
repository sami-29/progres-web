import type { UncapturedPayload, UncapturedRows } from '@progres/client'
import { messages, type Locale } from '@progres/i18n'
import type { FreshnessTier, ProgresQuerySpec, QueryKey, StudentKeys } from '@progres/hooks'
import { SCREEN_STATES, type AcademicScope, type ScreenKind } from './academic'

/** The screen's states: the contract's set plus the enrollment gate. */
export const SITUATION_STATES: readonly ScreenKind[] = SCREEN_STATES

/** Absences, exclusions, leave and debts are Slow: they move by administrative action. */
export const SITUATION_TIER: FreshnessTier = 'slow'

/** The four segments of inventory 12, in its order. */
export const SITUATION_SEGMENTS = ['attendance', 'exclusions', 'leave', 'debts'] as const

export type SituationSegment = (typeof SITUATION_SEGMENTS)[number]

/** One read per segment. Their non-empty shapes were never captured. */
export interface SituationClient {
  listAbsences(uuid: AcademicScope['uuid']): Promise<UncapturedRows | null>
  listExclusions(uuid: AcademicScope['uuid']): Promise<UncapturedRows | null>
  getAcademicLeave(uuid: AcademicScope['uuid']): Promise<UncapturedRows | null>
  listDebts(uuid: AcademicScope['uuid']): Promise<UncapturedPayload | null>
}

/**
 * `unavailable`: MESRS answered rows whose fields were never captured, so the screen reports that
 * the detail is missing instead of drawing a row nobody has seen. `empty` is the captured answer.
 */
export type SegmentResult = 'empty' | 'unavailable'

export type SegmentState =
  | { readonly status: 'idle' }
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly result: SegmentResult }
  | { readonly status: 'error' }

export interface SituationText {
  readonly title: string
  readonly empty: string
  readonly unknown: string
  readonly onRecord: string
  readonly segments: Readonly<Record<SituationSegment, string>>
}

export const situationText = (locale: Locale): SituationText => {
  const copy = messages[locale].situation
  return {
    title: copy.title,
    empty: copy.empty,
    unknown: copy.unknown,
    onRecord: copy.onRecord,
    segments: {
      attendance: copy.attendance,
      exclusions: copy.exclusions,
      leave: copy.leave,
      debts: copy.debts,
    },
  }
}

export interface SituationView {
  /** "Something on record" once one section holds entries, "nothing on record" once all four
   * answered empty, and `null` while that is not known yet. */
  readonly standing: string | null
  /** Only the sections worth opening: those holding entries, and those whose read failed so the
   * student can reach its retry. An empty section is never listed on its own. */
  readonly sections: readonly SituationSegment[]
}

/** What the four reads prove, given their states in {@link SITUATION_SEGMENTS} order. */
export function situationView(locale: Locale, states: readonly SegmentState[]): SituationView {
  const copy = situationText(locale)
  const results = states.map((state) => (state.status === 'ready' ? state.result : null))
  const standing = results.includes('unavailable')
    ? copy.onRecord
    : results.every((result) => result === 'empty')
      ? copy.empty
      : null
  const sections = SITUATION_SEGMENTS.filter((_, index) => {
    const state = states[index]
    return (
      state?.status === 'error' || (state?.status === 'ready' && state.result === 'unavailable')
    )
  })
  return { standing, sections }
}

export interface SegmentView {
  readonly label: string
  readonly message: string | null
  /** Only a failed read offers one: an empty segment never asks the student to retry. */
  readonly retry: boolean
}

/** One segment's wording in the state it is in. `idle` shows the label and no panel at all. */
export function segmentView(
  locale: Locale,
  segment: SituationSegment,
  state: SegmentState,
): SegmentView {
  const copy = situationText(locale)
  const label = copy.segments[segment]

  if (state.status === 'idle') return { label, message: null, retry: false }
  if (state.status === 'loading') {
    return { label, message: messages[locale].state.loading, retry: false }
  }
  if (state.status === 'error') {
    return { label, message: messages[locale].state.error, retry: true }
  }
  return {
    label,
    message: state.result === 'empty' ? null : copy.unknown,
    retry: false,
  }
}

/** One segment's read as the shared query layer runs it: one key, one Slow-tier fetch. */
export function situationSpec(
  client: SituationClient,
  keys: StudentKeys,
  scope: AcademicScope,
  segment: SituationSegment,
): ProgresQuerySpec<SegmentResult> {
  const read = (): Promise<unknown> => {
    switch (segment) {
      case 'attendance':
        return client.listAbsences(scope.uuid)
      case 'exclusions':
        return client.listExclusions(scope.uuid)
      case 'leave':
        return client.getAcademicLeave(scope.uuid)
      case 'debts':
        return client.listDebts(scope.uuid)
    }
  }
  const key = (): QueryKey => {
    switch (segment) {
      case 'attendance':
        return keys.absences(scope.diaId)
      case 'exclusions':
        return keys.exclusions(scope.diaId)
      case 'leave':
        return keys.conges(scope.diaId)
      case 'debts':
        return keys.debts(scope.diaId)
    }
  }

  return {
    key: key(),
    tier: SITUATION_TIER,
    fetch: async () => ((await read()) === null ? 'empty' : 'unavailable'),
  }
}

export interface SituationControllerOptions {
  /** `live` reads MESRS; `saved` reads only the cache the phone already holds. */
  readonly session: 'live' | 'saved'
  /** The one read of a segment, from the screen's own client. Never called in a Saved copy. */
  readonly read: (segment: SituationSegment) => Promise<SegmentResult>
  /** The cached answer of a segment, in a Saved copy. */
  readonly cache: (segment: SituationSegment) => unknown
}

export interface SituationController {
  /** The segment whose panel is open, or `null`. */
  open(): SituationSegment | null
  state(segment: SituationSegment): SegmentState
  /** Reads every segment not read yet, once: the screen calls it on entry. */
  start(): void
  /** Opens or closes a section's detail; it never reads. */
  toggle(segment: SituationSegment): void
  /** A failed segment is read again only when the student asks. */
  retry(segment: SituationSegment): void
  /** Resolves once every read in flight has settled; the screen subscribes to re-render. */
  settled(): Promise<void>
  subscribe(listener: () => void): () => void
}

const hasRows = (value: unknown): boolean =>
  value !== null && value !== undefined && (!Array.isArray(value) || value.length > 0)

/**
 * The segment machine of inventory 12, kept out of React so "read once on entry" is a property a
 * test can watch. Nothing is read on construction, `start` reads each segment once, and a Saved
 * copy reads the cache and never MESRS.
 */
export function createSituationController(
  options: SituationControllerOptions,
): SituationController {
  const states = new Map<SituationSegment, SegmentState>(
    SITUATION_SEGMENTS.map((segment) => [segment, { status: 'idle' }]),
  )
  const listeners = new Set<() => void>()
  const inFlight = new Set<Promise<void>>()
  let open: SituationSegment | null = null

  const notify = (): void => {
    for (const listener of listeners) listener()
  }
  const set = (segment: SituationSegment, state: SegmentState): void => {
    states.set(segment, state)
    notify()
  }

  const load = (segment: SituationSegment): void => {
    set(segment, { status: 'loading' })
    const run = async (): Promise<void> => {
      try {
        if (options.session === 'saved') {
          // The Saved copy is read-only: the cache answers, and nothing is sent to MESRS.
          const answer = options.cache(segment)
          set(segment, { status: 'ready', result: hasRows(answer) ? 'unavailable' : 'empty' })
          return
        }
        set(segment, { status: 'ready', result: await options.read(segment) })
      } catch {
        set(segment, { status: 'error' })
      }
    }
    const pending = run()
    inFlight.add(pending)
    void pending.finally(() => inFlight.delete(pending))
  }

  return {
    open: () => open,
    state: (segment) => states.get(segment) ?? { status: 'idle' },
    start: () => {
      for (const segment of SITUATION_SEGMENTS) {
        if (states.get(segment)?.status === 'idle') load(segment)
      }
    },
    toggle: (segment) => {
      open = open === segment ? null : segment
      notify()
    },
    retry: (segment) => {
      if (states.get(segment)?.status === 'error') load(segment)
    },
    settled: async () => {
      await Promise.all([...inFlight])
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
