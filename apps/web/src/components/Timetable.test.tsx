/** @vitest-environment happy-dom */
import {
  asAcademicYearId,
  asEnrollmentId,
  asEnrollmentUuid,
  asStudentUuid,
  type AcademicYear,
  type Enrollment,
  type SessionIdentity,
  type TimetableSession,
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
import { moduleColour } from './moduleColour'
import { Timetable, type TimetableClient, type TimetableProps } from './Timetable'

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

const enrollment = (id: number, yearCode: string, field = 'Informatique'): Enrollment => ({
  id: asEnrollmentId(id),
  uuid: asEnrollmentUuid(`enrollment-${id}`),
  yearCode,
  level: { fr: 'Licence 2', ar: 'ليسانس 2' },
  offer: { id: null, levelId: null },
  program: {
    domain: { fr: 'Sciences', ar: 'العلوم' },
    field: { fr: field, ar: field },
    speciality: null,
  },
  institution: { fr: 'Université', ar: 'الجامعة' },
})

const current = enrollment(12, CURRENT)
const previous = enrollment(11, PREVIOUS, 'Génie civil')

const session = (overrides: Partial<TimetableSession> = {}): TimetableSession => ({
  id: 1,
  day: 1,
  startsAt: '08:00',
  endsAt: '09:30',
  room: 'Amphi A',
  module: { fr: 'Algorithmique', ar: 'الخوارزميات' },
  period: { fr: 'Semestre 1', ar: 'السداسي الأول' },
  ...overrides,
})

const copy = messages.fr

const fakeClient = (overrides: Partial<TimetableClient> = {}): TimetableClient => ({
  restore: vi.fn(async () => identity),
  getEnrollments: vi.fn(async () => [current, previous]),
  getCurrentYear: vi.fn(
    async (): Promise<AcademicYear | null> => ({ id: asAcademicYearId(4), code: CURRENT }),
  ),
  getTimetable: vi.fn(async () => [session()]),
  ...overrides,
})

/** The real client also answers `session` and `onSessionEnded`, which is what starts the cache. */
const liveClient = (client: TimetableClient): TimetableClient =>
  ({
    ...client,
    session: () => identity,
    onSessionEnded: () => () => undefined,
  }) as TimetableClient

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
  props: Partial<TimetableProps> = {},
  storage: KeyValueStore = memoryStorage(),
) => {
  const onLeave = vi.fn()
  const client = props.client ?? fakeClient()
  const result = render(
    <Timetable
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
const list = (container: Element) => container.querySelector('[data-view="list"]')
const lineTexts = (scope: Element | null) =>
  [...(scope?.querySelectorAll('li') ?? [])].map((item) => item.textContent ?? '')
const selectedTab = () => screen.getByRole('tab', { selected: true }).getAttribute('aria-label')
const panel = () => screen.getByRole('tabpanel')
const panelRows = () => within(panel()).queryAllByRole('listitem')
const openDay = (name: string) => fireEvent.click(screen.getByRole('tab', { name }))
const openList = () => fireEvent.click(screen.getByRole('button', { name: copy.timetable.viewList }))
/** The rows carrying a marker, as the words of each. */
const marked = (scope: Element, marker: string) =>
  [...scope.querySelectorAll('li')]
    .filter((row) => within(row as HTMLElement).queryByText(marker) !== null)
    .map((row) => row.textContent ?? '')

// Wednesday 2 December 2026; Algiers is one hour ahead of UTC.
const algiers = (wallClock: string) => Date.parse(`2026-12-02T${wallClock}:00+01:00`)

const named = (id: number, day: number, startsAt: string, endsAt: string, fr: string) =>
  session({ id, day, startsAt, endsAt, module: { fr, ar: null } })

const wednesday = [
  named(1, 3, '08:30', '10:00', 'Algorithmique'),
  named(2, 3, '10:15', '11:45', 'Analyse'),
  named(3, 3, '13:00', '14:30', 'Probabilités'),
]

const renderDay = async (
  sessions: TimetableSession[],
  now: () => number,
  props: Partial<TimetableProps> = {},
) => {
  const result = renderScreen({
    client: fakeClient({ getTimetable: vi.fn(async () => sessions) }),
    now,
    ...props,
  })
  await waitFor(() => expect(state()).toBe('ready'))
  return result
}

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.useRealTimers()
})

