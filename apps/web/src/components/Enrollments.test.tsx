/** @vitest-environment happy-dom */
import {
  asAcademicYearId,
  asEnrollmentId,
  asEnrollmentUuid,
  asStudentUuid,
  type AcademicYear,
  type Enrollment,
  type Group,
  type SessionIdentity,
} from '@progres/client'
import { LOCALES, interpolate, messages } from '@progres/i18n'
import {
  createYearSelectionStore,
  YEAR_SELECTION_STORAGE_KEY,
  type KeyValueStore,
} from '@progres/hooks'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Enrollments, type EnrollmentsClient, type EnrollmentsProps } from './Enrollments'

const UUID = asStudentUuid('3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a')
const CURRENT = '2026-2027'

const identity: SessionIdentity = {
  uuid: UUID,
  individualId: 1,
  establishmentId: 2,
  userId: 3,
  userName: 'Student',
  expiresAt: null,
}

/** The enrollment rows as the client normalises them: the field is the filière. */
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
const previous = enrollment(11, '2025-2026', 'Génie civil')

const group = (id: number, name: string, section: string): Group => ({
  id,
  name,
  section,
  period: null,
})

const groupsByEnrollment: Record<number, Group[]> = {
  12: [group(1, 'Groupe A', 'Section 1')],
  11: [group(2, 'Groupe B', 'Section 3')],
}

