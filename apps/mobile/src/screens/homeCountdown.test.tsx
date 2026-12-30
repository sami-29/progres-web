/** @vitest-environment happy-dom */
import {
  asAcademicYearId,
  asEnrollmentId,
  asEnrollmentUuid,
  asLevelId,
  asOfferId,
  type Enrollment,
  type ExamScheduleEntry,
  type ProgresClient,
  type TimetableSession,
} from '@progres/client'
import { createQueryClient, type KeyValueStore } from '@progres/hooks'
import { QueryClientProvider } from '@tanstack/react-query'
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createReactNativeMock, createSafeAreaMock, mountReact } from '../test/rnTestHarness'
import { CURRENT, PHOTO, UUID, announcement, enrollmentUuid, group, identity, student } from '../test/fixtures'

vi.mock('react-native', () => createReactNativeMock())
vi.mock('react-native-safe-area-context', () => createSafeAreaMock())
vi.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
  getItemAsync: vi.fn(async () => 'device-token'),
  setItemAsync: vi.fn(async () => undefined),
  deleteItemAsync: vi.fn(async () => undefined),
}))

// Counts the coast draws: only a render of the whole Home body draws it.
const bodyRenders = vi.hoisted(() => ({ calls: 0 }))
vi.mock('../components/GuideFrame', async (importOriginal) => {
  const original = await importOriginal<typeof import('../components/GuideFrame')>()
  return {
    ...original,
    GuideCoast: (props: Parameters<typeof original.GuideCoast>[0]) => {
      bodyRenders.calls += 1
      return original.GuideCoast(props)
    },
  }
})

import { AppServicesContext, NavigationContext, type AppServices } from '../appContext'
import { createMobileShell } from '../cache/mobileShell'
import { createMobileYearSelection } from '../cache/yearSelection'
import { createLanguageSwitch, createLocalePreference } from '../i18n/locale'
import { HomeScreen } from './HomeScreen'

const enrollment: Enrollment = {
  id: asEnrollmentId(12),
  uuid: asEnrollmentUuid(enrollmentUuid(12)),
  yearCode: CURRENT,
  level: { fr: 'Master 2', ar: 'ماستر 2' },
  offer: { id: asOfferId(200), levelId: asLevelId(20) },
  program: {
    domain: { fr: 'Mathématiques et informatique', ar: 'الرياضيات والإعلام الآلي' },
    field: { fr: 'Informatique', ar: 'إعلام آلي' },
    speciality: null,
  },
  institution: { fr: 'Université d’Alger', ar: 'جامعة الجزائر' },
}

const timetable: TimetableSession[] = [
  {
    id: 1,
    day: 0,
    startsAt: '08:30',
    endsAt: '10:00',
    room: 'Salle 1',
    module: { fr: 'Cours 1', ar: 'درس 1' },
    period: { fr: 'Semestre 1', ar: 'السداسي 1' },
  },
]

// 09:30 in Algiers (UTC+1) on Monday 14 December 2026 is 08:30 UTC.
const FIRST_EXAM_AT = Date.UTC(2026, 11, 14, 8, 30)
const exams: ExamScheduleEntry[] = [
  {
    date: '2026-12-14',
    startsAt: '09:30',
    durationMinutes: 90,
    room: 'B12',
    module: { fr: 'Réseaux', ar: 'الشبكات' },
    period: { fr: 'Semestre 1', ar: 'السداسي 1' },
  },
  {
    date: '2026-12-16',
    startsAt: '09:30',
    durationMinutes: 90,
    room: 'C3',
    module: { fr: 'Compilation', ar: 'المترجمات' },
    period: { fr: 'Semestre 1', ar: 'السداسي 1' },
  },
]

const client = {
  restore: async () => identity(UUID),
  session: () => identity(UUID),
  onSessionEnded: () => () => undefined,
  endSession: async () => undefined,
  getStudent: async () => student,
  getStudentPhoto: async () => PHOTO,
  getEnrollments: async () => [enrollment],
  getCurrentYear: async () => ({ id: asAcademicYearId(4), code: CURRENT }),
  listAnnouncements: async () => [announcement],
  getGroups: async () => [group(12, 'G1', 'S1')],
  getTimetable: async () => timetable,
  getExamSchedule: async () => exams,
  getPeriods: async () => [],
  getExamGrades: async () => [],
  getCcGrades: async () => [],
  listPeriodReports: async () => [],
  getAnnualReport: async () => null,
} as unknown as ProgresClient

function createServices(): AppServices {
  const values = new Map<string, string>()
  const store: KeyValueStore = {
    getItem: async (key) => values.get(key) ?? null,
    setItem: async (key, value) => void values.set(key, value),
    removeItem: async (key) => void values.delete(key),
  }
  const queryClient = createQueryClient()
  return {
    client,
    queryClient,
    shell: createMobileShell({ client, store, queryClient, onStatus: () => undefined }),
    store,
    yearSelection: createMobileYearSelection(store),
    language: createLanguageSwitch({ preference: createLocalePreference(store), initial: 'fr' }),
    status: 'signedIn',
  }
}

const mounted: Awaited<ReturnType<typeof mountReact>>[] = []

afterEach(async () => {
  while (mounted.length > 0) await mounted.pop()?.unmount()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/** Home on Sunday 13 December 2026, 08:00 UTC: the 14 December exam is next, with a class today. */
async function mountHome(startAt = Date.UTC(2026, 11, 13, 8)) {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(startAt)
  const services = createServices()
  const tree = await mountReact(
    <AppServicesContext.Provider value={services}>
      <QueryClientProvider client={services.queryClient}>
        <NavigationContext.Provider value={{ open: () => undefined }}>
          <HomeScreen />
        </NavigationContext.Provider>
      </QueryClientProvider>
    </AppServicesContext.Provider>,
  )
  mounted.push(tree)
  return tree
}

const advance = (ms: number) => act(async () => void vi.advanceTimersByTime(ms))

describe('the exam countdown on phone Home (#136)', () => {
  it('ticks every second without redrawing the rest of Home', async () => {
    const tree = await mountHome()
    expect(tree.container.textContent).toContain('Réseaux')
    const before = bodyRenders.calls

    await advance(5_000)

    expect(bodyRenders.calls).toBe(before)
  })

  it('still moves the countdown on, one minute at a time', async () => {
    const tree = await mountHome()
    const countdown = () => tree.container.textContent ?? ''
    const first = countdown()

    await advance(60_000)

    expect(countdown()).not.toBe(first)
  })

  it('moves on to the next exam once the first one starts', async () => {
    // One second before the first exam starts.
    const tree = await mountHome(FIRST_EXAM_AT - 1_000)
    expect(tree.container.textContent).toContain('Réseaux')

    await advance(2_000)

    expect(tree.container.textContent).not.toContain('Réseaux')
    expect(tree.container.textContent).toContain('Compilation')
  })
})