describe('Emploi du temps', () => {
  it('puts the class in progress on the field with its time and room', async () => {
    const { container } = await renderDay(wednesday, () => algiers('10:30'))

    const field = container.querySelector('.guide-field-content') as HTMLElement
    const lead = within(field)
    expect(lead.getByText('Analyse')).toBeTruthy()
    expect(lead.getByText('10:15–11:45')).toBeTruthy()
    expect(lead.getByText('Amphi A')).toBeTruthy()
    expect(lead.getByText(copy.timetable.now)).toBeTruthy()
    expect(lead.queryByText('Probabilités')).toBeNull()
  })

  it('puts the next class on the field even when it is on another day', async () => {
    const { container } = await renderDay(
      [...wednesday, named(4, 4, '08:30', '10:00', 'Architecture')],
      () => algiers('18:00'),
    )

    const field = within(container.querySelector('.guide-field-content') as HTMLElement)
    expect(field.getByText('Architecture')).toBeTruthy()
    expect(field.getByText('jeudi')).toBeTruthy()
    expect(field.getByText('08:30–10:00')).toBeTruthy()
    expect(field.getByText(copy.timetable.next)).toBeTruthy()
  })

  it('says when the week is finished without featuring a class from next week', async () => {
    const { container } = await renderDay(wednesday, () => algiers('18:00'))

    expect(screen.getByText('Plus de cours cette semaine')).toBeTruthy()
    expect(container.querySelector('.guide-field-content')?.textContent).not.toContain(
      'Algorithmique',
    )
    openList()
    expect(marked(list(container) as Element, copy.timetable.next)).toHaveLength(0)
  })

  it.each([
    ['vendredi', '2026-12-04'],
    ['samedi', '2026-12-05'],
  ])('still tints Sunday’s first class as next on a %s, while the field says the week is over', async (_, date) => {
    const { container } = await renderDay(
      [named(1, 0, '08:30', '10:00', 'Algorithmique'), named(2, 0, '10:15', '11:45', 'Analyse')],
      () => Date.parse(`${date}T10:00:00+01:00`),
    )

    expect(screen.getByText('Plus de cours cette semaine')).toBeTruthy()
    expect(container.querySelector('.guide-field-content')?.textContent).not.toContain(
      'Algorithmique',
    )
    expect(selectedTab()).toBe('dimanche')
    expect(marked(panel(), copy.timetable.next)).toHaveLength(1)
    expect(marked(panel(), copy.timetable.next)[0]).toContain('Algorithmique')
  })

  it('uses the Guide Map session list in both timetable views', async () => {
    const { container } = await renderDay(wednesday, () => algiers('10:30'))

    expect(within(panel()).getByRole('list').classList.contains('guide-session-list')).toBe(true)
    openList()
    expect(list(container)?.classList.contains('guide-session-list')).toBe(true)
  })

  it('reserves the Guide Map field during the first timetable read', async () => {
    const pending = vi.fn<TimetableClient['getTimetable']>(
      () => new Promise<TimetableSession[]>(() => undefined),
    )
    const { container } = renderScreen({ client: fakeClient({ getTimetable: pending }) })

    await waitFor(() => expect(pending).toHaveBeenCalled())
    expect(container.querySelector('.guide-skeleton-field')?.getAttribute('aria-hidden')).toBe(
      'true',
    )
  })

  it("opens on today's tab and shows only today's classes", async () => {
    await renderDay(
      [named(1, 1, '08:30', '10:00', 'Algorithmique'), named(2, 3, '10:15', '11:45', 'Analyse')],
      () => algiers('07:00'),
    )

    const tabs = within(screen.getByRole('tablist', { name: copy.timetable.days })).getAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent)).toEqual(['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam'])
    expect(selectedTab()).toBe('mercredi')
    expect(screen.getByRole('tab', { name: 'mercredi' }).getAttribute('aria-current')).toBe('date')
    expect(panel().getAttribute('aria-labelledby')).toBe(screen.getByRole('tab', { name: 'mercredi' }).id)
    expect(screen.getByRole('tab', { name: 'mercredi' }).getAttribute('aria-controls')).toBe(panel().id)
    expect(panelRows()).toHaveLength(1)
    expect(panel().textContent).toContain('Analyse')
    expect(panel().textContent).not.toContain('Algorithmique')
    expect(
      screen.getByRole('button', { name: copy.timetable.viewDay }).getAttribute('aria-pressed'),
    ).toBe('true')
  })

  it('selects the next day that has classes when today has none', async () => {
    await renderDay(
      [named(1, 1, '08:30', '10:00', 'Algorithmique'), named(2, 6, '09:00', '10:30', 'Anglais')],
      () => algiers('07:00'),
    )

    expect(selectedTab()).toBe('samedi')
    expect(panel().textContent).toContain('Anglais')
    // Today keeps its own mark, so the student can tell the open day is not today.
    expect(screen.getByRole('tab', { name: 'mercredi' }).getAttribute('aria-current')).toBe('date')
  })

  it('wraps into next week to find a day with classes', async () => {
    await renderDay([named(1, 1, '08:30', '10:00', 'Algorithmique')], () => algiers('07:00'))

    expect(selectedTab()).toBe('lundi')
  })

  it('says so on a day without classes', async () => {
    await renderDay(wednesday, () => algiers('07:00'))

    openDay('jeudi')

    expect(selectedTab()).toBe('jeudi')
    expect(panel().textContent).toContain(copy.timetable.noSession)
    expect(panelRows()).toHaveLength(0)
  })

  it('marks the class in progress and the one after it', async () => {
    await renderDay(wednesday, () => algiers('10:30'))

    const current = panelRows().filter((row) => row.getAttribute('aria-current') === 'time')
    expect(current).toHaveLength(1)
    expect(current[0]?.textContent).toContain('Analyse')
    expect(marked(panel(), copy.timetable.now)).toEqual([current[0]?.textContent])
    expect(marked(panel(), copy.timetable.next)).toHaveLength(1)
    expect(marked(panel(), copy.timetable.next)[0]).toContain('Probabilités')
  })

  it('ends a class at its end time, and starts one at its start time', async () => {
    await renderDay(
      [named(1, 3, '08:30', '10:00', 'Algorithmique'), named(2, 3, '10:00', '11:30', 'Analyse')],
      () => algiers('10:00'),
    )

    expect(marked(panel(), copy.timetable.now)).toHaveLength(1)
    expect(marked(panel(), copy.timetable.now)[0]).toContain('Analyse')
    expect(marked(panel(), copy.timetable.next)).toHaveLength(0)
  })

  it('points to the first class of the next day once today is over', async () => {
    await renderDay(
      [...wednesday, named(4, 4, '08:30', '10:00', 'Architecture')],
      () => algiers('18:00'),
    )

    expect(selectedTab()).toBe('mercredi')
    expect(marked(panel(), copy.timetable.now)).toHaveLength(0)
    expect(marked(panel(), copy.timetable.next)).toHaveLength(0)

    openDay('jeudi')

    expect(marked(panel(), copy.timetable.next)).toHaveLength(1)
    expect(marked(panel(), copy.timetable.next)[0]).toContain('Architecture')
  })

  it('leaves a time MESRS did not send as a clock unmarked, and still shows it', async () => {
    await renderDay([named(1, 3, 'Matin', 'Midi', 'Atelier')], () => algiers('10:00'))

    expect(panel().textContent).toContain('Matin')
    expect(marked(panel(), copy.timetable.now)).toHaveLength(0)
    expect(marked(panel(), copy.timetable.next)).toHaveLength(0)
  })

  it.each([
    // 23:30 UTC on Tuesday is already 00:30 on Wednesday in Algiers.
    ['2026-12-01T23:30:00Z', 'mercredi', 'Algorithmique'],
    // 22:30 UTC is still 23:30 on Tuesday there.
    ['2026-12-01T22:30:00Z', 'mardi', 'Analyse'],
  ])('reads today and now on the campus clock at %s', async (instant, day, module) => {
    await renderDay(
      [named(1, 2, '23:00', '23:59', 'Analyse'), named(2, 3, '00:00', '01:00', 'Algorithmique')],
      () => Date.parse(instant),
    )

    expect(selectedTab()).toBe(day)
    expect(marked(panel(), copy.timetable.now)).toHaveLength(1)
    expect(marked(panel(), copy.timetable.now)[0]).toContain(module)
  })

  it('moves the markers, and the day, as time passes on an open screen', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let at = algiers('09:59')
    await renderDay([...wednesday, named(4, 4, '08:30', '10:00', 'Architecture')], () => at)
    expect(marked(panel(), copy.timetable.now)[0]).toContain('Algorithmique')

    at = algiers('10:15')
    await vi.advanceTimersByTimeAsync(60_000)
    await waitFor(() => expect(marked(panel(), copy.timetable.now)[0]).toContain('Analyse'))

    at = Date.parse('2026-12-03T00:01:00+01:00')
    await vi.advanceTimersByTimeAsync(60_000)
    await waitFor(() => expect(selectedTab()).toBe('jeudi'))
  })

  it('keeps the day the student chose while time passes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let at = algiers('07:00')
    await renderDay(wednesday, () => at)
    openDay('lundi')

    at = algiers('10:30')
    await vi.advanceTimersByTimeAsync(60_000)

    expect(selectedTab()).toBe('lundi')
  })

  it('moves through the day tabs with the keyboard', async () => {
    await renderDay(wednesday, () => algiers('07:00'))
    const tabNamed = (name: string) => screen.getByRole('tab', { name })
    const press = (key: string) => fireEvent.keyDown(document.activeElement as Element, { key })

    expect(screen.getAllByRole('tab').filter((tab) => tab.tabIndex === 0)).toEqual([tabNamed('mercredi')])
    tabNamed('mercredi').focus()

    press('ArrowRight')
    expect(selectedTab()).toBe('jeudi')
    expect(document.activeElement).toBe(tabNamed('jeudi'))
    expect(tabNamed('jeudi').tabIndex).toBe(0)
    expect(tabNamed('mercredi').tabIndex).toBe(-1)

    press('ArrowLeft')
    press('ArrowLeft')
    expect(selectedTab()).toBe('mardi')

    press('End')
    expect(selectedTab()).toBe('samedi')
    press('ArrowRight')
    expect(selectedTab()).toBe('dimanche')
    press('ArrowLeft')
    expect(selectedTab()).toBe('samedi')
    press('Home')
    expect(selectedTab()).toBe('dimanche')
    expect(document.activeElement).toBe(tabNamed('dimanche'))
  })

  it('mirrors the arrow keys in Arabic', async () => {
    await renderDay(wednesday, () => algiers('07:00'), { locale: 'ar' })
    const arabic = (day: number) =>
      new Intl.DateTimeFormat('ar', { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2024, 0, 7 + day))
    screen.getByRole('tab', { name: arabic(3) }).focus()

    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowLeft' })
    expect(selectedTab()).toBe(arabic(4))
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowRight' })
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowRight' })
    expect(selectedTab()).toBe(arabic(2))
  })

  it('shows the start apart from the end, the module by its subject and colour, and the room', async () => {
    const module = { fr: 'Analyse -', ar: null }
    await renderDay([session({ day: 3, room: 'Salle 4', module })], () => algiers('07:00'))

    const row = panelRows()[0] as HTMLElement
    const time = row.querySelector('bdi[dir="ltr"]')
    expect(time?.textContent).toBe('08:00–09:30')
    expect(time?.querySelector('strong')?.textContent).toBe('08:00')
    expect(row.textContent).toContain('Analyse')
    expect(row.textContent).not.toContain('Analyse -')
    expect(row.querySelector('[aria-hidden="true"]')?.getAttribute('style')).toContain(
      moduleColour(module) as string,
    )
    expect(within(row).getByText('Salle 4')).toBeTruthy()
  })

  it('keeps the whole week in the list view, with the same rows and markers', async () => {
    const { container } = await renderDay(
      [...wednesday, named(4, 1, '08:30', '10:00', 'Architecture')],
      () => algiers('10:30'),
    )

    openList()

    expect(screen.queryByRole('tablist')).toBeNull()
    expect(screen.queryByRole('tabpanel')).toBeNull()
    const rows = lineTexts(list(container))
    expect(rows).toHaveLength(4)
    expect(rows[0]).toContain('lundi')
    expect(rows[0]).toContain('Architecture')
    expect(rows[1]).toContain('Algorithmique')
    expect(list(container)?.querySelectorAll('bdi[dir="ltr"] strong')).toHaveLength(4)
    expect(marked(list(container) as Element, copy.timetable.now)[0]).toContain('Analyse')
    expect(marked(list(container) as Element, copy.timetable.next)[0]).toContain('Probabilités')
    expect(
      screen.getByRole('button', { name: copy.timetable.viewList }).getAttribute('aria-pressed'),
    ).toBe('true')
  })

  it('orders the sessions of a day by their start time, in both views', async () => {
    const { container } = await renderDay(
      [named(2, 1, '10:00', '11:30', 'Analyse'), named(1, 1, '08:00', '09:30', 'Algorithmique')],
      () => algiers('07:00'),
    )

    expect(panelRows()[0]?.textContent).toContain('Algorithmique')
    openList()
    expect(lineTexts(list(container))[0]).toContain('Algorithmique')
  })

  it('keeps a session whose day was not published visible, rather than dropping it', async () => {
    const { container } = renderScreen({
      client: fakeClient({
        getTimetable: vi.fn(async () => [
          session({ id: 1, day: null, module: { fr: 'Anglais', ar: null } }),
        ]),
      }),
    })

    await waitFor(() => expect(state()).toBe('ready'))
    fireEvent.click(screen.getByRole('button', { name: copy.timetable.viewList }))

    expect(lineTexts(list(container))[0]).toContain('Anglais')
    expect(lineTexts(list(container))[0]).toContain(copy.timetable.dayUnknown)
  })

  it('names the missing timetable and offers no retry when MESRS published nothing', async () => {
    renderScreen({ client: fakeClient({ getTimetable: vi.fn(async () => []) }) })

    await waitFor(() => expect(state()).toBe('empty'))
    expect(screen.getByText(copy.timetable.empty)).toBeTruthy()
    expect(screen.queryByRole('button', { name: copy.state.retry })).toBeNull()
  })

  it('shows a skeleton in the shape of the week while the timetable is in flight', async () => {
    const pending = vi.fn<TimetableClient['getTimetable']>(
      () => new Promise<TimetableSession[]>(() => undefined),
    )
    const { container } = renderScreen({ client: fakeClient({ getTimetable: pending }) })

    // The boot frame paints first; the screen's own skeleton follows once its read is in flight.
    await waitFor(() => expect(pending).toHaveBeenCalled())
    expect(state()).toBe('loading')
    expect(container.querySelectorAll('li[data-placeholder]').length).toBe(7)
    expect(screen.queryByText(copy.state.loading)).toBeNull()
  })

  it('names a plain cause and reads again when the student asks', async () => {
    const getTimetable = vi
      .fn<TimetableClient['getTimetable']>()
      .mockRejectedValueOnce(new Error('503 from upstream'))
      .mockResolvedValueOnce([session()])
    renderScreen({ client: fakeClient({ getTimetable }) })

    await waitFor(() => expect(state()).toBe('error'))
    expect(screen.getByRole('alert').textContent).toBe(copy.timetable.errorDetail)
    expect(screen.getByRole('main').textContent).not.toContain('503')

    fireEvent.click(screen.getByRole('button', { name: copy.state.retry }))

    await waitFor(() => expect(state()).toBe('ready'))
    expect(getTimetable).toHaveBeenCalledTimes(2)
  })

  it('shows the dated banner when the timetable is cached, and keeps it usable', async () => {
    let online = true
    renderScreen({
      isOnline: () => online,
      now: () => Date.UTC(2026, 9, 28),
    })
    await waitFor(() => expect(state()).toBe('ready'))

    online = false
    fireEvent(window, new Event('offline'))

    await waitFor(() => expect(state()).toBe('cached'))
    const banner = screen.getByRole('status').textContent ?? ''
    expect(banner).toContain(messages.fr.banner.offline.split('{{')[0] as string)
    expect(panel().textContent).toContain('Algorithmique')
  })

  it('stays Cached when a refetch over cached data fails', async () => {
    const getTimetable = vi
      .fn<TimetableClient['getTimetable']>()
      .mockResolvedValueOnce([session()])
      .mockRejectedValue(new Error('503 from upstream'))
    renderScreen({ client: fakeClient({ getTimetable }) })
    await waitFor(() => expect(state()).toBe('ready'))

    fireEvent(window, new Event('focus'))

    await waitFor(() => expect(state()).toBe('cached'))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('main').textContent).toContain('Algorithmique')
  })

  it('reopens offline from the persisted copy when every read, year reads included, fails', async () => {
    const store = memoryStorage()
    const first = createWebQueryCache({ store })
    renderScreen({ cache: first, client: liveClient(fakeClient()) })
    await waitFor(() => expect(state()).toBe('ready'))
    await first.flush()
    cleanup()

    const down = async (): Promise<never> => {
      throw new Error('network')
    }
    const offline = liveClient(
      fakeClient({ getEnrollments: down, getCurrentYear: down, getTimetable: down }),
    )
    renderScreen({
      cache: createWebQueryCache({ store }),
      client: offline,
      isOnline: () => false,
      now: () => Date.now() + 2 * 24 * 60 * 60 * 1000,
    })

    await waitFor(() => expect(state()).toBe('cached'))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(panel().textContent).toContain('Algorithmique')
    expect(screen.getByRole('status').textContent).toMatch(/\d/)
  })

  it('reads a past year like any other, with the picker naming it and no read-only wording', async () => {
    const storage = memoryStorage(
      new Map([
        [
          YEAR_SELECTION_STORAGE_KEY,
          JSON.stringify({ uuid: UUID, diaId: 11, yearCode: PREVIOUS }),
        ],
      ]),
    )
    const getTimetable = vi.fn(async (diaId: number) =>
      diaId === 11
        ? [session({ id: 9, day: 2, module: { fr: 'Béton armé', ar: null } })]
        : [session()],
    )
    const { container } = renderScreen({ client: fakeClient({ getTimetable }) }, storage)

    await waitFor(() => expect(state()).toBe('ready'))
    expect(container.querySelector('[data-gate]')).toBeNull()
    const trigger = screen.getByRole('button', { name: copy.yearSelector.label })
    expect(trigger.textContent).toContain(PREVIOUS)
    expect(container.textContent).not.toContain('Lecture seule')
    expect(getTimetable).toHaveBeenCalledWith(11)
    expect(container.textContent).toContain('Béton armé')

    fireEvent.click(trigger)
    fireEvent.click(screen.getAllByRole('option')[0] as HTMLElement)

    await waitFor(() => expect(getTimetable).toHaveBeenCalledWith(12))
    await waitFor(() => expect(container.textContent).toContain('Algorithmique'))
    await expect(
      createYearSelectionStore({ store: storage }).read(UUID),
    ).resolves.toEqual({ uuid: UUID, diaId: 12, yearCode: CURRENT })
  })

  it('dims what was on screen and marks the region busy while another year loads', async () => {
    const release: Array<(rows: TimetableSession[]) => void> = []
    const getTimetable = vi.fn(
      (diaId: number) =>
        diaId === 11
          ? new Promise<TimetableSession[]>((resolve) => release.push(resolve))
          : Promise.resolve([session()]),
    )
    const { container } = renderScreen({ client: fakeClient({ getTimetable }) })
    await waitFor(() => expect(state()).toBe('ready'))
    const region = () => container.querySelector('.data-region') as HTMLElement
    expect(region().getAttribute('aria-busy')).toBe('false')

    fireEvent.click(screen.getByRole('button', { name: copy.yearSelector.label }))
    fireEvent.click(screen.getAllByRole('option')[1] as HTMLElement)

    await waitFor(() => expect(region().getAttribute('aria-busy')).toBe('true'))
    const body = () => region().querySelector('.data-region-body') as HTMLElement
    expect(body().hasAttribute('data-holding')).toBe(true)
    expect(body().hasAttribute('inert')).toBe(true)
    expect(container.querySelector('.data-region-spinner')).toBeTruthy()
    // The held content is the previous year's, dimmed; the picker already names the new year.
    expect(region().textContent).toContain('Algorithmique')
    expect(screen.getByRole('button', { name: copy.yearSelector.label }).textContent).toContain(PREVIOUS)

    release[0]?.([session({ id: 9, day: 2, module: { fr: 'Béton armé', ar: null } })])

    await waitFor(() => expect(region().getAttribute('aria-busy')).toBe('false'))
    expect(body().hasAttribute('inert')).toBe(false)
    expect(container.querySelector('.data-region-spinner')).toBeNull()
    expect(region().textContent).toContain('Béton armé')
  })

  it('hides the view tabs, the export and the weekday strip when the year has no sessions', async () => {
    const { container } = renderScreen({
      client: fakeClient({ getTimetable: vi.fn(async () => []) }),
    })

    await waitFor(() => expect(state()).toBe('empty'))
    expect(screen.getByText(copy.timetable.empty)).toBeTruthy()
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(screen.queryByRole('button', { name: copy.timetable.viewDay })).toBeNull()
    expect(screen.queryByRole('button', { name: copy.timetable.viewList })).toBeNull()
    expect(container.querySelector('[data-action="export-ics"]')).toBeNull()
    expect(screen.queryByText(copy.timetable.noSession)).toBeNull()
  })

  it('keeps "No class" on a free day of a real timetable', async () => {
    renderScreen({
      client: fakeClient({ getTimetable: vi.fn(async () => [session({ day: 2 })]) }),
    })

    await waitFor(() => expect(screen.queryByRole('tablist')).toBeTruthy())
    fireEvent.click(screen.getAllByRole('tab')[5] as HTMLElement)
    expect(screen.getByText(copy.timetable.noSession)).toBeTruthy()
  })

  it('marks nothing as now or next on a past year', async () => {
    const storage = memoryStorage(
      new Map([
        [YEAR_SELECTION_STORAGE_KEY, JSON.stringify({ uuid: UUID, diaId: 11, yearCode: PREVIOUS })],
      ]),
    )
    renderScreen(
      { client: fakeClient({ getTimetable: vi.fn(async () => wednesday) }), now: () => algiers('10:30') },
      storage,
    )
    await waitFor(() => expect(screen.queryByRole('tabpanel')).toBeTruthy())

    expect(selectedTab()).toBe('mercredi')
    expect(marked(panel(), copy.timetable.now)).toHaveLength(0)
    expect(marked(panel(), copy.timetable.next)).toHaveLength(0)
    expect(panel().querySelector('[aria-current="time"]')).toBeNull()
  })

  it('shows the no-enrollment gate and reads no timetable at all', async () => {
    const { client, container } = renderScreen({
      client: fakeClient({ getEnrollments: vi.fn(async () => []) }),
    })

    await waitFor(() => expect(state()).toBe('gated'))
    expect(container.querySelector('[data-gate="no-enrollment"]')?.textContent).toContain(CURRENT)
    expect(screen.getByRole('link', { name: copy.gates.noEnrollmentAction }).getAttribute('href')).toBe(
      '/fr/inscriptions',
    )
    expect(client.getTimetable).not.toHaveBeenCalled()
  })

  it('sends a student with no session to sign in rather than showing a timetable', async () => {
    const { onLeave, container } = renderScreen({
      client: fakeClient({ restore: vi.fn(async () => null) }),
    })

    await waitFor(() => expect(onLeave).toHaveBeenCalledWith('/fr/connexion'))
    // The Loading heading is the page title; no session of the timetable ever renders.
    expect(container.querySelector('[data-session-id]')).toBeNull()
    expect(container.querySelector('[data-year-bar]')).toBeNull()
  })

  it('renders in Arabic with Latin times isolated, and in English', async () => {
    const { container } = renderScreen({ locale: 'ar', client: fakeClient() })

    await waitFor(() => expect(state()).toBe('ready'))
    expect(screen.getByRole('heading', { name: messages.ar.timetable.title })).toBeTruthy()
    const isolated = [...container.querySelectorAll('bdi[dir="ltr"]')].map(
      (node) => node.textContent,
    )
    expect(isolated).toContain('08:00–09:30')
    expect(container.textContent).toContain('الخوارزميات')
    cleanup()

    renderScreen({ locale: 'en', client: fakeClient() })
    await waitFor(() => expect(state()).toBe('ready'))
    expect(screen.getByRole('heading', { name: messages.en.timetable.title })).toBeTruthy()
    for (const locale of LOCALES) {
      expect(messages[locale].timetable.title.length).toBeGreaterThan(0)
    }
  })
})
