/** @vitest-environment happy-dom */
import {
  asAcademicYearId,
  asEnrollmentId,
  asEnrollmentUuid,
  asLevelId,
  asOfferId,
  asStudentUuid,
  type AcademicYear,
  type Enrollment,
  type ExamScheduleEntry,
  type SessionIdentity,
} from '@progres/client'
import { LOCALES, messages } from '@progres/i18n'
import {
  createYearSelectionStore,
  YEAR_SELECTION_STORAGE_KEY,
  type KeyValueStore,
} from '@progres/hooks'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createWebQueryCache } from '../session/queryCache'
import { ExamSchedule, type ExamScheduleClient, type ExamScheduleProps } from './ExamSchedule'

// Counts the date headings drawn: only a render of the whole schedule draws them.
const dayHeadings = vi.hoisted(() => ({ calls: 0 }))
vi.mock('@progres/i18n', async (importOriginal) => {
  const original = await importOriginal<typeof import('@progres/i18n')>()
  return {
    ...original,
    formatDayHeading: (...args: Parameters<typeof original.formatDayHeading>) => {
      dayHeadings.calls += 1
      return original.formatDayHeading(...args)
    },
  }
})
import { moduleColour } from './moduleColour'
import { moduleMarks, rowNaming } from './moduleMark.fixtures'
import { Timetable, type TimetableClient } from './Timetable'

const UUID = asStudentUuid('3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a')
const CURRENT = '2026-2027'
const PREVIOUS = '2025-2026'

const identity: SessionIdentity = {
  uuid: UUID,
  individualId: 1,
  establishmentId: 2,
  userId: 3,
  userName: 'Student',
  expiresAt: null,
}

const enrollment = (id: number, yearCode: string, offerId: number | null = 10): Enrollment => ({
  id: asEnrollmentId(id),
  uuid: asEnrollmentUuid(`enrollment-${id}`),
  yearCode,
  level: { fr: 'Licence 2', ar: 'ليسانس 2' },
  offer: { id: offerId === null ? null : asOfferId(offerId), levelId: asLevelId(2) },
  program: {
    domain: { fr: 'Sciences', ar: 'العلوم' },
    field: { fr: 'Informatique', ar: 'الإعلام الآلي' },
    speciality: null,
  },
  institution: { fr: 'Université', ar: 'الجامعة' },
})

const current = enrollment(12, CURRENT, 10)
const previous = enrollment(11, PREVIOUS, 11)

const exam = (overrides: Partial<ExamScheduleEntry> = {}): ExamScheduleEntry => ({
  date: '2027-01-12T00:00:00',
  startsAt: '09:00',
  durationMinutes: 90,
  room: 'Salle 12',
  module: { fr: 'Analyse', ar: 'التحليل' },
  period: { fr: 'Semestre 1', ar: 'السداسي الأول' },
  ...overrides,
})

const copy = messages.fr

const fakeClient = (overrides: Partial<ExamScheduleClient> = {}): ExamScheduleClient => ({
  restore: vi.fn(async () => identity),
  getEnrollments: vi.fn(async () => [current, previous]),
  getCurrentYear: vi.fn(
    async (): Promise<AcademicYear | null> => ({ id: asAcademicYearId(4), code: CURRENT }),
  ),
  getExamSchedule: vi.fn(async () => [exam()]),
  ...overrides,
})

