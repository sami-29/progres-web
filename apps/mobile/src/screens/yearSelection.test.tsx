/** @vitest-environment happy-dom */
import {
  asAcademicYearId,
  asEnrollmentId,
  asEnrollmentUuid,
  asLevelId,
  asModuleId,
  asOfferId,
  type Enrollment,
  type ExamGrade,
  type ExamScheduleEntry,
  type Period,
  type PeriodReport,
  type ProgresClient,
  type SessionIdentity,
  type TimetableSession,
} from '@progres/client'
import {
  createQueryClient,
  createStudentKeys,
  createYearSelectionStore,
  type KeyValueStore,
} from '@progres/hooks'
import { messages } from '@progres/i18n'
import { QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createReactNativeMock,
  createSafeAreaMock,
  mountReact,
  press,
  type MountedTree,
} from '../test/rnTestHarness'
import {
  CURRENT,
  PHOTO,
  UUID,
  academicYear,
  announcement,
  enrollmentUuid,
  group,
  identity,
  student,
} from '../test/fixtures'

vi.mock('react-native', () => createReactNativeMock())
vi.mock('react-native-safe-area-context', () => createSafeAreaMock())
vi.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
  getItemAsync: vi.fn(async () => 'device-token'),
  setItemAsync: vi.fn(async () => undefined),
  deleteItemAsync: vi.fn(async () => undefined),
}))

import { AppServicesContext, NavigationContext, type AppServices } from '../appContext'
import { createLazyKeyValueStore } from '../cache/createLazyKeyValueStore'
import { createMobileShell } from '../cache/mobileShell'
import { createMobileYearSelection } from '../cache/yearSelection'
import { createMobileCacheStore } from '../cache/mobileStore'
import { createLanguageSwitch, createLocalePreference } from '../i18n/locale'
import { CardsScreen } from './CardsScreen'
import { EnrollmentsScreen } from './EnrollmentsScreen'
import { HomeScreen } from './HomeScreen'
import { NotesScreen } from './NotesScreen'
import { ReleveScreen } from './ReleveScreen'
import { TimetableScreen } from './TimetableScreen'

const PREVIOUS = '2025-2026'
const OLDER = '2024-2025'

const makeEnrollment = (
  id: number,
  yearCode: string,
  levelFr: string,
  fieldFr: string,
  offerId: number,
  levelId: number,
): Enrollment => ({
  id: asEnrollmentId(id),
  uuid: asEnrollmentUuid(enrollmentUuid(id)),
  yearCode,
  level: { fr: levelFr, ar: levelFr },
  offer: { id: asOfferId(offerId), levelId: asLevelId(levelId) },
  program: {
    domain: { fr: 'Mathématiques et informatique', ar: 'الرياضيات والإعلام الآلي' },
    field: { fr: fieldFr, ar: fieldFr },
    speciality: null,
  },
  institution: { fr: 'Université d’Alger', ar: 'جامعة الجزائر' },
})

const currentEnrollment = makeEnrollment(12, CURRENT, 'Master 2', 'Informatique', 200, 20)
const previousEnrollment = makeEnrollment(11, PREVIOUS, 'Master 1', 'Systèmes', 199, 19)
const olderEnrollment = makeEnrollment(10, OLDER, 'Licence 3', 'Algorithmique', 198, 18)

const timetableFor = (diaId: number): TimetableSession[] => [
  {
    id: diaId,
    day: 0,
    startsAt: '08:30',
    endsAt: '10:00',
    room: `Salle ${diaId}`,
    module: { fr: `Cours ${diaId}`, ar: `درس ${diaId}` },
    period: { fr: 'Semestre 1', ar: 'السداسي 1' },
  },
]

const upcomingExam: ExamScheduleEntry = {
  date: '2026-12-14',
  startsAt: '09:30',
  durationMinutes: 90,
  room: 'B12',
  module: { fr: 'Réseaux', ar: 'الشبكات' },
  period: { fr: 'Semestre 1', ar: 'السداسي 1' },
}

const periodFor = (levelId: number): Period[] => [
  { id: levelId, rank: 1, label: { fr: 'Semestre 1', ar: 'السداسي 1' } },
]

