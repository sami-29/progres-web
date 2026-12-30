import { createQueryClient, createStudentKeys, createYearSelectionStore } from '@progres/hooks'
import { interpolate, messages } from '@progres/i18n'
import { describe, expect, it, vi } from 'vitest'
import {
  CURRENT,
  NOW,
  PHOTO,
  UUID,
  academicYear,
  announcement,
  current,
  identity,
  memoryStore,
  previous,
  student,
} from '../test/fixtures'
import {
  createAccueil,
  initialAccueil,
  loadAccueil,
  type AccueilClient,
  type AccueilDeps,
} from './accueil'
import { examEntry, periodReport, session } from './fixtures'

const keys = createStudentKeys(UUID)

/** The client surface Accueil needs, counting each call so "one read per refresh" is visible. */
const accueilClient = (overrides: Partial<AccueilClient> = {}) => {
  const calls: string[] = []
  const count = (name: string) => {
    calls.push(name)
  }
  const client: AccueilClient = {
    session: () => identity(UUID),
    getStudent: async () => {
      count('getStudent')
      return student
    },
    getStudentPhoto: async () => {
      count('getStudentPhoto')
      return PHOTO
    },
    getEnrollments: async () => {
      count('getEnrollments')
      return [previous, current]
    },
    getCurrentYear: async () => {
      count('getCurrentYear')
      return academicYear()
    },
    listAnnouncements: async () => {
      count('listAnnouncements')
      return [announcement]
    },
    getTimetable: async () => [],
    getExamSchedule: async () => [],
    listPeriodReports: async () => [],
    ...overrides,
  }
  return { client, calls }
}

const deps = (overrides: Partial<AccueilDeps> = {}): AccueilDeps => {
  const fake = accueilClient()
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
  queryClient.setQueryData(keys.profile(), student)
  queryClient.setQueryData(keys.photo(), PHOTO)
  queryClient.setQueryData(keys.announcements(), [announcement])
  return queryClient
}

describe('Accueil loading', () => {
  it('draws the layout while it loads, in the student’s language', () => {
    const model = initialAccueil('fr')

    expect(model.state).toBe('loading')
    expect(model.name).toBeNull()
    expect(model.groups.map((group) => group.key)).toEqual([
      'studies',
      'administration',
      'services',
    ])
    expect(model.shortcuts.map((shortcut) => shortcut.route)).toEqual([
      'timetable',
      'notes',
      'cards',
    ])
    expect(model.greeting).toBe(messages.fr.accueil.greeting)
    expect(initialAccueil('ar').dir).toBe('rtl')
  })
})