const memoryStorage = (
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

const renderScreen = (
  props: Partial<ExamScheduleProps> = {},
  storage: KeyValueStore = memoryStorage(),
) => {
  const onLeave = vi.fn()
  const client = props.client ?? fakeClient()
  const result = render(
    <ExamSchedule
      locale="fr"
      client={client}
      cache={props.cache ?? createWebQueryCache({ store: memoryStorage() })}
      store={createYearSelectionStore({ store: storage })}
      isOnline={() => true}
      signIn="/fr/connexion"
      {...props}
      onLeave={onLeave}
    />,
  )
  return { ...result, onLeave, client, storage }
}

const state = () => screen.getByRole('main').getAttribute('data-state')
const dateGroups = (container: Element) => [
  ...container.querySelectorAll('[data-exam-date]'),
]
const periodGroups = (scope: Element) => [...scope.querySelectorAll('[data-exam-period]')]
const rowTexts = (scope: Element | null) =>
  [...(scope?.querySelectorAll('li') ?? [])].map((item) => item.textContent ?? '')

afterEach(() => {
  vi.useRealTimers()
  cleanup()
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('Planning examens', () => {
  it('counts down to the first upcoming exam on the Algiers clock', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-12T07:30:00+01:00'))
    const { container } = renderScreen({
      client: fakeClient({
        getExamSchedule: async () => [
          exam({ startsAt: '11:00' }),
          exam({ startsAt: '07:00' }),
          exam({ module: { fr: 'Physique', ar: null } }),
        ],
      }),
    })

    await waitFor(() => expect(state()).toBe('ready'))
    const lead = container.querySelector('.guide-field-content')
    expect(lead?.textContent).toContain('Physique')
    expect(lead?.textContent).toMatch(/Prochain examen dans\s*1h30min/)
  })

  it('ticks only the countdown each second, never the whole schedule', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const start = Date.parse('2027-01-12T07:30:00+01:00')
    const now = vi.spyOn(Date, 'now').mockReturnValue(start)
    const { container } = renderScreen({
      client: fakeClient({ getExamSchedule: async () => [exam({ startsAt: '09:00' })] }),
    })
    await waitFor(() => expect(state()).toBe('ready'))
    // Preact runs a new component's effects after the next paint, on a real timer, so the
    // countdown's interval joins the fake clock only a moment after the screen is ready. Advancing
    // before then would tick nothing. Only the countdown owns a fake interval here.
    await vi.waitFor(() => expect(vi.getTimerCount()).toBe(1))
    const countdown = () => container.querySelector('.countdown')?.textContent
    expect(countdown()).toMatch(/1h30min/)
    const drawn = dayHeadings.calls

    now.mockReturnValue(start + 60_000)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(countdown()).toMatch(/1h29min/)
    expect(dayHeadings.calls).toBe(drawn)
  })

  it('says when there is no upcoming exam and keeps past sittings readable', async () => {
    renderScreen({
      client: fakeClient({ getExamSchedule: async () => [exam({ date: '2020-01-14' })] }),
    })

    await waitFor(() => expect(state()).toBe('ready'))
    expect(screen.getByText('Aucun examen à venir')).toBeTruthy()
    expect(screen.getByText('Analyse')).toBeTruthy()
  })

  it('puts a later sitting with no time on the field, without a countdown', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-12T07:30:00+01:00'))
    const { container } = renderScreen({
      client: fakeClient({
        getExamSchedule: async () => [
          exam({ date: '2027-01-11', startsAt: null, module: { fr: 'Passé', ar: null } }),
          exam({ date: '2027-01-20', startsAt: null, module: { fr: 'Chimie', ar: null } }),
          exam({ date: '2027-01-12', startsAt: null, module: { fr: 'Physique', ar: null } }),
        ],
      }),
    })

    await waitFor(() => expect(state()).toBe('ready'))
    const lead = container.querySelector('.guide-field-content')
    expect(lead?.textContent).toContain('Physique')
    expect(lead?.querySelector('.countdown')).toBeNull()
    expect(screen.queryByText('Aucun examen à venir')).toBeNull()
  })

  it('groups the exams by date, then by period within that date', async () => {
    const { container } = renderScreen({
      client: fakeClient({
        getExamSchedule: vi.fn(async () => [
          exam({
            date: '2027-01-14T00:00:00',
            startsAt: '09:00',
            period: { fr: 'Semestre 2', ar: 'السداسي الثاني' },
            module: { fr: 'Bases de données', ar: null },
          }),
          exam({
            date: '2027-01-12T00:00:00',
            startsAt: '14:00',
            period: { fr: 'Semestre 1', ar: 'السداسي الأول' },
            module: { fr: 'Analyse', ar: null },
          }),
          exam({
            date: '2027-01-12T00:00:00',
            startsAt: '08:00',
            period: { fr: 'Semestre 2', ar: 'السداسي الثاني' },
            module: { fr: 'Algèbre', ar: null },
          }),
          exam({
            date: '2027-01-12T00:00:00',
            startsAt: '10:30',
            period: { fr: 'Semestre 2', ar: 'السداسي الثاني' },
            module: { fr: 'Physique', ar: null },
          }),
        ]),
      }),
    })

    await waitFor(() => expect(state()).toBe('ready'))
    expect(screen.getByRole('heading', { name: copy.examSchedule.title })).toBeTruthy()

    const dates = dateGroups(container)
    expect(dates).toHaveLength(2)
    expect(dates[0]?.querySelector('h2')?.textContent).toBe('Mardi 12 janvier 2027')
    expect(dates[1]?.querySelector('h2')?.textContent).toBe('Jeudi 14 janvier 2027')

    const periods = periodGroups(dates[0] as Element)
    expect(periods.map((group) => group.querySelector('h3')?.textContent)).toEqual([
      'Semestre 2',
      'Semestre 1',
    ])
    const firstPeriod = rowTexts(periods[0] as Element)
    expect(firstPeriod[0]).toContain('Algèbre')
    expect(firstPeriod[0]).toContain('08:00')
    expect(firstPeriod[1]).toContain('Physique')
    expect(firstPeriod[1]).toContain('10:30')
    expect(rowTexts(periods[1] as Element)[0]).toContain('Analyse')
  })

  it('marks each sitting with its module’s colour, beside the name it keeps as text', async () => {
    const algorithms = { fr: 'Algorithmique', ar: 'الخوارزميات' }
    const physics = { fr: 'Physique', ar: 'الفيزياء' }
    expect(moduleColour(algorithms)).not.toBe(moduleColour(physics))
    const { container } = renderScreen({
      client: fakeClient({
        getExamSchedule: vi.fn(async () => [
          exam({ module: algorithms }),
          exam({ module: physics, startsAt: '11:00' }),
        ]),
      }),
    })

    await waitFor(() => expect(state()).toBe('ready'))
    expect(moduleMarks(rowNaming(container, 'Algorithmique'))).toEqual([moduleColour(algorithms)])
    expect(moduleMarks(rowNaming(container, 'Physique'))).toEqual([moduleColour(physics)])
    // The mark says nothing of its own: take every mark away and each row still names its module.
    for (const mark of container.querySelectorAll('li [aria-hidden="true"]')) {
      expect(mark.textContent).toBe('')
      mark.remove()
    }
    expect(rowNaming(container, 'Algorithmique')).toBeTruthy()
    expect(rowNaming(container, 'Physique')).toBeTruthy()
  })

  it.each(['fr', 'ar'] as const)(
    'gives a module the mark it has on Emploi du temps, however each endpoint types it (%s)',
    async (locale) => {
      const typed = { fr: 'ALGORITHMIQUE -', ar: null }
      const scheduled = { fr: 'Algorithmique', ar: null }
      const exams = renderScreen({
        locale,
        client: fakeClient({ getExamSchedule: vi.fn(async () => [exam({ module: typed })]) }),
      })
      await waitFor(() => expect(state()).toBe('ready'))
      const sitting = moduleMarks(rowNaming(exams.container, 'ALGORITHMIQUE'))
      cleanup()

      const timetableClient: TimetableClient = {
        ...fakeClient(),
        getTimetable: vi.fn(async () => [
          {
            id: 1,
            day: 2,
            startsAt: '08:00',
            endsAt: '09:30',
            room: 'Amphi A',
            module: scheduled,
            period: null,
          },
        ]),
      }
      const week = render(
        <Timetable
          locale={locale}
          client={timetableClient}
          cache={createWebQueryCache({ store: memoryStorage() })}
          store={createYearSelectionStore({ store: memoryStorage() })}
          isOnline={() => true}
          signIn="/fr/connexion"
          // A Tuesday morning in Algiers, so the class is on the day the screen opens on.
          now={() => Date.parse('2026-10-27T07:00:00+01:00')}
        />,
      )
      await waitFor(() => expect(state()).toBe('ready'))

      expect(sitting).toEqual([moduleColour(scheduled)])
      expect(moduleMarks(rowNaming(week.container, 'Algorithmique'))).toEqual(sitting)
    },
  )

  it('removes the dangling hyphen from a subject and preserves its internal hyphen', async () => {
    const { container } = renderScreen({
      client: fakeClient({
        getExamSchedule: vi.fn(async () => [
          exam({ module: { fr: 'Micro-économie - ', ar: null } }),
        ]),
      }),
    })

    await waitFor(() => expect(state()).toBe('ready'))
    const list = within(container.querySelector('[data-view="dates"]') as HTMLElement)
    expect(list.getByText('Micro-économie')).toBeTruthy()
    expect(screen.queryByText('Micro-économie -')).toBeNull()
  })

  it('heads a sitting whose date MESRS sent unreadable with the localized unknown-date label', async () => {
    const { container } = renderScreen({
      client: fakeClient({
        getExamSchedule: vi.fn(async () => [exam({ date: '31/02/2027 ??' })]),
      }),
    })

    await waitFor(() => expect(state()).toBe('ready'))
    const headings = [...container.querySelectorAll('[data-exam-date] > h2')].map(
      (heading) => heading.textContent,
    )
    expect(headings).toEqual([copy.examSchedule.dateUnknown])
    expect(container.textContent).not.toContain('31/02/2027')
  })

  it('names the missing schedule and offers no retry when MESRS published nothing', async () => {
    renderScreen({ client: fakeClient({ getExamSchedule: vi.fn(async () => []) }) })

    await waitFor(() => expect(state()).toBe('empty'))
    expect(screen.getByText(copy.examSchedule.empty)).toBeTruthy()
    expect(screen.queryByRole('button', { name: copy.state.retry })).toBeNull()
  })

  it('reads the schedule of the selected enrollment’s offer and level', async () => {
    const { client } = renderScreen()

    await waitFor(() => expect(state()).toBe('ready'))
    expect(client.getExamSchedule).toHaveBeenCalledWith(asOfferId(10), asLevelId(2))
  })

  it('shows the declared empty state when the enrollment carries no offer to read', async () => {
    const { client } = renderScreen({
      client: fakeClient({ getEnrollments: vi.fn(async () => [enrollment(12, CURRENT, null)]) }),
    })

    await waitFor(() => expect(state()).toBe('empty'))
    expect(screen.getByText(copy.examSchedule.empty)).toBeTruthy()
    expect(screen.queryByRole('button', { name: copy.state.retry })).toBeNull()
    expect(client.getExamSchedule).not.toHaveBeenCalled()
  })

  it('shows a skeleton while the schedule is in flight, with no spinner text', async () => {
    const pending = vi.fn<ExamScheduleClient['getExamSchedule']>(
      () => new Promise<ExamScheduleEntry[]>(() => undefined),
    )
    const { container } = renderScreen({ client: fakeClient({ getExamSchedule: pending }) })

    // The boot frame paints first; the screen's own skeleton follows once its read is in flight.
    await waitFor(() => expect(pending).toHaveBeenCalled())
    expect(state()).toBe('loading')
    expect(container.querySelectorAll('li[data-placeholder]').length).toBe(4)
    expect(screen.queryByText(copy.state.loading)).toBeNull()
  })

  it('names a plain cause and reads again when the student asks', async () => {
    const getExamSchedule = vi
      .fn<ExamScheduleClient['getExamSchedule']>()
      .mockRejectedValueOnce(new Error('503 from upstream'))
      .mockResolvedValueOnce([exam()])
    renderScreen({ client: fakeClient({ getExamSchedule }) })

    await waitFor(() => expect(state()).toBe('error'))
    expect(screen.getByRole('alert').textContent).toBe(copy.examSchedule.errorDetail)
    expect(screen.getByRole('main').textContent).not.toContain('503')

    fireEvent.click(screen.getByRole('button', { name: copy.state.retry }))

    await waitFor(() => expect(state()).toBe('ready'))
    expect(getExamSchedule).toHaveBeenCalledTimes(2)
  })

  it('shows the dated banner when the schedule is cached, and keeps it readable', async () => {
    let online = true
    const { container } = renderScreen({
      isOnline: () => online,
      now: () => Date.UTC(2026, 9, 28),
    })
    await waitFor(() => expect(state()).toBe('ready'))

    online = false
    fireEvent(window, new Event('offline'))

    await waitFor(() => expect(state()).toBe('cached'))
    expect(screen.getByRole('status').textContent).toContain(
      messages.fr.banner.offline.split('{{')[0] as string,
    )
    expect(container.textContent).toContain('Analyse')
  })

  it('stays Cached when a refetch over cached data fails', async () => {
    const getExamSchedule = vi
      .fn<ExamScheduleClient['getExamSchedule']>()
      .mockResolvedValueOnce([exam()])
      .mockRejectedValue(new Error('503 from upstream'))
    renderScreen({ client: fakeClient({ getExamSchedule }) })
    await waitFor(() => expect(state()).toBe('ready'))

    fireEvent(window, new Event('focus'))

    await waitFor(() => expect(state()).toBe('cached'))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('main').textContent).toContain('Analyse')
  })

  it('keeps the picker on a past year, with no read-only wording, and returns through it', async () => {
    const storage = memoryStorage(
      new Map([
        [
          YEAR_SELECTION_STORAGE_KEY,
          JSON.stringify({ uuid: UUID, diaId: 11, yearCode: PREVIOUS }),
        ],
      ]),
    )
    const getExamSchedule = vi.fn(
      async (offerId: ReturnType<typeof asOfferId>, _levelId: ReturnType<typeof asLevelId>) =>
        offerId === asOfferId(11)
          ? [exam({ module: { fr: 'Béton armé', ar: null } })]
          : [exam()],
    )
    const { container } = renderScreen({ client: fakeClient({ getExamSchedule }) }, storage)

    await waitFor(() => expect(state()).toBe('ready'))
    expect(container.querySelector('[data-gate]')).toBeNull()
    const trigger = screen.getByRole('button', { name: copy.yearSelector.label })
    expect(trigger.textContent).toContain(PREVIOUS)
    expect(container.textContent).not.toContain('Lecture seule')
    expect(getExamSchedule).toHaveBeenCalledWith(asOfferId(11), asLevelId(2))
    expect(container.textContent).toContain('Béton armé')

    fireEvent.click(trigger)
    fireEvent.click(screen.getAllByRole('option')[0] as HTMLElement)

    await waitFor(() => expect(getExamSchedule).toHaveBeenCalledWith(asOfferId(10), asLevelId(2)))
    await expect(
      createYearSelectionStore({ store: storage }).read(UUID),
    ).resolves.toEqual({ uuid: UUID, diaId: 12, yearCode: CURRENT })
  })

  it('keeps the picker and one empty message on a past year with no exams', async () => {
    const storage = memoryStorage(
      new Map([
        [
          YEAR_SELECTION_STORAGE_KEY,
          JSON.stringify({ uuid: UUID, diaId: 11, yearCode: PREVIOUS }),
        ],
      ]),
    )
    renderScreen(
      { client: fakeClient({ getExamSchedule: vi.fn(async () => []) }) },
      storage,
    )

    await waitFor(() => expect(state()).toBe('empty'))
    expect(screen.getByRole('button', { name: copy.yearSelector.label }).textContent).toContain(
      PREVIOUS,
    )
    expect(screen.getByText(copy.examSchedule.empty)).toBeTruthy()
    expect(screen.queryByRole('button', { name: copy.state.retry })).toBeNull()
  })

  it('shows the no-enrollment gate and reads no schedule at all', async () => {
    const { client, container } = renderScreen({
      client: fakeClient({ getEnrollments: vi.fn(async () => []) }),
    })

    await waitFor(() => expect(state()).toBe('gated'))
    expect(container.querySelector('[data-gate="no-enrollment"]')?.textContent).toContain(CURRENT)
    expect(client.getExamSchedule).not.toHaveBeenCalled()
  })

  it('sends a student with no session to sign in rather than showing a schedule', async () => {
    const { onLeave, container } = renderScreen({
      client: fakeClient({ restore: vi.fn(async () => null) }),
    })

    await waitFor(() => expect(onLeave).toHaveBeenCalledWith('/fr/connexion'))
    // The Loading heading is the page title; no exam date ever renders.
    expect(container.querySelector('[data-exam-date]')).toBeNull()
    expect(container.querySelector('[data-year-bar]')).toBeNull()
  })

  it('renders in Arabic with Latin times isolated, and in English', async () => {
    const { container } = renderScreen({ locale: 'ar', client: fakeClient() })

    await waitFor(() => expect(state()).toBe('ready'))
    expect(screen.getByRole('heading', { name: messages.ar.examSchedule.title })).toBeTruthy()
    const isolated = [...container.querySelectorAll('bdi[dir="ltr"]')].map(
      (node) => node.textContent,
    )
    expect(isolated).toContain('09:00')
    expect(container.textContent).toContain('السداسي الأول')
    cleanup()

    renderScreen({ locale: 'en', client: fakeClient() })
    await waitFor(() => expect(state()).toBe('ready'))
    expect(screen.getByRole('heading', { name: messages.en.examSchedule.title })).toBeTruthy()
    for (const locale of LOCALES) {
      expect(messages[locale].examSchedule.title.length).toBeGreaterThan(0)
    }
  })
})
