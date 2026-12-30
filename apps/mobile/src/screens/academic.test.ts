import { RequestTimeoutError, UpstreamError } from '@progres/client'
import { formatDate, interpolate, messages } from '@progres/i18n'
import type { ScreenQueryResult } from '@progres/hooks'
import { describe, expect, it } from 'vitest'
import {
  SCREEN_STATES,
  academicFrameOf,
  combineQueries,
  gateText,
  isUnreachable,
  onlineFrom,
  screenView,
  stateMessage,
  staleTimeOf,
  type ScreenQueryPart,
} from './academic'
import { CURRENT, PREVIOUS, UUID, current, previous } from './fixtures'

const at = (year: number, month: number, day: number): number => Date.UTC(year, month - 1, day, 12)
const NOW = at(2026, 10, 28)
const YESTERDAY = at(2026, 10, 27)

const part = (overrides: Partial<ScreenQueryPart> = {}): ScreenQueryPart => ({
  status: 'success',
  data: ['row'],
  dataUpdatedAt: NOW,
  ...overrides,
})

const result = <T>(overrides: Partial<ScreenQueryResult<T>> = {}): ScreenQueryResult<T> => ({
  status: 'success',
  data: ['row'] as unknown as T,
  dataUpdatedAt: NOW,
  ...overrides,
})

describe('mobile screen states', () => {
  it('declares the same seven states, in the contract order, as the web screens', () => {
    expect(SCREEN_STATES).toEqual([
      'loading',
      'empty',
      'error',
      'cached',
      'ready',
      'saved-copy',
      'gated',
    ])
  })

  it('reads the current year when the student chose nothing', () => {
    const frame = academicFrameOf({
      uuid: UUID,
      enrollments: [previous, current],
      currentYearCode: CURRENT,
      stored: null,
      locale: 'fr',
    })

    expect(frame.scope).toEqual({ uuid: UUID, diaId: 12, yearCode: CURRENT })
    expect(frame.entries.map((entry) => entry.diaId)).toEqual([12, 11])
    expect(frame.gate).toBeNull()
  })

  it('shows the filière MESRS publishes in the language of the screen', () => {
    const frame = (locale: 'fr' | 'ar' | 'en') =>
      academicFrameOf({
        uuid: UUID,
        enrollments: [current],
        currentYearCode: CURRENT,
        stored: null,
        locale,
      })

    expect(frame('fr').entries[0]?.label).toBe('Informatique')
    expect(frame('ar').entries[0]?.label).toBe('الإعلام الآلي')
    expect(frame('en').entries[0]?.label).toBe('Informatique')
  })

  it('reads a chosen past year as the scope of every academic read', () => {
    const frame = academicFrameOf({
      uuid: UUID,
      enrollments: [previous, current],
      currentYearCode: CURRENT,
      stored: { uuid: UUID, diaId: 11, yearCode: PREVIOUS },
      locale: 'fr',
    })

    expect(frame.scope).toEqual({ uuid: UUID, diaId: 11, yearCode: PREVIOUS })
    expect(frame.entries.map((entry) => entry.diaId)).toEqual([12, 11])
  })

  it('gates a student with no enrollment and names the year MESRS is in', () => {
    const gated = academicFrameOf({
      uuid: UUID,
      enrollments: [],
      currentYearCode: CURRENT,
      stored: null,
      locale: 'fr',
    })

    expect(gated.scope).toBeNull()
    expect(gated.entries).toEqual([])
    expect(gated.gate?.reason).toBe('no-enrollment')
    expect(gateText('fr', gated.gate!)).toBe('Aucune inscription pour 2026-2027.')
    expect(gateText('ar', gated.gate!)).toBe('لا يوجد تسجيل للسنة 2026-2027.')
    expect(gateText('en', gated.gate!)).toBe('No enrolment for 2026-2027.')
  })

  it('words the no-enrollment gate without a year when the current year is unknown', () => {
    const frame = academicFrameOf({
      uuid: UUID,
      enrollments: [],
      currentYearCode: null,
      stored: null,
      locale: 'fr',
    })

    expect(gateText('fr', frame.gate!)).toBe(messages.fr.gates.noEnrollmentNoYear)
    expect(gateText('en', frame.gate!)).toBe(messages.en.gates.noEnrollmentNoYear)
  })

  it('never refetches a past year and keeps the live cadence for the current one', () => {
    expect(staleTimeOf('live', { uuid: UUID, diaId: 12, yearCode: CURRENT }, CURRENT)).toBe(
      15 * 60 * 1000,
    )
    expect(staleTimeOf('live', { uuid: UUID, diaId: 11, yearCode: PREVIOUS }, CURRENT)).toBe(
      Number.POSITIVE_INFINITY,
    )
    expect(staleTimeOf('slow', null, CURRENT)).toBe(24 * 60 * 60 * 1000)
  })
})

