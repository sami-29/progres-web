import { createQueryClient, createStudentKeys, createYearSelectionStore } from '@progres/hooks'
import { interpolate, messages } from '@progres/i18n'
import { describe, expect, it } from 'vitest'
import {
  CURRENT,
  NOW,
  UUID,
  academicYear,
  current,
  group,
  memoryStore,
  previous,
} from '../test/fixtures'
import {
  loadEnrollments,
  selectEnrollmentYear,
  type EnrollmentsClient,
  type EnrollmentsDeps,
} from './enrollments'

const keys = createStudentKeys(UUID)

/** Mes inscriptions reads the three calls below, recording each one. */
const enrollmentsClient = (overrides: Partial<EnrollmentsClient> = {}) => {
  const calls: string[] = []
  const client: EnrollmentsClient = {
    getEnrollments: async () => {
      calls.push('getEnrollments')
      return [previous, current]
    },
    getGroups: async (diaId: number) => {
      calls.push(`getGroups:${diaId}`)
      return [group(diaId, `Groupe ${diaId}`, `Section ${diaId}`)]
    },
    getCurrentYear: async () => {
      calls.push('getCurrentYear')
      return academicYear()
    },
    ...overrides,
  }
  return { client, calls }
}

const deps = (overrides: Partial<EnrollmentsDeps> = {}): EnrollmentsDeps => {
  const fake = enrollmentsClient()
  return {
    client: fake.client,
    uuid: UUID,
    queryClient: createQueryClient(),
    store: createYearSelectionStore({ store: memoryStore() }),
    session: 'live',
    locale: 'fr',
    online: true,
    now: () => NOW,
    ...overrides,
  }
}

const savedCache = () => {
  const queryClient = createQueryClient()
  queryClient.setQueryData(keys.enrollments(), [previous, current])
  queryClient.setQueryData(keys.currentYear(), academicYear())
  queryClient.setQueryData(keys.groups(current.id), [group(1, 'Groupe 1', 'Section A')])
  queryClient.setQueryData(keys.groups(previous.id), [group(2, 'Groupe 2', 'Section B')])
  return queryClient
}

describe('Mes inscriptions', () => {
  it('lists the current and previous enrollments with their group and section', async () => {
    const fake = enrollmentsClient()

    const model = await loadEnrollments(deps({ client: fake.client }))

    expect(model.state).toBe('ready')
    expect(model.title).toBe(messages.fr.enrollments.title)
    // The current year first, then the past year newest first.
    expect(model.rows.map((row) => row.id)).toEqual([current.id, previous.id])
    const [newest, oldest] = model.rows
    expect(newest?.yearCode).toBe(CURRENT)
    expect(newest?.field).toBe('Informatique')
    // MESRS already wrote the words, so the line never says "Groupe Groupe 12".
    expect(newest?.groups[0]).toBe('Groupe 12 Section 12')
    expect(oldest?.yearCode).toBe('2025-2026')
    expect(oldest?.groups[0]).toBe('Groupe 11 Section 11')
    expect(model.selected?.diaId).toBe(current.id)
  })

  it('leaves one row without its group rather than emptying the screen', async () => {
    const fake = enrollmentsClient({
      getGroups: async (diaId: number) => {
        if (diaId === previous.id) throw new Error('groups are down')
        return [group(diaId, 'Groupe 12', 'Section A')]
      },
    })

    const model = await loadEnrollments(deps({ client: fake.client }))

    expect(model.state).toBe('ready')
    expect(model.rows[0]?.groups).toHaveLength(1)
    expect(model.rows[1]?.groups).toEqual([])
    expect(model.groupMissing).toBe(messages.fr.enrollments.groupMissing)
  })

  it('says there are no enrollments at all, without offering a retry', async () => {
    const fake = enrollmentsClient({ getEnrollments: async () => [] })

    const model = await loadEnrollments(deps({ client: fake.client }))

    expect(model.state).toBe('empty')
    expect(model.empty).toBe(messages.fr.enrollments.empty)
  })

  it('names the plain cause and offers Réessayer when nothing is cached', async () => {
    const fake = enrollmentsClient({
      getEnrollments: async () => {
        throw new Error('network down')
      },
    })

    const model = await loadEnrollments(deps({ client: fake.client }))

    expect(model.state).toBe('error')
    expect(model.error).toBe(messages.fr.state.error)
    expect(model.retry).toBe(messages.fr.state.retry)
  })

  it('keeps the cached list with its date when offline', async () => {
    const fake = enrollmentsClient()
    const queryClient = createQueryClient()
    await loadEnrollments(deps({ client: fake.client, queryClient }))

    const offline = await loadEnrollments(
      deps({ client: fake.client, queryClient, online: false }),
    )

    expect(offline.state).toBe('cached')
    expect(offline.rows).toHaveLength(2)
    expect(offline.banner?.startsWith('Hors ligne')).toBe(true)
  })

  it('words the screen in Arabic, right to left', async () => {
    const model = await loadEnrollments(deps({ locale: 'ar' }))

    expect(model.dir).toBe('rtl')
    expect(model.title).toBe(messages.ar.enrollments.title)
  })

  it('says Groupe and Section before a bare name, once', async () => {
    const fake = enrollmentsClient({
      getGroups: async (diaId: number) => [group(diaId, '1', 'A'), { ...group(diaId + 100, 'groupe 3', ''), section: null }],
    })

    const model = await loadEnrollments(deps({ client: fake.client }))

    expect(model.rows[0]?.groups).toEqual(['Groupe 1 Section A', 'groupe 3'])
  })

  it('words the Arabic labels before a bare name', async () => {
    const fake = enrollmentsClient({ getGroups: async (diaId: number) => [group(diaId, '2', 'B')] })

    const model = await loadEnrollments(deps({ client: fake.client, locale: 'ar' }))

    expect(model.rows[0]?.groups).toEqual(['الفوج 2 القسم B'])
  })
})