const fakeClient = (overrides: Partial<EnrollmentsClient> = {}): EnrollmentsClient => ({
  restore: vi.fn(async () => identity),
  getEnrollments: vi.fn(async () => [current, previous]),
  getGroups: vi.fn(async (diaId: number) => groupsByEnrollment[diaId] ?? []),
  getCurrentYear: vi.fn(
    async (): Promise<AcademicYear | null> => ({ id: asAcademicYearId(4), code: CURRENT }),
  ),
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

const copy = messages.fr

const renderScreen = (
  props: Partial<EnrollmentsProps> = {},
  storage: KeyValueStore = memoryStorage(),
) => {
  const onLeave = vi.fn()
  const client = props.client ?? fakeClient()
  const result = render(
    <Enrollments
      locale="fr"
      client={client}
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

const rows = () => [...screen.getByRole('main').querySelectorAll('li[data-dia-id]')]

const rowYear = (row: Element | undefined) => row?.getAttribute('data-year-code')

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('Mes inscriptions', () => {
  it('lists the current year first, then the past years with their own group and section', async () => {
    const { client } = renderScreen()

    await waitFor(() => expect(state()).toBe('ready'))
    expect(rows().map(rowYear)).toEqual([CURRENT, '2025-2026'])
    expect(screen.getByRole('heading', { name: copy.enrollments.title })).toBeTruthy()
    expect(screen.getByText('Groupe A Section 1')).toBeTruthy()
    expect(screen.getByText('Groupe B Section 3')).toBeTruthy()
    expect(screen.queryByText(copy.enrollments.group)).toBeNull()
    expect(screen.queryByText(copy.enrollments.section)).toBeNull()
    expect(client.getGroups).toHaveBeenCalledTimes(2)
    expect(client.getGroups).toHaveBeenCalledWith(12)
    expect(client.getGroups).toHaveBeenCalledWith(11)
  })

  it('shows prefixed and bare group values once and omits fields without values', async () => {
    const getGroups = vi.fn(async (id: number) =>
      id === 12
        ? [group(1, 'Groupe A', 'Section 1'), group(2, 'B', '   ')]
        : [{ ...group(3, '', '3'), name: null }],
    )
    renderScreen({ client: fakeClient({ getGroups }) })

    expect(await screen.findByText('Groupe A Section 1')).toBeTruthy()
    expect(screen.getByText('Groupe B')).toBeTruthy()
    expect(screen.getByText('Section 3')).toBeTruthy()
    expect(screen.queryByText('Groupe')).toBeNull()
    expect(screen.queryByText('Section')).toBeNull()
  })

  it('shows a skeleton while the enrollments are in flight, and no spinner text', async () => {
    const pending = vi.fn<EnrollmentsClient['getEnrollments']>(
      () => new Promise<Enrollment[]>(() => undefined),
    )
    renderScreen({ client: fakeClient({ getEnrollments: pending }) })

    // The boot frame paints first; the screen's own skeleton follows once its read is in flight.
    await waitFor(() => expect(pending).toHaveBeenCalled())
    expect(state()).toBe('loading')
    expect(screen.getByRole('main').querySelectorAll('li[data-placeholder]').length).toBe(2)
    expect(screen.queryByText(copy.state.loading)).toBeNull()
  })

  it('says there is no enrollment at all, and offers no retry', async () => {
    renderScreen({ client: fakeClient({ getEnrollments: vi.fn(async () => []) }) })

    await waitFor(() => expect(state()).toBe('empty'))
    expect(screen.getByText(copy.enrollments.empty)).toBeTruthy()
    expect(screen.queryByRole('button', { name: copy.state.retry })).toBeNull()
  })

  it('names a plain cause and reads again when the student asks', async () => {
    const getEnrollments = vi
      .fn<EnrollmentsClient['getEnrollments']>()
      .mockRejectedValueOnce(new Error('503 from upstream'))
      .mockResolvedValueOnce([current])
    renderScreen({ client: fakeClient({ getEnrollments }) })

    await waitFor(() => expect(state()).toBe('error'))
    expect(screen.getByRole('alert').textContent).toBe(copy.state.error)
    expect(screen.getByRole('main').textContent).not.toContain('503')

    fireEvent.click(screen.getByRole('button', { name: copy.state.retry }))

    await waitFor(() => expect(state()).toBe('ready'))
    expect(getEnrollments).toHaveBeenCalledTimes(2)
  })

  it('switches the year to the enrollment the student picks', async () => {
    const storage = memoryStorage()
    const { container } = renderScreen({}, storage)
    await waitFor(() => expect(state()).toBe('ready'))

    const olderRow = rows()[1] as HTMLElement
    fireEvent.click(
      within(olderRow).getByRole('button', { name: copy.enrollments.select }),
    )

    await waitFor(() => expect(olderRow.getAttribute('aria-current')).toBe('true'))
    expect(rows()[0]?.getAttribute('aria-current')).toBe('false')
    expect(container.querySelector('[aria-haspopup="listbox"]')?.textContent).toContain('2025-2026')
    await expect(
      createYearSelectionStore({ store: storage }).read(UUID),
    ).resolves.toEqual({ uuid: UUID, diaId: 11, yearCode: '2025-2026' })
  })

  it('reads the same year back after a reload', async () => {
    const storage = memoryStorage()
    renderScreen({}, storage)
    await waitFor(() => expect(state()).toBe('ready'))
    fireEvent.click(screen.getAllByRole('button', { name: copy.enrollments.select })[0] as HTMLElement)
    await waitFor(() =>
      expect(storage.entries.get(YEAR_SELECTION_STORAGE_KEY)).toContain('"diaId":11'),
    )
    cleanup()

    const { container } = renderScreen({}, storage)

    await waitFor(() => expect(state()).toBe('ready'))
    expect(container.querySelector('[aria-haspopup="listbox"]')?.textContent).toContain('2025-2026')
    expect(rows()[1]?.getAttribute('aria-current')).toBe('true')
    expect(rows()[0]?.getAttribute('aria-current')).toBe('false')
  })

  it('keeps the rows usable under an offline banner when the connection drops', async () => {
    let online = true
    renderScreen({ isOnline: () => online })
    await waitFor(() => expect(state()).toBe('ready'))

    online = false
    fireEvent(window, new Event('offline'))

    await waitFor(() => expect(state()).toBe('cached'))
    const banner = screen.getByRole('status').textContent ?? ''
    expect(banner).toContain(messages.fr.banner.offline.split('{{')[0] as string)
    expect(rows().map(rowYear)).toEqual([CURRENT, '2025-2026'])
  })

  it('keeps the screen when one enrollment’s group cannot be read', async () => {
    const getGroups = vi.fn(async (diaId: number) => {
      if (diaId === 11) throw new Error('upstream')
      return groupsByEnrollment[diaId] ?? []
    })
    renderScreen({ client: fakeClient({ getGroups }) })

    await waitFor(() => expect(state()).toBe('ready'))
    expect(screen.getByText('Groupe A Section 1')).toBeTruthy()
    expect(screen.getByText(copy.enrollments.groupMissing)).toBeTruthy()
  })

  it('sends a student with no session to sign in rather than showing enrollments', async () => {
    const { onLeave, container } = renderScreen({
      client: fakeClient({ restore: vi.fn(async () => null) }),
    })

    await waitFor(() => expect(onLeave).toHaveBeenCalledWith('/fr/connexion'))
    // The Loading heading is the page title; no enrollment row ever renders.
    expect(container.querySelector('ol')).toBeNull()
    expect(container.querySelector('[data-year-bar]')).toBeNull()
  })

  it('shows a fixed label instead of a picker for a student with one enrollment', async () => {
    const { container } = renderScreen({
      client: fakeClient({ getEnrollments: vi.fn(async () => [current]) }),
    })

    await waitFor(() => expect(state()).toBe('ready'))
    expect(container.querySelector('select')).toBeNull()
    expect(container.querySelector('[data-fixed="true"]')?.textContent).toContain(CURRENT)
  })

  it('renders in Arabic, French and English', async () => {
    for (const locale of LOCALES) {
      renderScreen({ locale })
      await waitFor(() =>
        expect(
          screen.getByRole('heading', { name: messages[locale].enrollments.title }),
        ).toBeTruthy(),
      )
      cleanup()
    }
  })
})

describe('Mes inscriptions in the Guide Map', () => {
  const main = () => screen.getByRole('main')
  const field = () => main().querySelector('.enrollments-current.guide-field-content')
  const display = () => field()?.querySelector('p.guide-display')?.textContent
  const ready = () => waitFor(() => expect(state()).toBe('ready'))
  const yearResult = (code: string) => async (): Promise<AcademicYear> => ({
    id: asAcademicYearId(5),
    code,
  })

  it('sets the current enrollment on the field, whichever year is being read', async () => {
    renderScreen()
    await ready()

    expect(display()).toBe('Informatique')
    expect(field()?.textContent).toContain(`${CURRENT} · Licence 2`)

    fireEvent.click(within(rows()[1] as HTMLElement).getByRole('button'))
    await waitFor(() => expect(rows()[1]?.getAttribute('aria-current')).toBe('true'))
    expect(display()).toBe('Informatique')
  })

  it('says so when no enrollment belongs to the current year', async () => {
    renderScreen({ client: fakeClient({ getCurrentYear: vi.fn(yearResult('2027-2028')) }) })
    await ready()

    expect(display()).toBe(interpolate(copy.gates.noEnrollment, { year: '2027-2028' }))
  })

  it('shows the latest enrollment when the current year is not published', async () => {
    renderScreen({ client: fakeClient({ getCurrentYear: vi.fn(async () => null) }) })
    await ready()

    expect(display()).toBe('Informatique')
    expect(field()?.textContent).toContain(CURRENT)
  })

  it('lays the enrollments on a sheet of ruled rows, the cached banner above', async () => {
    renderScreen()
    await ready()
    expect(main().querySelectorAll('ol.guide-sheet.guide-ruled > li')).toHaveLength(2)

    fireEvent(window, new Event('offline'))
    await waitFor(() => expect(state()).toBe('cached'))
    expect(screen.getByRole('status').classList.contains('guide-cached')).toBe(true)
  })
})