const examGradesFor = (diaId: number): ExamGrade[] => [
  {
    moduleId: asModuleId(diaId * 10),
    module: { fr: `Module ${diaId}`, ar: `مادة ${diaId}` },
    period: { fr: 'Semestre 1', ar: 'السداسي 1' },
    score: diaId === 11 ? 14.5 : 16,
    coefficient: 2,
    appeal: { allowed: false, requested: false, granted: false, opens: null, closes: null },
  },
]

const periodReportFor = (diaId: number): PeriodReport[] => [
  {
    period: { fr: `Bilan ${diaId}`, ar: `كشف ${diaId}` },
    level: { fr: `Niveau ${diaId}`, ar: `المستوى ${diaId}` },
    average: diaId === 11 ? 13.25 : 15.5,
    creditsEarned: 30,
    units: [],
  },
]

/** Lazy SQLite store whose native module is absent, matching Expo Go on Android. */
function expoGoStore(): KeyValueStore {
  const lazy = createLazyKeyValueStore(
    () => {
      throw new Error('Cannot find native module ExpoSQLite')
    },
    () => undefined,
  )
  const secure = new Map<string, string>()
  return createMobileCacheStore(lazy, {
    getItemAsync: async (key) => secure.get(key) ?? null,
    setItemAsync: async (key, value) => {
      secure.set(key, value)
    },
  })
}

interface FakeClientOptions {
  readonly session?: SessionIdentity | null
  readonly enrollments?: readonly Enrollment[]
  readonly currentYearCode?: string
}

function createFakeClient(options: FakeClientOptions = {}) {
  const activeSession = options.session === undefined ? identity(UUID) : options.session
  const enrollments = [...(options.enrollments ?? [previousEnrollment, currentEnrollment])]
  const yearCode = options.currentYearCode ?? CURRENT
  const calls = {
    timetable: [] as number[],
    examGrades: [] as number[],
    ccGrades: [] as number[],
    periodReports: [] as number[],
    annualReport: [] as number[],
  }

  const client = {
    restore: async () => activeSession,
    session: () => activeSession,
    onSessionEnded: () => () => undefined,
    endSession: async () => undefined,
    getStudent: async () => student,
    getStudentPhoto: async () => PHOTO,
    getEnrollments: async () => enrollments,
    getCurrentYear: async () => ({ id: asAcademicYearId(4), code: yearCode }),
    listAnnouncements: async () => [announcement],
    getGroups: async (diaId: number) => [group(diaId, `G${diaId}`, `S${diaId}`)],
    getTimetable: async (diaId: number) => {
      calls.timetable.push(diaId)
      return timetableFor(diaId)
    },
    getExamSchedule: async () => [upcomingExam],
    getPeriods: async (levelId: number) => periodFor(levelId),
    getExamGrades: async (diaId: number) => {
      calls.examGrades.push(diaId)
      return examGradesFor(diaId)
    },
    getCcGrades: async (diaId: number) => {
      calls.ccGrades.push(diaId)
      return []
    },
    listPeriodReports: async (_uuid: string, diaId: number) => {
      calls.periodReports.push(diaId)
      return periodReportFor(diaId)
    },
    getAnnualReport: async (_uuid: string, diaId: number) => {
      calls.annualReport.push(diaId)
      return { average: 14, creditsEarned: 60, decision: { fr: `Admis ${diaId}`, ar: null } }
    },
  } as unknown as ProgresClient

  return { client, calls }
}

function createServices(options: {
  readonly client: ProgresClient
  readonly store?: KeyValueStore
  readonly queryClient?: ReturnType<typeof createQueryClient>
  readonly status?: AppServices['status']
}): AppServices {
  const store = options.store ?? expoGoStore()
  const queryClient = options.queryClient ?? createQueryClient()
  const shell = createMobileShell({
    client: options.client,
    store,
    queryClient,
    onStatus: () => undefined,
  })
  const language = createLanguageSwitch({
    preference: createLocalePreference(store),
    initial: 'fr',
  })
  return {
    client: options.client,
    queryClient,
    shell,
    store,
    yearSelection: createMobileYearSelection(store),
    language,
    status: options.status ?? 'signedIn',
  }
}