describe('Mes inscriptions switches the selected year globally', () => {
  it('writes the one persisted selection that every screen reads', async () => {
    const store = createYearSelectionStore({ store: memoryStore() })
    const fake = enrollmentsClient()
    const queryClient = createQueryClient()
    const first = await loadEnrollments(deps({ client: fake.client, queryClient, store }))
    const chosen = first.rows[1]
    expect(chosen?.id).toBe(previous.id)

    await selectEnrollmentYear(store, chosen!.selection)

    expect(await store.read(UUID)).toEqual(chosen?.selection)
    const reloaded = await loadEnrollments(deps({ client: fake.client, queryClient, store }))
    expect(reloaded.selected?.diaId).toBe(previous.id)
    expect(reloaded.rows.find((row) => row.id === previous.id)?.selected).toBe(true)
    expect(reloaded.rows.find((row) => row.id === current.id)?.selected).toBe(false)
  })

  it('starts from the year the student chose earlier', async () => {
    const store = createYearSelectionStore({ store: memoryStore() })
    await store.write({ uuid: UUID, diaId: previous.id, yearCode: previous.yearCode })

    const model = await loadEnrollments(deps({ client: enrollmentsClient().client, store }))

    expect(model.selected?.diaId).toBe(previous.id)
  })
})

describe('Mes inscriptions in the Saved copy', () => {
  it('renders the cached enrollments with zero client calls', async () => {
    const calls: string[] = []
    const forbidden: EnrollmentsClient = {
      getEnrollments: async () => {
        calls.push('getEnrollments')
        throw new Error('a Saved copy makes no request')
      },
      getGroups: async () => {
        calls.push('getGroups')
        throw new Error('a Saved copy makes no request')
      },
      getCurrentYear: async () => {
        calls.push('getCurrentYear')
        throw new Error('a Saved copy makes no request')
      },
    }

    const model = await loadEnrollments(
      deps({ client: forbidden, queryClient: savedCache(), session: 'saved' }),
    )

    expect(calls).toEqual([])
    expect(model.state).toBe('saved-copy')
    expect(model.rows.map((row) => row.id)).toEqual([current.id, previous.id])
    expect(model.rows[0]?.groups[0]).toBe('Groupe 1 Section A')
  })

  it('says so when the session ended before the enrollments were ever saved', async () => {
    const model = await loadEnrollments(deps({ session: 'saved' }))

    expect(model.state).toBe('empty')
    expect(model.empty).toBe(messages.fr.savedCopy.notSaved)
  })

  it('offers only the cached years, and no write, when the session has ended', async () => {
    const model = await loadEnrollments(
      deps({ client: enrollmentsClient().client, queryClient: savedCache(), session: 'saved' }),
    )

    expect(model.yearOptions.map((option) => option.diaId)).toEqual([current.id, previous.id])
    expect(model.canSelect).toBe(false)
  })
})

// The gate copy is shared with Cartes, and the year is interpolated, never hard-coded.
void interpolate
