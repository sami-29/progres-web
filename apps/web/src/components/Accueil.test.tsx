/** @vitest-environment happy-dom */
import { latestAverage } from '@progres/hooks/grades'
import {
  UpstreamError,
  asAcademicYearId,
  asEnrollmentId,
  asEnrollmentUuid,
  asLevelId,
  asModuleId,
  asOfferId,
  asStudentUuid,
  type AcademicYear,
  type Announcement,
  type Enrollment,
  type ExamScheduleEntry,
  type PeriodReport,
  type TimetableSession,
  type SessionIdentity,
  type Student,
} from '@progres/client'
import {
  createYearSelectionStore,
  type KeyValueStore,
  type YearSelectionStore,
} from '@progres/hooks'
import { LOCALES, formatDate, interpolate, messages } from '@progres/i18n'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SCREEN_SLUGS, href } from '../routes'
import { createWebQueryCache, type WebQueryCache } from '../session/queryCache'
import {
  Accueil,
  ACCUEIL_STATES,
  FIELD_SETTLE_MS,
  type AccueilClient,
  type AccueilProps,
} from './Accueil'
import { ExamSchedule, type ExamScheduleClient } from './ExamSchedule'
import { moduleColour } from './moduleColour'
import { moduleMarks, rowNaming } from './moduleMark.fixtures'
import { Notes } from './Notes'
import { Timetable, type TimetableClient } from './Timetable'

const UUID = asStudentUuid('3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a')
const CURRENT = '2026-2027'
const NOW = new Date(2026, 9, 27, 12, 0, 0).getTime()
const DAY = 24 * 60 * 60 * 1000
const PHOTO = 'data:image/png;base64,aGVsbG8='

const identity: SessionIdentity = {
  uuid: UUID,
  individualId: 7,
  establishmentId: 3,
  userId: 42,
  userName: 'Amina',
  matricule: '2026 16 0481742',
  expiresAt: null,
}

const student: Student = {
  id: 7,
  uuid: UUID,
  name: { fr: 'BEN ALI', ar: 'بن علي' },
  firstName: { fr: 'AMINA', ar: 'أمينة' },
  birth: { date: '12/03/2004', place: { fr: 'Alger', ar: 'الجزائر' } },
  nationalId: null,
  termsAccepted: true,
}

const enrollment = (id: number, yearCode: string, field = 'Informatique'): Enrollment => ({
  id: asEnrollmentId(id),
  uuid: asEnrollmentUuid(`enrollment-${id}`),
  yearCode,
  level: { fr: 'Licence 3', ar: 'ليسانس 3' },
  offer: { id: asOfferId(id), levelId: asLevelId(3) },
  program: {
    domain: { fr: 'Mathématiques et informatique', ar: 'الرياضيات والإعلام الآلي' },
    field: { fr: field, ar: 'الإعلام الآلي' },
    speciality: null,
  },
  institution: { fr: 'USTHB', ar: 'جامعة هواري بومدين' },
})

const current = enrollment(12, CURRENT)

const announcements: Announcement[] = [
  {
    id: 1,
    title: { fr: 'Inscriptions pédagogiques', ar: 'التسجيلات البيداغوجية' },
    description: { fr: 'Ouvertes jusqu’au 15 novembre.', ar: 'مفتوحة حتى 15 نوفمبر.' },
    url: null,
    image: null,
  },
]

type DashboardClient = AccueilClient & TimetableClient & ExamScheduleClient

const fakeClient = (overrides: Partial<DashboardClient> = {}): DashboardClient => ({
  restore: vi.fn(async () => identity),
  session: vi.fn(() => identity),
  onSessionEnded: vi.fn(() => () => undefined),
  getStudent: vi.fn(async () => student),
  getStudentPhoto: vi.fn(async () => PHOTO),
  getEnrollments: vi.fn(async () => [current]),
  getCurrentYear: vi.fn(
    async (): Promise<AcademicYear | null> => ({ id: asAcademicYearId(4), code: CURRENT }),
  ),
  listAnnouncements: vi.fn(async () => announcements),
  getTimetable: vi.fn(async () => []),
  getExamSchedule: vi.fn(async () => []),
  listPeriodReports: vi.fn(async (): Promise<PeriodReport[]> => []),
  ...overrides,
})

const CLASS: TimetableSession = {
  id: 9,
  day: 2,
  startsAt: '08:00',
  endsAt: '09:30',
  room: 'Amphi A',
  module: { fr: 'Algorithmique', ar: null },
  period: null,
}

const EXAM: ExamScheduleEntry = {
  date: '2026-10-27T00:00:00',
  startsAt: '13:00',
  durationMinutes: 90,
  room: 'Salle 12',
  module: { fr: 'Analyse', ar: null },
  period: null,
}

const DASHBOARD_NOW = Date.parse('2026-10-27T10:00:00Z')

const report = (period: string, average: number | null): PeriodReport => ({
  period: { fr: period, ar: period },
  level: { fr: 'L2', ar: 'L2' },
  average,
  creditsEarned: null,
  units: [],
})

const memoryStore = (
  entries = new Map<string, string>(),
): KeyValueStore & { readonly entries: Map<string, string> } => ({
  entries,
  getItem: (key) => entries.get(key) ?? null,
  setItem: (key, value) => {
    entries.set(key, value)
  },
  removeItem: (key) => {
    entries.delete(key)
  },
})