describe('mobile screen reads', () => {
  const merge = (values: readonly unknown[]): { first: unknown; second: unknown } => ({
    first: values[0],
    second: values[1],
  })

  it('keeps the screen loading while any read is still in flight', () => {
    const combined = combineQueries(
      [part({ status: 'pending', data: undefined }), part()],
      merge,
    )

    expect(combined.status).toBe('pending')
    expect(combined.data).toBeUndefined()
  })

  it('fails the screen when any read failed, and never merges a partial answer', () => {
    const failure = new UpstreamError(503)
    const combined = combineQueries([part(), part({ status: 'error', data: undefined, error: failure })], merge)

    expect(combined.status).toBe('error')
    expect(combined.error).toBe(failure)
    expect(combined.data).toBeUndefined()
  })

  it('dates the screen by the oldest of its reads, so a banner never overstates freshness', () => {
    const combined = combineQueries(
      [part({ data: 'a', dataUpdatedAt: NOW }), part({ data: 'b', dataUpdatedAt: YESTERDAY })],
      merge,
    )

    expect(combined.status).toBe('success')
    expect(combined.data).toEqual({ first: 'a', second: 'b' })
    expect(combined.dataUpdatedAt).toBe(YESTERDAY)
  })

  it('calls an unreachable MESRS offline and a 5xx still online', () => {
    expect(isUnreachable(new UpstreamError(null))).toBe(true)
    expect(isUnreachable(new RequestTimeoutError())).toBe(true)
    expect(isUnreachable(new UpstreamError(503))).toBe(false)
    expect(isUnreachable(new Error('boom'))).toBe(false)

    expect(onlineFrom([part({ status: 'error', error: new UpstreamError(null) })])).toBe(false)
    expect(onlineFrom([part({ status: 'error', error: new UpstreamError(500) })])).toBe(true)
    expect(onlineFrom([part()])).toBe(true)
  })
})

