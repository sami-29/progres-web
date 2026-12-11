import { describe, expect, it } from 'vitest'
import { canWriteInState, resolveScreenState, type ScreenStateInput } from '@progres/hooks'

const NOW = Date.parse('2026-10-29T12:00:00Z')
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

const input = <T>(overrides: Partial<ScreenStateInput<T>> = {}): ScreenStateInput<T> => ({
  query: { status: 'pending' },
  session: 'live',
  online: true,
  now: NOW,
  staleTime: DAY,
  platform: 'mobile',
  ...overrides,
})

describe('screen state resolver', () => {
  it('is Loading while the first request is pending', () => {
    expect(resolveScreenState(input())).toEqual({ kind: 'loading' })
  })

  it('is Empty for a successful null or empty array, with nothing to retry', () => {
    expect(resolveScreenState(input({ query: { status: 'success', data: null } }))).toEqual({
      kind: 'empty',
    })
    expect(resolveScreenState(input({ query: { status: 'success', data: [] } }))).toEqual({
      kind: 'empty',
    })
  })

  it('is Error only when there is no data to keep', () => {
    const error = new Error('MESRS answered 503')
    expect(resolveScreenState(input({ query: { status: 'error', error } }))).toEqual({
      kind: 'error',
      error,
    })
  })

  it('is Ready for fresh data under a live session', () => {
    const state = resolveScreenState(
      input({
        query: { status: 'success', data: { name: 'Amina' }, dataUpdatedAt: NOW - HOUR },
      }),
    )

    expect(state).toEqual({
      kind: 'ready',
      data: { name: 'Amina' },
      fetchedAt: NOW - HOUR,
    })
    expect(canWriteInState(state)).toBe(true)
  })

  it('is Cached when offline, and carries the fetch date', () => {
    const state = resolveScreenState(
      input({
        online: false,
        query: { status: 'success', data: { name: 'Amina' }, dataUpdatedAt: NOW - HOUR },
      }),
    )

    expect(state).toEqual({
      kind: 'cached',
      reason: 'offline',
      data: { name: 'Amina' },
      fetchedAt: NOW - HOUR,
    })
    expect(canWriteInState(state)).toBe(false)
  })

  it('is Cached once the data is older than its tier', () => {
    const state = resolveScreenState(
      input({
        staleTime: 15 * 60 * 1000,
        query: { status: 'success', data: 'grades', dataUpdatedAt: NOW - 16 * 60 * 1000 },
      }),
    )

    expect(state).toMatchObject({ kind: 'cached', reason: 'stale', data: 'grades' })
    expect(canWriteInState(state)).toBe(false)
  })

  it('keeps Settled data Ready however old it is', () => {
    const state = resolveScreenState(
      input({
        staleTime: Number.POSITIVE_INFINITY,
        query: { status: 'success', data: 'grades', dataUpdatedAt: NOW - 400 * DAY },
      }),
    )

    expect(state.kind).toBe('ready')
  })

  it('keeps cached data when a refetch fails, and never renders Error', () => {
    const state = resolveScreenState(
      input({
        query: {
          status: 'error',
          error: new Error('MESRS answered 503'),
          data: { name: 'Amina' },
          dataUpdatedAt: NOW - 2 * HOUR,
        },
      }),
    )

    expect(state.kind).toBe('cached')
    expect(state).not.toHaveProperty('error')
  })

  it('never lets Loading replace data already on screen', () => {
    const state = resolveScreenState(
      input({
        query: { status: 'pending', data: { name: 'Amina' }, dataUpdatedAt: NOW - HOUR },
      }),
    )

    expect(state.kind).toBe('ready')
  })

  it('is Gated on a named condition, keeping any data for the screen to show', () => {
    const state = resolveScreenState(
      input({
        gate: { reason: 'transport-disabled' },
        query: { status: 'success', data: { card: 'none' }, dataUpdatedAt: NOW - HOUR },
      }),
    )

    expect(state).toEqual({
      kind: 'gated',
      reason: 'transport-disabled',
      data: { card: 'none' },
      fetchedAt: NOW - HOUR,
    })
    expect(canWriteInState(state)).toBe(false)
  })

  it('shows a Saved copy when the mobile session has ended, ahead of any gate', () => {
    const state = resolveScreenState(
      input({
        session: 'saved',
        online: false,
        gate: { reason: 'historical-year' },
        query: {
          status: 'error',
          error: new Error('no request is fired'),
          data: { name: 'Amina' },
          dataUpdatedAt: NOW - 3 * DAY,
        },
      }),
    )

    expect(state).toEqual({
      kind: 'saved-copy',
      data: { name: 'Amina' },
      fetchedAt: NOW - 3 * DAY,
    })
    expect(canWriteInState(state)).toBe(false)
  })

  it('never shows a Saved copy on web, even if the session is marked ended', () => {
    const state = resolveScreenState(
      input({
        platform: 'web',
        session: 'saved',
        query: {
          status: 'success',
          data: { name: 'Amina' },
          dataUpdatedAt: NOW - HOUR,
        },
      }),
    )

    expect(state).toEqual({
      kind: 'gated',
      reason: 'signed-out',
      data: null,
      fetchedAt: null,
    })
    expect(canWriteInState(state)).toBe(false)
  })
})