const yearStore = (): YearSelectionStore => createYearSelectionStore({ store: memoryStore() })

const cacheFor = (store = memoryStore()): WebQueryCache => createWebQueryCache({ store })

const renderAccueil = (props: Partial<AccueilProps> = {}) => {
  const client = props.client ?? fakeClient()
  const onLeave = vi.fn()
  const result = render(
    <Accueil
      locale="fr"
      signIn="/fr/connexion"
      client={client}
      cache={props.cache ?? cacheFor()}
      isOnline={() => true}
      now={() => NOW}
      onLeave={onLeave}
      store={yearStore()}
      {...props}
    />,
  )
  return { ...result, client, onLeave }
}

const state = (): string | null => screen.getByRole('main').getAttribute('data-state')
const reached = async (kind: string): Promise<void> => {
  await waitFor(() => expect(state()).toBe(kind))
}

/** The identity panel is named by the student, the way a heading over a name is. */
const STUDENT_NAME = 'BEN ALI AMINA'

const copy = (locale: (typeof LOCALES)[number] = 'fr') => messages[locale].accueil
/** One countdown unit as the student reads it: the figure and its label, e.g. `2h`. */
const unit = (scope: HTMLElement, key: 'days_one' | 'days_other' | 'hours' | 'minutes'): string | null =>
  within(scope).queryByText(copy().schedule[key])?.parentElement?.textContent ?? null

afterEach(cleanup)

