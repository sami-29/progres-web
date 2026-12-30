import type { UncapturedPayload, UncapturedRows } from '@progres/client'
import { LOCALES, messages } from '@progres/i18n'
import { describe, expect, it, vi } from 'vitest'
import { createStudentKeys } from '@progres/hooks'
import {
  SITUATION_SEGMENTS,
  SITUATION_STATES,
  createSituationController,
  situationSpec,
  situationText,
  segmentView,
  situationView,
  type SituationClient,
} from './situation'
import { UUID, current } from './fixtures'

const rows: UncapturedRows = [{ unclear: 'row' }]
const payload: UncapturedPayload = { unclear: 'field' }

/** The MESRS reads of inventory 12, counted so a lazy segment can be proven lazy. */
const fakeClient = (overrides: Partial<SituationClient> = {}) => {
  const calls = { absences: 0, exclusions: 0, leave: 0, debts: 0 }
  const client: SituationClient = {
    listAbsences: async (): Promise<UncapturedRows | null> => {
      calls.absences += 1
      return null
    },
    listExclusions: async (): Promise<UncapturedRows | null> => {
      calls.exclusions += 1
      return rows
    },
    getAcademicLeave: async (): Promise<UncapturedRows | null> => {
      calls.leave += 1
      return null
    },
    listDebts: async (): Promise<UncapturedPayload | null> => {
      calls.debts += 1
      return payload
    },
    ...overrides,
  }
  return { client, calls }
}

const controller = (
  overrides: Partial<SituationClient> = {},
  saved: { readonly cache: (segment: (typeof SITUATION_SEGMENTS)[number]) => unknown } | null = null,
) => {
  const { client, calls } = fakeClient(overrides)
  const reads: string[] = []
  const instance = createSituationController({
    session: saved === null ? 'live' : 'saved',
    read: async (segment) => {
      reads.push(segment)
      const read =
        segment === 'attendance'
          ? client.listAbsences
          : segment === 'exclusions'
            ? client.listExclusions
            : segment === 'leave'
              ? client.getAcademicLeave
              : client.listDebts
      const answer = await read(UUID)
      return answer === null ? 'empty' : 'unavailable'
    },
    cache: saved === null ? () => undefined : saved.cache,
  })
  return { instance, client, calls, reads }
}