describe('Accueil ready', () => {
  it('shows the card identity, the year selector, the shortcuts and the three groups', async () => {
    const fake = accueilClient()
    const model = await loadAccueil(deps({ client: fake.client }))

    expect(model.state).toBe('ready')
    expect(model.name).toBe('BEN ALI AMINA')
    expect(model.photo).toBe(PHOTO)
    expect(model.greeting).toBe(messages.fr.accueil.greeting)
    expect(model.enrollment?.id).toBe(current.id)
    // The current year comes first, then the past year newest first.
    expect(model.yearOptions.map((option) => option.diaId)).toEqual([current.id, previous.id])
    expect(model.selected?.diaId).toBe(current.id)
    expect(model.shortcuts.map((shortcut) => shortcut.label)).toEqual([
      messages.fr.timetable.title,
      messages.fr.notes.title,
      messages.fr.destinations.cards,
    ])
    expect(model.groups.map((group) => group.title)).toEqual([
      messages.fr.accueil.groups.studies,
      messages.fr.accueil.groups.administration,
      messages.fr.accueil.groups.services,
    ])
    expect(model.groups[0]?.items.map((item) => item.route)).toEqual([
      'timetable',
      'examSchedule',
      'notes',
      'releve',
    ])
    expect(model.groups[1]?.items.map((item) => item.route)).toEqual([
      'situation',
      'quitus',
      'enrollments',
    ])
    expect(model.groups[2]?.items.map((item) => item.route)).toEqual([
      'transport',
      'hebergement',
    ])
    expect(model.announcements.kind).toBe('ready')
    expect(model.announcements.items[0]?.title).toBe('Rentrée universitaire')
    expect(model.gate).toBeNull()
  })

  it('reads each piece of data once on a cold screen', async () => {
    const fake = accueilClient()

    await loadAccueil(deps({ client: fake.client }))

    expect(fake.calls.sort()).toEqual([
      'getCurrentYear',
      'getEnrollments',
      'getStudent',
      'getStudentPhoto',
      'listAnnouncements',
    ])
  })

  it('keeps the grid working when the announcement banner fails', async () => {
    const fake = accueilClient({
      listAnnouncements: async () => {
        throw new Error('banner is down')
      },
    })

    const model = await loadAccueil(deps({ client: fake.client }))

    // The failure is non-blocking: everything else is still Ready.
    expect(model.state).toBe('ready')
    expect(model.groups).toHaveLength(3)
    expect(model.name).toBe('BEN ALI AMINA')
    expect(model.announcements.kind).toBe('error')
    expect(model.announcements.message).toBe(messages.fr.accueil.announcements.error)
    expect(model.announcements.retry).toBe(messages.fr.accueil.announcements.retry)
  })

  it('has nothing to say when there are no announcements, and does not call it an error', async () => {
    const fake = accueilClient({ listAnnouncements: async () => [] })

    const model = await loadAccueil(deps({ client: fake.client }))

    expect(model.state).toBe('ready')
    expect(model.announcements.kind).toBe('empty')
    expect(model.announcements.message).toBeNull()
    expect(model.announcements.retry).toBeNull()
  })

  it('shows the no-enrollment gate with its one action', async () => {
    const fake = accueilClient({ getEnrollments: async () => [] })

    const model = await loadAccueil(deps({ client: fake.client }))

    expect(model.state).toBe('gated')
    expect(model.gate?.reason).toBe('no-enrollment')
    expect(model.gate?.message).toBe(
      interpolate(messages.fr.gates.noEnrollment, { year: CURRENT }),
    )
    expect(model.gate?.action).toBe(messages.fr.gates.noEnrollmentAction)
    expect(model.gate?.route).toBe('enrollments')
  })

  it('keeps the cached data with its date when offline', async () => {
    const fake = accueilClient()

    const model = await loadAccueil(deps({ client: fake.client, online: false }))

    expect(model.state).toBe('cached')
    expect(model.name).toBe('BEN ALI AMINA')
    expect(model.banner).toContain('2026')
    expect(model.banner?.startsWith(messages.fr.banner.offline.split('{{date}}')[0] ?? '')).toBe(
      true,
    )
  })

  it('stays Cached, never Error, when a refetch fails over data it already has', async () => {
    const queryClient = createQueryClient()
    const first = accueilClient()
    await loadAccueil(deps({ client: first.client, queryClient }))

    await queryClient.invalidateQueries()
    const broken = accueilClient({
      getEnrollments: async () => {
        throw new Error('network down')
      },
    })
    const model = await loadAccueil(deps({ client: broken.client, queryClient }))

    expect(model.state).toBe('cached')
    expect(model.name).toBe('BEN ALI AMINA')
  })

  it('keeps the held semester average when its refetch fails, like the classes and exams', async () => {
    const queryClient = createQueryClient()
    const first = accueilClient({ listPeriodReports: async () => [periodReport({ average: 14 })] })
    const before = await createAccueil(deps({ client: first.client, queryClient })).load()
    expect(before.schedule?.average?.average).toBe(14)

    await queryClient.invalidateQueries()
    const broken = accueilClient({
      listPeriodReports: async () => {
        throw new Error('network down')
      },
    })
    const model = await createAccueil(deps({ client: broken.client, queryClient })).load()

    expect(model.schedule?.average?.average).toBe(14)
  })

  it('names the plain cause and offers Réessayer when nothing is cached', async () => {
    const broken = accueilClient({
      getEnrollments: async () => {
        throw new Error('network down')
      },
    })

    const model = await loadAccueil(deps({ client: broken.client }))

    expect(model.state).toBe('error')
    expect(model.error).toBe(messages.fr.state.error)
    expect(model.retry).toBe(messages.fr.state.retry)
  })

  it('words every label in Arabic and lays the screen out right to left', async () => {
    const model = await loadAccueil(deps({ locale: 'ar' }))

    expect(model.dir).toBe('rtl')
    expect(model.greeting).toBe(messages.ar.accueil.greeting)
    expect(model.groups[0]?.title).toBe(messages.ar.accueil.groups.studies)
  })

  it('writes the year the student picks, so every screen reads it', async () => {
    const store = createYearSelectionStore({ store: memoryStore() })
    const fake = accueilClient()
    const queryClient = createQueryClient()
    await loadAccueil(deps({ client: fake.client, queryClient, store }))

    await createAccueil(deps({ client: fake.client, queryClient, store })).selectYear(previous.id)

    expect((await store.read(UUID))?.diaId).toBe(previous.id)
    const reloaded = await loadAccueil(deps({ client: fake.client, queryClient, store }))
    expect(reloaded.selected?.diaId).toBe(previous.id)
    expect(reloaded.enrollment?.id).toBe(previous.id)
  })
})