describe('Accueil', () => {
  it('declares the state set of the contract', async () => {
    renderAccueil()

    await reached('ready')

    expect(screen.getByRole('main').getAttribute('data-states')).toBe(ACCUEIL_STATES.join(' '))
  })

  it('titles the screen Accueil, with the year, and names the identity panel by the student', async () => {
    const { container, client } = renderAccueil()

    await reached('ready')

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(messages.fr.destinations.home)
    // A single enrollment is a fixed label, never a picker, in the same place as every screen.
    expect(screen.queryByRole('button', { name: messages.fr.yearSelector.label })).toBeNull()
    expect(screen.getByText(CURRENT)).toBeTruthy()

    const panel = screen.getByRole('region', { name: STUDENT_NAME })
    expect(panel.querySelector('.today-name')?.textContent).toBe(STUDENT_NAME)
    // Programme, then where and when, on the frank line under the name; no card art.
    expect(panel.querySelector('.today-where')?.textContent).toBe(
      `Licence 3 · InformatiqueUSTHB · ${CURRENT}`,
    )
    const cards = within(panel).getByRole('link', { name: messages.fr.destinations.cards })
    expect(cards.getAttribute('href')).toBe(href('fr', 'cards'))
    // The Meaning Rule keeps sun for the account and the language, so a plain link is neutral.
    expect(cards.getAttribute('data-tone')).toBe('neutral')
    expect(screen.queryByText(copy().card.label)).toBeNull()
    // The island draws no services list: the page prerenders the rows beside it, outside the island.
    expect(screen.queryByRole('navigation', { name: 'Accès rapide' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Emploi du temps' })).toBeNull()
    expect(screen.queryByRole('region', { name: copy().groups.studies })).toBeNull()

    // The card itself lives on Cartes; Accueil neither draws it nor reads its photo.
    expect(container.querySelector('figure')).toBeNull()
    expect(container.querySelector('[data-qr]')).toBeNull()
    expect(client.getStudentPhoto).not.toHaveBeenCalled()

    expect(await screen.findByText(announcements[0]?.title.fr ?? '')).toBeTruthy()
    expect(await screen.findByText(announcements[0]?.description?.fr ?? '')).toBeTruthy()
  })

  it('shows today’s classes and the next exam in one sheet, above the announcements', async () => {
    const client = fakeClient({
      getTimetable: vi.fn(async () => [
        { ...CLASS, id: 10, day: 3, module: { fr: 'Physique', ar: null } },
        CLASS,
      ]),
      getExamSchedule: vi.fn(async () => [
        { ...EXAM, startsAt: '15:00', module: { fr: 'Chimie', ar: null } },
        { ...EXAM, startsAt: '08:00', module: { fr: 'Biologie', ar: null } },
        EXAM,
      ]),
    })
    renderAccueil({ client, now: () => DASHBOARD_NOW })

    const today = await screen.findByRole('region', { name: 'Cours du jour' })
    const next = await screen.findByRole('region', { name: 'Prochain examen' })
    const sheet = screen.getByRole('region', { name: STUDENT_NAME })
    const notices = await screen.findByRole('region', { name: copy().announcements.title })

    // One sheet: the frank line, then today's classes, then the next exam; notices after it.
    const who = sheet.querySelector('.today-who')
    expect(who).not.toBeNull()
    expect((who as Element).compareDocumentPosition(today) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(today.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(sheet.compareDocumentPosition(notices) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(today).getByText('Algorithmique')).toBeTruthy()
    expect(within(today).getByText('08:00')).toBeTruthy()
    expect(within(today).getByText(/09:30/)).toBeTruthy()
    expect(within(today).getByText('Amphi A')).toBeTruthy()
    expect(screen.queryByText('Physique')).toBeNull()
    expect(within(next).getByText('Analyse')).toBeTruthy()
    expect(within(next).getByText('13:00')).toBeTruthy()
    expect(within(next).getByText('Salle 12')).toBeTruthy()
    expect(unit(next, 'hours')).toBe('2h')
    expect(unit(next, 'minutes')).toBe('0min')
    expect(screen.queryByText('Biologie')).toBeNull()
    expect(screen.queryByText('Chimie')).toBeNull()

    // One MESRS request per successful read on a cold load.
    await screen.findByText('Inscriptions pédagogiques')
    for (const read of [
      client.getStudent,
      client.getEnrollments,
      client.getCurrentYear,
      client.listAnnouncements,
      client.getTimetable,
      client.getExamSchedule,
    ]) {
      expect(read).toHaveBeenCalledTimes(1)
    }
  })

  it('dates the classes beside their heading and counts the exam down in days, hours and minutes', async () => {
    const client = fakeClient({
      getTimetable: vi.fn(async () => [CLASS]),
      getExamSchedule: vi.fn(async () => [{ ...EXAM, date: '2026-10-31T00:00:00', startsAt: '11:30' }]),
    })
    renderAccueil({ client, now: () => DASHBOARD_NOW })

    const today = await screen.findByRole('region', { name: 'Cours du jour' })
    expect(within(today).getByText(/mardi 27 octobre/i)).toBeTruthy()

    const next = await screen.findByRole('region', { name: 'Prochain examen' })
    expect(unit(next, 'days_other')).toBe('4jours')
    expect(unit(next, 'hours')).toBe('0h')
    expect(unit(next, 'minutes')).toBe('30min')
  })

  it('names a single day in the singular and leaves the day out when it is under one', async () => {
    const client = fakeClient({
      getExamSchedule: vi.fn(async () => [{ ...EXAM, date: '2026-10-28T00:00:00', startsAt: '11:00' }]),
    })
    renderAccueil({ client, now: () => DASHBOARD_NOW })

    const next = await screen.findByRole('region', { name: 'Prochain examen' })
    expect(unit(next, 'days_one')).toBe('1jour')
    expect(unit(next, 'days_other')).toBeNull()
  })

  it('labels a bare room code as a room, but not a room MESRS already named by its kind', async () => {
    const client = fakeClient({
      getTimetable: vi.fn(async () => [
        { ...CLASS, id: 1, startsAt: '08:00', room: 'B12' },
        { ...CLASS, id: 2, startsAt: '10:00', room: 'Salle 12' },
        { ...CLASS, id: 3, startsAt: '12:00', room: 'SALLE 7' },
        { ...CLASS, id: 4, startsAt: '14:00', room: 'Amphi A' },
        { ...CLASS, id: 5, startsAt: '15:00', room: 'Labo 3' },
        { ...CLASS, id: 6, startsAt: '16:00', room: 'مدرج 2' },
      ]),
    })
    renderAccueil({ client, now: () => DASHBOARD_NOW })

    const today = await screen.findByRole('region', { name: 'Cours du jour' })
    const rows = within(today).getAllByRole('listitem')
    expect(rows).toHaveLength(6)
    expect(within(rows[0] as HTMLElement).getByText('B12').parentElement?.textContent).toBe('SalleB12')
    for (const row of rows.slice(1)) {
      expect(within(row as HTMLElement).queryByText('Salle')).toBeNull()
    }
  })

  it('marks today’s classes and the next exam’s subject with the module colours', async () => {
    const algorithms = { fr: 'Algorithmique -', ar: null }
    const physics = { fr: 'Physique', ar: null }
    expect(moduleColour(algorithms)).not.toBe(moduleColour(physics))
    const client = fakeClient({
      getTimetable: vi.fn(async () => [{ ...CLASS, module: algorithms }]),
      getExamSchedule: vi.fn(async () => [{ ...EXAM, module: physics }]),
    })
    renderAccueil({ client, now: () => DASHBOARD_NOW })

    const today = await screen.findByRole('region', { name: 'Cours du jour' })
    const next = await screen.findByRole('region', { name: 'Prochain examen' })
    const row = within(today).getByRole('listitem')
    expect(moduleMarks(row)).toEqual([moduleColour(algorithms)])
    // The name stays as text, written as every screen writes it: without MESRS's dangling dash.
    expect(within(row).getByText('Algorithmique')).toBeTruthy()

    // The panel carries one mark, on the subject: its date, room and countdown stay its own.
    expect(moduleMarks(next)).toEqual([moduleColour(physics)])
    expect(moduleMarks(within(next).getByText('Physique'))).toEqual([moduleColour(physics)])
  })

  it('gives a module the same mark on Accueil, Planning examens and Emploi du temps', async () => {
    const scheduled = { fr: 'Algorithmique', ar: 'الخوارزميات' }
    const typed = { fr: 'ALGORITHMIQUE -', ar: null }
    const client = fakeClient({
      getTimetable: vi.fn(async () => [{ ...CLASS, module: scheduled }]),
      getExamSchedule: vi.fn(async () => [{ ...EXAM, module: typed }]),
    })
    const shared = {
      locale: 'fr' as const,
      cache: cacheFor(),
      store: yearStore(),
      client,
      now: () => DASHBOARD_NOW,
    }
    const shown = (container: Element) =>
      waitFor(() => expect(container.querySelector('main')?.getAttribute('data-state')).toBe('ready'))

    const timetable = render(<Timetable {...shared} />)
    await shown(timetable.container)
    const onTimetable = moduleMarks(rowNaming(timetable.container, 'Algorithmique'))
    timetable.unmount()

    const exams = render(<ExamSchedule {...shared} />)
    await shown(exams.container)
    const onExams = moduleMarks(rowNaming(exams.container, 'ALGORITHMIQUE'))
    exams.unmount()

    renderAccueil(shared)
    const today = await screen.findByRole('region', { name: 'Cours du jour' })
    const next = await screen.findByRole('region', { name: 'Prochain examen' })

    const mark = [moduleColour(scheduled)]
    expect(onTimetable).toEqual(mark)
    expect(onExams).toEqual(mark)
    expect(moduleMarks(rowNaming(today, 'Algorithmique'))).toEqual(mark)
    expect(moduleMarks(next)).toEqual(mark)
  })

  it("sets the announcements on the student's sheet, after the next exam", async () => {
    const client = fakeClient({ getExamSchedule: vi.fn(async () => [EXAM]) })
    renderAccueil({ client, now: () => DASHBOARD_NOW })

    const sheet = await screen.findByRole('region', { name: STUDENT_NAME })
    const notices = await screen.findByRole('region', { name: copy().announcements.title })
    await screen.findByRole('region', { name: copy().schedule.nextExam })

    // Beside today's classes on a wide screen (the grid's "notes" area), last on a phone.
    expect(notices.parentElement).toBe(sheet)
    expect(sheet.lastElementChild).toBe(notices)
  })

  it('shows the latest closed semester average beside the exam, linked to Notes', async () => {
    const listPeriodReports = vi.fn(async (): Promise<PeriodReport[]> => [
      report('Semestre 1', 11.5),
      report('Semestre 2', 8.25),
      report('Semestre 3', null),
    ])
    renderAccueil({ client: fakeClient({ listPeriodReports }), now: () => DASHBOARD_NOW })

    const block = await screen.findByRole('region', { name: /Moyenne/ })
    expect(listPeriodReports).toHaveBeenCalledWith(UUID, 12)
    expect(block.getAttribute('data-result')).toBe('fail')
    expect(block.textContent).toContain('Semestre 2')
    expect(block.textContent).toContain('8,25')
    expect(within(block).getByRole('link').getAttribute('href')).toBe(href('fr', 'notes'))
    // Before the notices, so a phone reads exam, average, classes, then announcements.
    const sheet = screen.getByRole('region', { name: STUDENT_NAME })
    expect(block.parentElement).toBe(sheet)
    expect(sheet.lastElementChild?.previousElementSibling).toBe(block)
  })

  it('holds the day back until the average is in, then shows both in one paint', async () => {
    let answer: (reports: PeriodReport[]) => void = () => {}
    const listPeriodReports = vi.fn(
      () => new Promise<PeriodReport[]>((resolve) => (answer = resolve)),
    )
    const getTimetable = vi.fn(async () => [CLASS])
    const { container } = renderAccueil({
      client: fakeClient({ listPeriodReports, getTimetable }),
      now: () => DASHBOARD_NOW,
    })

    await screen.findByRole('region', { name: STUDENT_NAME })
    await waitFor(() => expect(listPeriodReports).toHaveBeenCalled())
    // The name is up; the day waits, and so do the service rows under the field.
    expect(screen.queryByRole('region', { name: 'Cours du jour' })).toBeNull()
    expect(container.querySelector('main')?.getAttribute('data-field')).toBe('settling')

    answer([report('Semestre 1', 12)])
    await screen.findByRole('region', { name: 'Cours du jour' })
    expect(screen.getByRole('region', { name: /Moyenne/ })).toBeTruthy()
    expect(container.querySelector('main')?.hasAttribute('data-field')).toBe(false)
  })

  it('shows the day on its own when the average is slower than the settle wait', async () => {
    const listPeriodReports = vi.fn(() => new Promise<PeriodReport[]>(() => {}))
    const getTimetable = vi.fn(async () => [CLASS])
    renderAccueil({ client: fakeClient({ listPeriodReports, getTimetable }), now: () => DASHBOARD_NOW })

    await screen.findByRole('region', { name: 'Cours du jour' }, { timeout: FIELD_SETTLE_MS + 1000 })
    expect(screen.queryByRole('region', { name: /Moyenne/ })).toBeNull()
  })

  it('shows the same average and verdict as Notes does for the same semester', async () => {
    const reports = [report('Semestre 1', 9.999)]
    const listPeriodReports = vi.fn(async () => reports)
    const client = { ...fakeClient({ listPeriodReports }), getPeriods: vi.fn(async () => []),
      getExamGrades: vi.fn(async () => [
        {
          moduleId: asModuleId(1),
          module: { fr: 'Analyse', ar: null },
          period: { fr: 'Semestre 1', ar: 'السداسي 1' },
          score: 12,
          coefficient: null,
          appeal: { allowed: false, requested: false, granted: false, opens: null, closes: null },
        },
      ]),
      getCcGrades: vi.fn(async () => []),
    }
    const figure = (block: Element) => [
      block.getAttribute('data-result'),
      block.querySelector('.average-figure')?.textContent,
    ]

    const accueil = renderAccueil({ client, now: () => DASHBOARD_NOW })
    const home = figure(await screen.findByRole('region', { name: /Moyenne/ }))
    accueil.unmount()

    const notes = render(<Notes locale="fr" client={client} store={yearStore()} isOnline={() => true} />)
    await waitFor(() => expect(notes.container.querySelector('.guide-average')).toBeTruthy())
    expect(figure(notes.container.querySelector('.guide-average') as Element)).toEqual(home)
    expect(home[0]).toBe('fail')
  })

  it('leaves the average out when the transcript read fails or no period is closed', async () => {
    renderAccueil({
      client: fakeClient({ listPeriodReports: vi.fn(async () => { throw new UpstreamError(500) }) }),
      now: () => DASHBOARD_NOW,
    })
    await screen.findByRole('region', { name: copy().announcements.title })
    await reached('ready')
    expect(screen.queryByRole('region', { name: /Moyenne/ })).toBeNull()
    expect(latestAverage([report('Semestre 1', null)])).toBeNull()
  })

  it('goes Cached with the date of the data when a refresh of the schedule fails', async () => {
    const getTimetable = vi
      .fn<AccueilClient['getTimetable']>()
      .mockResolvedValueOnce([CLASS])
      .mockRejectedValue(new UpstreamError(404))
    const getExamSchedule = vi
      .fn<AccueilClient['getExamSchedule']>()
      .mockResolvedValueOnce([EXAM])
      .mockRejectedValue(new UpstreamError(404))
    renderAccueil({ client: fakeClient({ getTimetable, getExamSchedule }), now: () => DASHBOARD_NOW })

    await screen.findByRole('region', { name: 'Cours du jour' })
    await reached('ready')
    expect(screen.queryByRole('status')).toBeNull()
    // The blocks arrive with their data, and Preact attaches their focus listeners after the paint
    // (within 100 ms when no frame comes), so the refocus waits for that.
    await act(() => new Promise((resolve) => setTimeout(resolve, 120)))

    fireEvent(window, new Event('focus'))

    await reached('cached')
    expect(getTimetable).toHaveBeenCalledTimes(2)
    // The old classes and exam stay, and the notice carries the date they were read.
    expect(screen.getByText('Algorithmique')).toBeTruthy()
    expect(screen.getByText('Analyse')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe(
      interpolate(messages.fr.banner.stale, { date: formatDate('fr', Date.now()) }),
    )
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('updates the countdown and removes an exam once it starts', async () => {
    let now = DASHBOARD_NOW
    const client = fakeClient({ getExamSchedule: vi.fn(async () => [EXAM]) })
    renderAccueil({ client, now: () => now })

    const next = await screen.findByRole('region', { name: 'Prochain examen' })
    expect(unit(next, 'hours')).toBe('2h')
    now += 60_000
    await waitFor(() => expect(unit(next, 'hours')).toBe('1h'), { timeout: 2000 })
    expect(unit(next, 'minutes')).toBe('59min')
    now += 119 * 60_000
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Prochain examen' })).toBeNull()
    }, { timeout: 2000 })
  })

  it('switches both blocks to the enrollment selected in the header', async () => {
    const previous = enrollment(11, '2025-2026')
    const client = fakeClient({
      getEnrollments: vi.fn(async () => [current, previous]),
      getTimetable: vi.fn(async (id: number) =>
        id === 11 ? [{ ...CLASS, module: { fr: 'Optique', ar: null } }] : [CLASS],
      ),
      getExamSchedule: vi.fn(async (offer) =>
        offer === 11 ? [{ ...EXAM, module: { fr: 'Électricité', ar: null } }] : [EXAM],
      ),
    })
    renderAccueil({ client, now: () => DASHBOARD_NOW })

    expect(await screen.findByText('Algorithmique')).toBeTruthy()
    expect(await screen.findByText('Analyse')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: messages.fr.yearSelector.label }))
    fireEvent.click(screen.getByRole('option', { name: /2025-2026/ }))
    expect(await screen.findByText('Optique')).toBeTruthy()
    expect(await screen.findByText('Électricité')).toBeTruthy()
    expect(screen.queryByText('Algorithmique')).toBeNull()
    expect(screen.queryByText('Analyse')).toBeNull()
  })

  it('keeps the year picker under the title on a past year, with no read-only wording', async () => {
    const previous = enrollment(11, '2025-2026')
    const { container } = renderAccueil({
      client: fakeClient({ getEnrollments: vi.fn(async () => [current, previous]) }),
    })
    await reached('ready')

    fireEvent.click(screen.getByRole('button', { name: messages.fr.yearSelector.label }))
    fireEvent.click(screen.getByRole('option', { name: /2025-2026/ }))

    const trigger = screen.getByRole('button', { name: messages.fr.yearSelector.label })
    expect(trigger.textContent).toContain('2025-2026')
    expect(container.querySelector('.home-heading h1 + [data-year-bar]')).toBeTruthy()
    expect(container.textContent).not.toContain('Lecture seule')
  })

  it('collapses both blocks when all classes are on other days and all exams have started', async () => {
    const client = fakeClient({
      getTimetable: vi.fn(async () => [{ ...CLASS, day: 3 }]),
      getExamSchedule: vi.fn(async () => [{ ...EXAM, startsAt: '08:00' }]),
    })
    renderAccueil({ client, now: () => DASHBOARD_NOW })

    await waitFor(() => {
      expect(client.getTimetable).toHaveBeenCalled()
      expect(client.getExamSchedule).toHaveBeenCalled()
    })
    expect(screen.queryByRole('region', { name: 'Cours du jour' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Prochain examen' })).toBeNull()
    expect(screen.getByRole('region', { name: STUDENT_NAME })).toBeTruthy()
  })

  it.each(['timetable', 'exams'] as const)('keeps the identity panel and the other block when %s fail', async (failed) => {
    const client = fakeClient({
      getTimetable: vi.fn(async () => {
        if (failed === 'timetable') throw new UpstreamError(404)
        return [CLASS]
      }),
      getExamSchedule: vi.fn(async () => {
        if (failed === 'exams') throw new UpstreamError(404)
        return [EXAM]
      }),
    })
    renderAccueil({ client, now: () => DASHBOARD_NOW })

    expect(await screen.findByText(failed === 'timetable' ? 'Analyse' : 'Algorithmique')).toBeTruthy()
    expect(screen.queryByRole('region', {
      name: failed === 'timetable' ? 'Cours du jour' : 'Prochain examen',
    })).toBeNull()
    expect(screen.getByRole('region', { name: STUDENT_NAME })).toBeTruthy()
  })

  it('reuses the timetable and exams already read on their own screens', async () => {
    const client = fakeClient({
      getTimetable: vi.fn(async () => [CLASS]),
      getExamSchedule: vi.fn(async () => [EXAM]),
    })
    const shared = { locale: 'fr' as const, cache: cacheFor(), store: yearStore(), client }
    const timetable = render(<Timetable {...shared} />)
    expect(await within(await screen.findByRole('tabpanel')).findByText('Algorithmique')).toBeTruthy()
    timetable.unmount()
    const exams = render(<ExamSchedule {...shared} />)
    expect(await screen.findByText('Analyse')).toBeTruthy()
    exams.unmount()

    renderAccueil({ ...shared, now: () => DASHBOARD_NOW })

    expect(await screen.findByText('Algorithmique')).toBeTruthy()
    expect(await screen.findByText('Analyse')).toBeTruthy()
    expect(client.getTimetable).toHaveBeenCalledTimes(1)
    expect(client.getExamSchedule).toHaveBeenCalledTimes(1)
  })

  it('keeps the identity panel working when the schedule chunk fails to load', async () => {
    vi.resetModules()
    vi.doMock('./AccueilSchedule', () => {
      throw new Error('chunk load failed')
    })
    try {
      const {
        cleanup: cleanupFresh,
        render: renderFresh,
        screen: screenFresh,
        waitFor: waitForFresh,
      } = await import('@testing-library/preact')
      const { Accueil: AccueilFresh } = await import('./Accueil')
      const client = fakeClient({
        getTimetable: vi.fn(async () => [CLASS]),
        getExamSchedule: vi.fn(async () => [EXAM]),
      })
      try {
        renderFresh(
          <AccueilFresh
            locale="fr"
            signIn="/fr/connexion"
            client={client}
            cache={cacheFor()}
            isOnline={() => true}
            now={() => DASHBOARD_NOW}
            store={yearStore()}
          />,
        )

        await waitForFresh(() =>
          expect(screenFresh.getByRole('main').getAttribute('data-state')).toBe('ready'),
        )
        expect(await screenFresh.findByText(announcements[0]?.title.fr ?? '')).toBeTruthy()
        await new Promise((resolve) => setTimeout(resolve, 0))
        expect(screenFresh.getByRole('region', { name: STUDENT_NAME })).toBeTruthy()
        expect(screenFresh.queryByRole('region', { name: 'Cours du jour' })).toBeNull()
        expect(screenFresh.queryByRole('region', { name: 'Prochain examen' })).toBeNull()
        expect(screenFresh.queryByRole('alert')).toBeNull()
      } finally {
        cleanupFresh()
      }
    } finally {
      vi.doUnmock('./AccueilSchedule')
      vi.resetModules()
    }
  })

  it('starts schedule queries in parallel while the schedule chunk is still loading', async () => {
    vi.resetModules()
    let resolveChunk!: (mod: typeof import('./AccueilSchedule')) => void
    const pendingChunk = new Promise<typeof import('./AccueilSchedule')>((resolve) => {
      resolveChunk = resolve
    })
    vi.doMock('./AccueilSchedule', async () => pendingChunk)
    try {
      const {
        cleanup: cleanupFresh,
        render: renderFresh,
        screen: screenFresh,
        waitFor: waitForFresh,
      } = await import('@testing-library/preact')
      const { Accueil: AccueilFresh } = await import('./Accueil')
      const realSchedule = await vi.importActual<typeof import('./AccueilSchedule')>(
        './AccueilSchedule',
      )
      const client = fakeClient({
        getTimetable: vi.fn(async () => [CLASS]),
        getExamSchedule: vi.fn(async () => [EXAM]),
      })
      try {
        renderFresh(
          <AccueilFresh
            locale="fr"
            signIn="/fr/connexion"
            client={client}
            cache={cacheFor()}
            isOnline={() => true}
            now={() => DASHBOARD_NOW}
            store={yearStore()}
          />,
        )

        await waitForFresh(() => {
          expect(client.getTimetable).toHaveBeenCalledTimes(1)
          expect(client.getExamSchedule).toHaveBeenCalledTimes(1)
        })
        expect(screenFresh.getByRole('region', { name: STUDENT_NAME })).toBeTruthy()
        expect(screenFresh.queryByRole('region', { name: 'Cours du jour' })).toBeNull()
        expect(screenFresh.queryByRole('region', { name: 'Prochain examen' })).toBeNull()

        resolveChunk(realSchedule)
        expect(await screenFresh.findByText('Algorithmique')).toBeTruthy()
        expect(await screenFresh.findByText('Analyse')).toBeTruthy()
      } finally {
        cleanupFresh()
      }
    } finally {
      vi.doUnmock('./AccueilSchedule')
      vi.resetModules()
    }
  })

  it('has no services list: no screen link on Accueil, whatever the language', async () => {
    for (const locale of LOCALES) {
      renderAccueil({ locale })
      await reached('ready')
      const links = screen.queryAllByRole('link').map((link) => link.getAttribute('href'))
      expect(links, locale).not.toContain(href(locale, 'discharge'))
      expect(links, locale).not.toContain(href(locale, 'timetable'))
      expect(screen.queryByRole('region', { name: copy(locale).groups.studies }), locale).toBeNull()
      cleanup()
    }
  })

  it('takes every link href from the one route table', async () => {
    const { container } = renderAccueil({
      client: fakeClient({ getEnrollments: vi.fn(async () => []) }),
    })

    await reached('gated')

    // Every link the screen paints is a locale prefix plus a slug the table names.
    const slugs = new Set<string>(Object.values(SCREEN_SLUGS))
    const links = [...container.querySelectorAll('a[href]')].map((link) => link.getAttribute('href') ?? '')
    expect(links).toContain(href('fr', 'enrollments'))
    expect(links.filter((target) => !slugs.has(target.replace(/^\/fr\//, '')))).toEqual([])
  })

  it('hides the announcements entirely, heading included, when there are none', async () => {
    renderAccueil({ client: fakeClient({ listAnnouncements: vi.fn(async () => []) }) })

    await reached('ready')
    await waitFor(() =>
      expect(screen.getByRole('main').getAttribute('data-announcements')).toBe('empty'),
    )

    expect(screen.queryByRole('region', { name: copy().announcements.title })).toBeNull()
    expect(screen.queryByText(copy().announcements.title)).toBeNull()
    expect(screen.queryByText(copy().announcements.empty)).toBeNull()
    expect(screen.queryByRole('button', { name: copy().announcements.retry })).toBeNull()
  })

  it('shows no announcements block while they load', async () => {
    const listAnnouncements = vi.fn<AccueilClient['listAnnouncements']>(
      () => new Promise(() => undefined),
    )
    renderAccueil({ client: fakeClient({ listAnnouncements }) })

    await reached('ready')

    expect(screen.queryByText(copy().announcements.title)).toBeNull()
  })

  it('keeps the whole screen working when the announcements fail', async () => {
    const listAnnouncements = vi
      .fn<AccueilClient['listAnnouncements']>()
      .mockRejectedValueOnce(new UpstreamError(404))
      .mockResolvedValueOnce(announcements)
    renderAccueil({ client: fakeClient({ listAnnouncements }) })

    await reached('ready')

    // The announcements fail; the screen is neither Error nor Empty, and the identity panel stays.
    expect((await screen.findByRole('alert')).textContent).toBe(copy().announcements.error)
    expect(screen.getByRole('main').getAttribute('data-announcements')).toBe('error')
    expect(screen.getByRole('region', { name: STUDENT_NAME })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: copy().announcements.retry }))

    await waitFor(() =>
      expect(screen.getByText(announcements[0]?.title.fr ?? '')).toBeTruthy(),
    )
    expect(screen.queryByRole('alert')).toBeNull()
    expect(listAnnouncements).toHaveBeenCalledTimes(2)
  })

  it('never replaces content already on screen while a refetch is in flight', async () => {
    let finish = (): void => undefined
    const pending = new Promise<Enrollment[]>((resolve) => {
      finish = () => resolve([current])
    })
    const getEnrollments = vi
      .fn<AccueilClient['getEnrollments']>()
      .mockResolvedValueOnce([current])
      .mockReturnValueOnce(pending)
    const cache = cacheFor()
    renderAccueil({ client: fakeClient({ getEnrollments }), cache })

    await reached('ready')
    expect(screen.getByText('BEN ALI AMINA')).toBeTruthy()

    // A read the cache asks for again; the card stays while it is in flight.
    await cache.queryClient.invalidateQueries()
    fireEvent(window, new Event('focus'))

    await waitFor(() => expect(getEnrollments).toHaveBeenCalledTimes(2))
    expect(screen.getByText('BEN ALI AMINA')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()

    finish()
    await reached('ready')
    expect(screen.getByText('BEN ALI AMINA')).toBeTruthy()
  })

  it('is Error with one retry when the enrollment read fails with nothing on screen', async () => {
    const getEnrollments = vi
      .fn<AccueilClient['getEnrollments']>()
      .mockRejectedValueOnce(new UpstreamError(404))
      .mockResolvedValueOnce([current])
    renderAccueil({ client: fakeClient({ getEnrollments }) })

    await reached('error')

    expect(screen.getByRole('alert').textContent).toBe(messages.fr.state.error)

    fireEvent.click(screen.getByRole('button', { name: messages.fr.state.retry }))

    await reached('ready')
    expect(screen.getByText('BEN ALI AMINA')).toBeTruthy()
  })

  it('stays readable, and dated, when the connection drops', async () => {
    let online = true
    renderAccueil({ isOnline: () => online })

    await reached('ready')

    online = false
    fireEvent(window, new Event('offline'))

    await reached('cached')
    expect(screen.getByText('BEN ALI AMINA')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('Hors ligne')
  })

  it('is the no-enrollment gate, with one action, under the title', async () => {
    renderAccueil({ client: fakeClient({ getEnrollments: vi.fn(async () => []) }) })

    await reached('gated')

    expect(screen.getByRole('main').textContent).toContain(
      interpolate(messages.fr.gates.noEnrollment, { year: CURRENT }),
    )
    expect(
      screen.getByRole('link', { name: messages.fr.gates.noEnrollmentAction }).getAttribute('href'),
    ).toBe('/fr/inscriptions')
  })

  it('sends a student with no session to sign in', async () => {
    const { onLeave } = renderAccueil({
      client: fakeClient({ restore: vi.fn(async () => null) }),
    })

    await waitFor(() => expect(onLeave).toHaveBeenCalledWith('/fr/connexion'))
  })

  it('renders the persisted read as Cached, never Error, after an offline reload', async () => {
    const store = memoryStore()
    const first = renderAccueil({ cache: cacheFor(store) })
    await reached('ready')
    first.unmount()

    // The same browser, two days later, offline: the previous read is still on the device.
    const offlineClient = fakeClient({
      getEnrollments: vi.fn(async () => Promise.reject(new UpstreamError(404))),
      listAnnouncements: vi.fn(async () => Promise.reject(new UpstreamError(404))),
    })
    renderAccueil({
      client: offlineClient,
      cache: cacheFor(store),
      isOnline: () => false,
      now: () => NOW + 2 * DAY,
    })

    await reached('cached')
    expect(screen.getByText('BEN ALI AMINA')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('Hors ligne')
  })

  it('renders in Arabic, with the year isolated from the surrounding script', async () => {
    const { container } = renderAccueil({ locale: 'ar' })

    await reached('ready')

    const year = container.querySelector('[data-fixed="true"]')
    expect(year?.textContent).toContain(CURRENT)
    expect(year?.querySelector('bdi')?.getAttribute('dir')).toBe('ltr')
  })
})

describe('Accueil startup', () => {
  it('asks MESRS for the student profile once, though the CGU gate reads it first', async () => {
    const client = { ...fakeClient(), acceptTerms: vi.fn(async () => undefined) }
    renderAccueil({ client })

    await reached('ready')

    expect(screen.getByText('BEN ALI AMINA')).toBeTruthy()
    expect(client.getStudent).toHaveBeenCalledTimes(1)
    expect(client.restore).toHaveBeenCalledTimes(1)
  })

  it('reads nothing protected until the student accepts the CGU', async () => {
    const client = {
      ...fakeClient({ getStudent: vi.fn(async () => ({ ...student, termsAccepted: false })) }),
      acceptTerms: vi.fn(async () => undefined),
    }
    renderAccueil({ client })

    const accept = await screen.findByRole('button', { name: messages.fr.cgu.accept })
    expect(client.getEnrollments).not.toHaveBeenCalled()
    expect(client.listAnnouncements).not.toHaveBeenCalled()

    fireEvent.click(accept)

    await reached('ready')
    expect(client.getEnrollments).toHaveBeenCalled()
    expect(client.getStudent).toHaveBeenCalledTimes(1)
  })
})

describe('Accueil on the Guide Map', () => {
  it('lays the heading and one today sheet in one column, with no services list', async () => {
    const { container } = renderAccueil({
      client: fakeClient({
        getTimetable: vi.fn(async () => [CLASS]),
        getExamSchedule: vi.fn(async () => [EXAM]),
      }),
      now: () => DASHBOARD_NOW,
    })
    await reached('ready')

    const main = screen.getByRole('main')
    expect(main.classList.contains('home-layout')).toBe(true)
    expect(main.querySelector('.home-heading h1')?.textContent).toBe(messages.fr.destinations.home)

    const panel = screen.getByRole('region', { name: STUDENT_NAME })
    expect(panel.classList.contains('today')).toBe(true)
    expect(panel.querySelector('figure')).toBeNull()
    expect(panel.querySelector('h2')?.textContent).toBe('BEN ALI AMINA')
    expect(panel.querySelector('.today-where')?.textContent).toContain('Licence 3 · Informatique')

    const today = await screen.findByRole('region', { name: 'Cours du jour' })
    const row = today.querySelector('li.session-row')
    expect(row?.querySelector('.session-time')?.textContent).toBe('08:00–09:30')
    expect(row?.querySelector('.session-module')?.textContent?.trim()).toBe('Algorithmique')
    expect(row?.querySelector('.session-room')?.textContent).toBe('Amphi A')

    const next = await screen.findByRole('region', { name: 'Prochain examen' })
    expect(next.querySelector('.exam-panel .exam-info strong')?.textContent).toBe('Analyse')
    expect(next.querySelector('.exam-panel .countdown')?.textContent).toContain('2h')

    expect(container.querySelector('.services, .service-grid')).toBeNull()
    expect(container.querySelector('.guilloche')).toBeNull()
  })

  it('carries no services heading in any language', () => {
    for (const locale of LOCALES) {
      const accueil = messages[locale].accueil as unknown as Record<string, unknown>
      expect(accueil.services, locale).toBeUndefined()
    }
  })
})