function findButton(container: Element, text: string): HTMLButtonElement {
  const found = [...container.querySelectorAll('button')].find((button) =>
    button.textContent?.includes(text),
  )
  if (found === undefined) {
    throw new Error(`Button containing "${text}" not found in: ${container.textContent}`)
  }
  return found
}

/** Opens the year picker inside `container` and chooses the year that reads `year`. */
async function chooseYear(container: Element, year: string): Promise<void> {
  const trigger = container.querySelector<HTMLButtonElement>('[data-testid="year-picker"]')
  if (trigger === null) throw new Error(`No year picker in: ${container.textContent}`)
  await press(trigger)
  const option = [...container.querySelectorAll<HTMLButtonElement>('[data-testid^="year-picker:"]')].find(
    (entry) => entry.textContent?.includes(year),
  )
  if (option === undefined) throw new Error(`No year ${year} in: ${container.textContent}`)
  await press(option)
}

/** The year the closed picker inside `container` shows. */
const shownYear = (container: Element): string =>
  container.querySelector('[data-testid="year-picker"]')?.textContent ?? ''

const mounted: MountedTree[] = []

afterEach(async () => {
  while (mounted.length > 0) {
    await mounted.pop()?.unmount()
  }
})

describe('mobile year selector wiring (#54)', () => {
  it('shows the current class, next exam and latest closed semester on Home', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 11, 13, 8))
    const { client } = createFakeClient()
    const services = createServices({ client })
    const open = vi.fn()
    try {
      const tree = await mountReact(
        <AppServicesContext.Provider value={services}>
          <QueryClientProvider client={services.queryClient}>
            <NavigationContext.Provider value={{ open }}>
              <HomeScreen />
            </NavigationContext.Provider>
          </QueryClientProvider>
        </AppServicesContext.Provider>,
      )
      mounted.push(tree)

      expect(tree.container.textContent).toContain(messages.fr.timetable.now)
      expect(tree.container.textContent).toContain('Réseaux')
      expect(tree.container.textContent).toContain('B12')
      expect(tree.container.textContent).toContain('15,5')
      expect(tree.container.textContent).toContain(messages.fr.grades.pass)
      const notesButtons = [...tree.container.querySelectorAll('button')].filter(
        (button) => button.textContent === messages.fr.destinations.notes,
      )
      expect(notesButtons.length).toBeGreaterThan(1)
      await press(notesButtons[1]!)
      expect(open).toHaveBeenCalledWith('notes')
    } finally {
      clock.mockRestore()
    }
  })

  it('lets a student with only historical enrollments switch years from the Home header', async () => {
    const { client } = createFakeClient({
      enrollments: [olderEnrollment, previousEnrollment],
      currentYearCode: CURRENT,
    })
    const services = createServices({ client })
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

    // Real accounts with no current-year enrollment still need to switch among their past years.
    // A past year is read like any other: no read-only wording.
    expect(tree.container.textContent).not.toContain('Lecture seule')
    await chooseYear(tree.container, OLDER)

    expect(shownYear(tree.container)).toContain(OLDER)
    expect(tree.container.textContent).toContain('Licence 3 · Algorithmique')
    const persisted = await createYearSelectionStore({ store: services.store }).read(UUID)
    expect(persisted?.diaId).toBe(olderEnrollment.id)
  })

  it('keeps every year selectable in the Home header after picking a past year', async () => {
    const { client } = createFakeClient({
      enrollments: [olderEnrollment, previousEnrollment, currentEnrollment],
      currentYearCode: CURRENT,
    })
    const services = createServices({ client })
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

    await chooseYear(tree.container, PREVIOUS)

    // Selecting a past year must not destroy the other year options in the header.
    expect(shownYear(tree.container)).toContain(PREVIOUS)
    expect(tree.container.textContent).toContain('Master 1 · Systèmes')
    expect(tree.container.textContent).not.toContain('Lecture seule')

    await chooseYear(tree.container, OLDER)
    expect(shownYear(tree.container)).toContain(OLDER)
    expect(tree.container.textContent).toContain('Licence 3 · Algorithmique')

    await chooseYear(tree.container, CURRENT)
    expect(shownYear(tree.container)).toContain(CURRENT)
    expect(tree.container.textContent).toContain('Master 2 · Informatique')
  })

  it('propagates a header year switch to Timetable and Notes under the lazy Expo Go store', async () => {
    const { client, calls } = createFakeClient({
      enrollments: [previousEnrollment, currentEnrollment],
      currentYearCode: CURRENT,
    })
    const services = createServices({ client })
    const wrap = (screen: React.ReactElement) => (
      <AppServicesContext.Provider value={services}>
        <QueryClientProvider client={services.queryClient}>
          <NavigationContext.Provider value={{ open: () => undefined }}>
            {screen}
          </NavigationContext.Provider>
        </QueryClientProvider>
      </AppServicesContext.Provider>
    )

    const tree = await mountReact(wrap(<HomeScreen />))
    mounted.push(tree)

    // The initial Home now reads its timetable. Count from the year change onward.
    calls.timetable.length = 0
    await chooseYear(tree.container, PREVIOUS)

    // Opening Timetable after switching years on Home must read the chosen enrollment immediately.
    await tree.rerender(wrap(<TimetableScreen client={client} locale="fr" />))
    expect(calls.timetable).toEqual([previousEnrollment.id])
    expect(tree.container.textContent).toContain('Cours 11')
    expect(tree.container.textContent).toContain(PREVIOUS)

    // Opening Notes must also read the chosen enrollment immediately, never the default year first.
    await tree.rerender(wrap(<NotesScreen client={client} locale="fr" onOpenModule={() => undefined} />))
    expect(calls.examGrades).toEqual([previousEnrollment.id])
    expect(calls.ccGrades).toEqual([previousEnrollment.id])
    expect(tree.container.textContent).toContain('Module 11')
  })

  it('propagates a header year switch to ReleveScreen via useAcademicFrame', async () => {
    const { client, calls } = createFakeClient({
      enrollments: [previousEnrollment, currentEnrollment],
      currentYearCode: CURRENT,
    })
    const services = createServices({ client })
    const wrap = (screen: React.ReactElement) => (
      <AppServicesContext.Provider value={services}>
        <QueryClientProvider client={services.queryClient}>
          <NavigationContext.Provider value={{ open: () => undefined }}>
            {screen}
          </NavigationContext.Provider>
        </QueryClientProvider>
      </AppServicesContext.Provider>
    )

    const tree = await mountReact(wrap(<HomeScreen />))
    mounted.push(tree)

    calls.periodReports.length = 0
    await chooseYear(tree.container, PREVIOUS)

    await tree.rerender(wrap(<ReleveScreen client={client} locale="fr" />))
    expect(calls.periodReports).toEqual([previousEnrollment.id])
    expect(calls.annualReport).toEqual([previousEnrollment.id])
    expect(tree.container.textContent).toContain('Bilan 11')
    expect(tree.container.textContent).toContain(PREVIOUS)
    // The past year sits in the picker under the title, with no read-only box or way back.
    expect(shownYear(tree.container)).toContain(PREVIOUS)
    expect(tree.container.textContent).not.toMatch(/lecture seule|Revenir à l’année en cours/i)
  })

  it('keeps mounted Home and Cards tabs in sync when another screen changes the year', async () => {
    const { client } = createFakeClient({
      enrollments: [previousEnrollment, currentEnrollment],
      currentYearCode: CURRENT,
    })
    const services = createServices({ client })
    // Bottom-tab screens stay mounted while another tab or pushed stack screen is active.
    const tree = await mountReact(
      <AppServicesContext.Provider value={services}>
        <QueryClientProvider client={services.queryClient}>
          <NavigationContext.Provider value={{ open: () => undefined }}>
            <div data-testid="tab-home">
              <HomeScreen />
            </div>
            <div data-testid="tab-cards">
              <CardsScreen />
            </div>
            <div data-testid="stack-enrollments">
              <EnrollmentsScreen />
            </div>
          </NavigationContext.Provider>
        </QueryClientProvider>
      </AppServicesContext.Provider>,
    )
    mounted.push(tree)

    const home = tree.container.querySelector('[data-testid="tab-home"]')!
    const cards = tree.container.querySelector('[data-testid="tab-cards"]')!
    const enrollments = tree.container.querySelector('[data-testid="stack-enrollments"]')!

    // Switching in Home must update the already-mounted Cards tab.
    await chooseYear(home, PREVIOUS)
    expect(cards.textContent).toContain(PREVIOUS)
    expect(cards.textContent).toContain('Systèmes')

    // Switching back to current in Enrollments must update both mounted Home and Cards tabs.
    await chooseYear(enrollments, CURRENT)
    expect(shownYear(home)).toContain(CURRENT)
    expect(home.textContent).toContain('Master 2 · Informatique')
    expect(cards.textContent).toContain(CURRENT)
    expect(cards.textContent).toContain('Informatique')

    // Switching back to previous via Home and returning to current via Releve's year picker
    // must also update both mounted Home and Cards tabs.
    await chooseYear(home, PREVIOUS)
    await tree.rerender(
      <AppServicesContext.Provider value={services}>
        <QueryClientProvider client={services.queryClient}>
          <NavigationContext.Provider value={{ open: () => undefined }}>
            <div data-testid="tab-home">
              <HomeScreen />
            </div>
            <div data-testid="tab-cards">
              <CardsScreen />
            </div>
            <div data-testid="stack-releve">
              <ReleveScreen client={client} locale="fr" />
            </div>
          </NavigationContext.Provider>
        </QueryClientProvider>
      </AppServicesContext.Provider>,
    )
    const releve = tree.container.querySelector('[data-testid="stack-releve"]')!
    await chooseYear(releve, CURRENT)
    expect(shownYear(home)).toContain(CURRENT)
    expect(home.textContent).toContain('Master 2 · Informatique')
    expect(cards.textContent).toContain(CURRENT)
  })

  it('reads the persisted year selection in TimetableScreen during a Saved copy', async () => {
    const keys = createStudentKeys(UUID)
    const queryClient = createQueryClient()
    queryClient.setQueryData(keys.enrollments(), [previousEnrollment, currentEnrollment])
    queryClient.setQueryData(keys.currentYear(), academicYear(CURRENT))
    queryClient.setQueryData(keys.timetable(previousEnrollment.id), timetableFor(previousEnrollment.id))
    queryClient.setQueryData(keys.timetable(currentEnrollment.id), timetableFor(currentEnrollment.id))

    const store = expoGoStore()
    await createYearSelectionStore({ store }).write({
      uuid: UUID,
      diaId: previousEnrollment.id,
      yearCode: PREVIOUS,
    })

    const { client, calls } = createFakeClient({ session: null })
    const services = createServices({ client, store, queryClient, status: 'saved' })
    const tree = await mountReact(
      <AppServicesContext.Provider value={services}>
        <QueryClientProvider client={queryClient}>
          <NavigationContext.Provider value={{ open: () => undefined }}>
            <TimetableScreen client={client} locale="fr" />
          </NavigationContext.Provider>
        </QueryClientProvider>
      </AppServicesContext.Provider>,
    )
    mounted.push(tree)

    expect(calls.timetable).toEqual([])
    expect(tree.container.textContent).toContain('Cours 11')
    expect(tree.container.textContent).toContain(PREVIOUS)
  })

  it('still switches years in-session when the backing store write rejects', async () => {
    const failingStore: KeyValueStore = {
      getItem: async () => null,
      setItem: async () => {
        throw new Error('storage unavailable')
      },
      removeItem: async () => undefined,
    }
    const { client, calls } = createFakeClient({
      enrollments: [previousEnrollment, currentEnrollment],
      currentYearCode: CURRENT,
    })
    const services = createServices({ client, store: failingStore })
    const wrap = (screen: React.ReactElement) => (
      <AppServicesContext.Provider value={services}>
        <QueryClientProvider client={services.queryClient}>
          <NavigationContext.Provider value={{ open: () => undefined }}>
            {screen}
          </NavigationContext.Provider>
        </QueryClientProvider>
      </AppServicesContext.Provider>
    )

    const tree = await mountReact(wrap(<HomeScreen />))
    mounted.push(tree)

    calls.timetable.length = 0
    await chooseYear(tree.container, PREVIOUS)
    expect(tree.container.textContent).toContain('Master 1 · Systèmes')

    await tree.rerender(wrap(<TimetableScreen client={client} locale="fr" />))
    expect(calls.timetable).toEqual([previousEnrollment.id])
  })
})