describe('mobile Situation administrative', () => {
  it('declares the same states as the web screen', () => {
    expect(SITUATION_STATES).toEqual([
      'loading',
      'empty',
      'error',
      'cached',
      'ready',
      'saved-copy',
      'gated',
    ])
  })

  it('names the four segments in the inventory order', () => {
    expect(SITUATION_SEGMENTS).toEqual(['attendance', 'exclusions', 'leave', 'debts'])
    expect(situationText('fr').segments).toEqual({
      attendance: 'Assiduité',
      exclusions: 'Exclusions',
      leave: 'Congé académique',
      debts: 'Dettes',
    })
  })

  it('reads all four segments once on entry, and never again on opening one', async () => {
    const { instance, calls } = controller()

    instance.start()
    instance.start()
    await instance.settled()
    instance.toggle('exclusions')
    instance.toggle('exclusions')
    instance.toggle('debts')
    await instance.settled()

    expect(calls).toEqual({ absences: 1, exclusions: 1, leave: 1, debts: 1 })
    expect(instance.open()).toBe('debts')
  })

  it('says once that nothing is on record when all four are empty, and lists no section', async () => {
    const { instance } = controller({
      listExclusions: async () => null,
      listDebts: async () => null,
    })

    instance.start()
    await instance.settled()
    const view = situationView('fr', SITUATION_SEGMENTS.map((segment) => instance.state(segment)))

    expect(view.standing).toBe(messages.fr.situation.empty)
    expect(view.sections).toEqual([])
  })

  it('lists only the sections with entries, each opening on its detail', async () => {
    const { instance } = controller()

    instance.start()
    await instance.settled()
    const view = situationView('fr', SITUATION_SEGMENTS.map((segment) => instance.state(segment)))

    expect(view.standing).toBe(messages.fr.situation.onRecord)
    expect(view.sections).toEqual(['exclusions', 'debts'])
    expect(segmentView('fr', 'exclusions', instance.state('exclusions')).message).toBe(
      messages.fr.situation.unknown,
    )
  })

  it('names no standing while a segment is still being read', () => {
    const view = situationView('fr', [
      { status: 'ready', result: 'empty' },
      { status: 'loading' },
      { status: 'ready', result: 'empty' },
      { status: 'ready', result: 'empty' },
    ])

    expect(view.standing).toBeNull()
    expect(view.sections).toEqual([])
  })

  it('names a plain cause and reads again when the student asks', async () => {
    const read = vi.fn(async () => {
      throw new Error('503 upstream body')
    })
    const { instance } = controller({ getAcademicLeave: read })

    instance.start()
    await instance.settled()
    expect(instance.state('leave')).toEqual({ status: 'error' })
    // A failed read is listed, so its retry can be reached.
    expect(situationView('fr', SITUATION_SEGMENTS.map((segment) => instance.state(segment))).sections).toContain(
      'leave',
    )
    expect(segmentView('fr', 'leave', instance.state('leave'))).toEqual({
      label: 'Congé académique',
      message: messages.fr.state.error,
      retry: true,
    })

    instance.retry('leave')
    await instance.settled()
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('reads only the cache in a Saved copy and never calls MESRS', async () => {
    const read = vi.fn(async () => 'empty' as const)
    const { instance } = controller(
      {},
      { cache: (segment) => (segment === 'exclusions' ? rows : undefined) },
    )

    instance.start()
    await instance.settled()

    expect(read).not.toHaveBeenCalled()
    expect(instance.state('exclusions')).toEqual({ status: 'ready', result: 'unavailable' })
    expect(instance.state('attendance')).toEqual({ status: 'ready', result: 'empty' })
  })

  it('notifies a subscriber so the screen re-renders on every change', async () => {
    const { instance } = controller()
    const listener = vi.fn()
    const stop = instance.subscribe(listener)

    instance.start()
    await instance.settled()
    expect(listener.mock.calls.length).toBeGreaterThan(0)

    stop()
    const before = listener.mock.calls.length
    instance.toggle('debts')
    await instance.settled()
    expect(listener).toHaveBeenCalledTimes(before)
  })

  it('keys each segment under its own resource, so one segment never answers another', () => {
    const { client } = fakeClient()
    const keys = createStudentKeys(UUID)
    const scope = { uuid: UUID, diaId: current.id, yearCode: current.yearCode }

    const declared = SITUATION_SEGMENTS.map((segment) =>
      situationSpec(client, keys, scope, segment),
    )

    expect(declared.map((spec) => spec.key)).toEqual([
      keys.absences(current.id),
      keys.exclusions(current.id),
      keys.conges(current.id),
      keys.debts(current.id),
    ])
    expect(new Set(declared.map((spec) => spec.key.join('/'))).size).toBe(4)
    expect(declared.every((spec) => spec.tier === 'slow')).toBe(true)
  })

  it('reads an absent answer as the Empty of that segment and rows as an unavailable detail', async () => {
    const { client } = fakeClient()
    const keys = createStudentKeys(UUID)
    const scope = { uuid: UUID, diaId: current.id, yearCode: current.yearCode }

    const attendance = situationSpec(client, keys, scope, 'attendance')
    const exclusions = situationSpec(client, keys, scope, 'exclusions')

    expect(await attendance.fetch({ session: {} as never, signal: new AbortController().signal })).toBe(
      'empty',
    )
    expect(
      await exclusions.fetch({ session: {} as never, signal: new AbortController().signal }),
    ).toBe('unavailable')
  })

  it('titles the screen and words the Empty state from the catalogue in three languages', () => {
    expect(situationText('fr').title).toBe('Situation administrative')
    expect(situationText('en').title).toBe('Administrative situation')
    expect(situationText('ar').title).toBe('الوضعية الإدارية')

    for (const locale of LOCALES) {
      expect(situationText(locale).title).toBe(messages[locale].situation.title)
      expect(situationText(locale).empty).toBe(messages[locale].situation.empty)
      expect(situationText(locale).unknown).toBe(messages[locale].situation.unknown)
    }
  })
})