describe('the state a mobile screen renders', () => {
  const okFrame: ScreenQueryResult<true> = { status: 'success', data: true, dataUpdatedAt: NOW }

  const view = <T>(overrides: Partial<Parameters<typeof screenView<T>>[0]> = {}) =>
    screenView<T>(
      {
        frame: okFrame,
        query: result<T>(),
        session: 'live',
        online: true,
        now: NOW,
        staleTime: 15 * 60 * 1000,
        ...overrides,
      },
      'fr',
    )

  it('renders fresh live data as Ready, with no banner', () => {
    const shown = view<string[]>()

    expect(shown.kind).toBe('ready')
    expect(shown.data).toEqual(['row'])
    expect(shown.banner).toBeNull()
    expect(shown.gate).toBeNull()
  })

  it('dates data older than its tier and stays interactive', () => {
    const shown = view<string[]>({ query: result<string[]>({ dataUpdatedAt: YESTERDAY }) })

    expect(shown.kind).toBe('cached')
    expect(shown.data).toEqual(['row'])
    expect(shown.banner).toBe(interpolate(messages.fr.banner.stale, { date: '27/10/2026' }))
  })

  it('dates data as offline when the reads could not reach MESRS', () => {
    const shown = view<string[]>({ online: false })

    expect(shown.kind).toBe('cached')
    expect(shown.banner).toBe(interpolate(messages.fr.banner.offline, { date: '28/10/2026' }))
  })

  it('keeps a failed refetch over data on screen as Cached, never as Error', () => {
    const shown = view<string[]>({
      query: result<string[]>({ status: 'error', error: new UpstreamError(500) }),
    })

    expect(shown.kind).toBe('cached')
    expect(shown.data).toEqual(['row'])
  })

  it('names a plain cause when there is no data at all', () => {
    const shown = view<string[]>({
      query: result<string[]>({ status: 'error', data: undefined, error: new UpstreamError(500) }),
    })

    expect(shown.kind).toBe('error')
    expect(shown.data).toBeNull()
    expect(shown.banner).toBeNull()
  })

  it('reads null and [] as the same Empty, with nothing to retry', () => {
    expect(view<string[]>({ query: result<string[]>({ data: null }) }).kind).toBe('empty')
    expect(view<string[]>({ query: result<string[]>({ data: [] }) }).kind).toBe('empty')
  })

  it('keeps a composite payload empty by the screen rule it declares', () => {
    interface Composite {
      readonly periods: readonly string[]
      readonly annual: unknown
    }
    const isCompositeEmpty = (data: Composite): boolean =>
      data.periods.length === 0 && data.annual === null

    const nothing = view<Composite>({
      query: result<Composite>({ data: { periods: [], annual: null } }),
      isEmpty: isCompositeEmpty,
    })
    expect(nothing.kind).toBe('empty')

    const annualOnly = view<Composite>({
      query: result<Composite>({ data: { periods: [], annual: { average: 1 } } }),
      isEmpty: isCompositeEmpty,
    })
    expect(annualOnly.kind).toBe('ready')
  })

  it('renders the Saved copy read-only, with the data the phone already holds', () => {
    const shown = view<string[]>({ session: 'saved', online: false })

    expect(shown.kind).toBe('saved-copy')
    expect(shown.data).toEqual(['row'])
    // The dated banner and the sign-in action belong to the shell, above the tabs.
    expect(shown.banner).toBeNull()
  })

  it('says a page the Saved copy never held is not saved, instead of showing nothing', () => {
    const shown = view<string[]>({
      session: 'saved',
      query: result<string[]>({ status: 'pending', data: undefined }),
    })

    expect(shown.kind).toBe('gated')
    expect(shown.gate).toBe(messages.fr.savedCopy.notSaved)
    expect(shown.data).toBeNull()
  })

  it('keeps an Empty that was saved as an Empty, not as a page that was never saved', () => {
    const shown = view<string[]>({ session: 'saved', query: result<string[]>({ data: [] }) })

    expect(shown.kind).toBe('empty')
    expect(shown.gate).toBeNull()
  })

  it('gates on the named condition and words the reason, keeping the actionless copy', () => {
    const shown = view<string[]>({ gate: { reason: 'transport-not-activated' } })

    expect(shown.kind).toBe('gated')
    expect(shown.gate).toBe('Le transport n’est pas activé pour cette inscription.')
    expect(gateText('ar', { reason: 'transport-not-activated' })).toBe(
      messages.ar.gates.transportNotActivated,
    )
  })

  it('is an Error, not the no-enrollment gate, when the enrollment read itself failed', () => {
    const failed: ScreenQueryResult<true> = { status: 'error', error: new UpstreamError(500) }
    const shown = view<string[]>({
      frame: failed,
      gate: { reason: 'no-enrollment', year: CURRENT },
    })

    expect(shown.kind).toBe('error')
    expect(shown.gate).toBeNull()
  })

  it('stays loading while the enrollment read is still in flight', () => {
    const shown = view<string[]>({
      frame: { status: 'pending' },
      query: result<string[]>({ status: 'pending', data: undefined }),
    })

    expect(shown.kind).toBe('loading')
  })

  it('dates the screen by the older of its own read and the enrollment read', () => {
    const shown = view<string[]>({
      frame: { status: 'success', data: true, dataUpdatedAt: YESTERDAY },
    })

    expect(shown.kind).toBe('cached')
    expect(shown.banner).toContain('27/10/2026')
  })

  it('hands the frame the gate wording for a gate and the Empty wording for an empty, and nothing else', () => {
    expect(stateMessage('gated', 'Le transport n\'est pas activé.', 'rien')).toBe(
      'Le transport n\'est pas activé.',
    )
    expect(stateMessage('empty', 'gate', 'Aucun bilan.')).toBe('Aucun bilan.')
    expect(stateMessage('ready', 'gate', 'Aucun bilan.')).toBeNull()
    expect(stateMessage('cached', null, 'Aucun bilan.')).toBeNull()
  })

  it('formats the banner date in the language of the screen', () => {
    expect(formatDate('fr', NOW)).toBe('28/10/2026')
    expect(formatDate('en', NOW)).toBe('10/28/2026')
    expect(formatDate('ar', NOW).length).toBeGreaterThan(0)
  })
})