describe('Accueil reload path', () => {
  const selection = (diaId: number, yearCode: string) => ({ uuid: UUID, diaId, yearCode })

  it('keeps the newer load when an older one finishes after it', async () => {
    const reads: ((value: ReturnType<typeof selection>) => void)[] = []
    const store = {
      read: () =>
        new Promise<ReturnType<typeof selection>>((resolve) => {
          reads.push(resolve)
        }),
      write: async () => undefined,
      clear: async () => undefined,
    }
    const controller = createAccueil(deps({ store }))

    const older = controller.load()
    const newer = controller.load()
    await vi.waitFor(() => expect(reads).toHaveLength(2))

    reads[1]!(selection(current.id, CURRENT))
    await newer
    reads[0]!(selection(previous.id, '2025-2026'))
    await older

    expect(controller.model().selected?.diaId).toBe(current.id)
  })

  it('reloads once for a year change a reactive store already announced', async () => {
    let stored: ReturnType<typeof selection> | null = selection(current.id, CURRENT)
    let reads = 0
    let announce: () => void = () => undefined
    const store = {
      read: async () => {
        reads += 1
        return stored
      },
      write: async (next: ReturnType<typeof selection>) => {
        stored = next
        announce()
      },
      clear: async () => undefined,
    }
    const controller = createAccueil(deps({ store }))
    // The screen reloads on every announced change, whoever wrote it.
    announce = () => void controller.load()
    await controller.load()
    const before = reads

    await controller.selectYear(previous.id)

    expect(reads - before).toBe(1)
    expect(controller.model().selected?.diaId).toBe(previous.id)
  })
})

describe('Accueil in the Saved copy', () => {
  it('renders the cached screen with zero client calls', async () => {
    const calls: string[] = []
    const forbidden: AccueilClient = {
      session: () => null,
      getStudent: async () => {
        calls.push('getStudent')
        throw new Error('a Saved copy makes no request')
      },
      getTimetable: async () => {
        calls.push('getTimetable')
        return []
      },
      getExamSchedule: async () => {
        calls.push('getExamSchedule')
        return []
      },
      listPeriodReports: async () => {
        calls.push('listPeriodReports')
        return []
      },
      getStudentPhoto: async () => {
        calls.push('getStudentPhoto')
        throw new Error('a Saved copy makes no request')
      },
      getEnrollments: async () => {
        calls.push('getEnrollments')
        throw new Error('a Saved copy makes no request')
      },
      getCurrentYear: async () => {
        calls.push('getCurrentYear')
        throw new Error('a Saved copy makes no request')
      },
      listAnnouncements: async () => {
        calls.push('listAnnouncements')
        throw new Error('a Saved copy makes no request')
      },
    }

    const queryClient = savedCache()
    const scope = { diaId: current.id, yearCode: current.yearCode }
    queryClient.setQueryData(keys.timetable(current.id), [
      session(1, 0, '08:30', '10:00', 'Algorithmique', 'B12'),
    ])
    queryClient.setQueryData(keys.examSchedule(scope), [examEntry('2026-12-14', '09:30', 'Réseaux')])
    queryClient.setQueryData(keys.bilan(scope), [periodReport({ average: 14 })])
    const model = await createAccueil(deps({ client: forbidden, queryClient, session: 'saved' })).load()

    expect(calls).toEqual([])
    expect(model.state).toBe('saved-copy')
    expect(model.name).toBe('BEN ALI AMINA')
    expect(model.photo).toBe(PHOTO)
    expect(model.enrollment?.id).toBe(current.id)
    expect(model.announcements.kind).toBe('ready')
    expect(model.groups).toHaveLength(3)
    expect(model.schedule?.classes[0]?.room).toBe('B12')
    expect(model.schedule?.exams[0]?.module.fr).toBe('Réseaux')
    expect(model.schedule?.average?.average).toBe(14)
  })
})
