/** @vitest-environment happy-dom */
import type { Accommodation } from '@progres/client'
import { LOCALES, interpolate, messages } from '@progres/i18n'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createWebQueryCache } from '../session/queryCache'
import { forYear } from '@progres/hooks/selection'
import {
  Hebergement,
  HEBERGEMENT_STATES,
  type HebergementClient,
  type HebergementProps,
} from './Hebergement'
import { CURRENT, fakeAcademic, memoryStorage } from './screens.fixtures'

const copy = messages.fr.hebergement
const common = messages.fr.state

const record: Accommodation = {
  year: CURRENT,
  provider: 'ONOU',
  residence: 'Résidence A',
  pavilion: 'Pavillon B',
}

const fakeClient = (overrides: Partial<HebergementClient> = {}): HebergementClient => ({
  ...fakeAcademic(),
  listAccommodationRequests: vi.fn(async () => [record]),
  ...overrides,
})

const renderHebergement = (props: Partial<HebergementProps> = {}) => {
  const client = props.client ?? fakeClient()
  const result = render(
    <Hebergement
      locale="fr"
      client={client}
      isOnline={() => true}
      now={() => Date.now()}
      cache={props.cache ?? createWebQueryCache({ store: memoryStorage() })}
      {...props}
    />,
  )
  return { ...result, client }
}

const state = () => screen.getByRole('main').getAttribute('data-state')
const reached = (kind: string) => waitFor(() => expect(state()).toBe(kind))

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('Hébergement', () => {
  it('declares its states and shows the record with its labels', async () => {
    renderHebergement()
    await reached('ready')

    expect(screen.getByRole('main').getAttribute('data-states')).toBe(
      HEBERGEMENT_STATES.join(' '),
    )
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(copy.title)
    expect(screen.getByText(copy.year)).toBeTruthy()
    expect(screen.getByText(CURRENT, { selector: 'dd' })).toBeTruthy()
    expect(screen.getByText(copy.provider)).toBeTruthy()
    expect(screen.getByText('ONOU')).toBeTruthy()
    expect(screen.getByText(copy.residence)).toBeTruthy()
    expect(screen.getByText('Résidence A')).toBeTruthy()
    expect(screen.getByText(copy.pavilion)).toBeTruthy()
    expect(screen.getByText('Pavillon B')).toBeTruthy()
  })

  it('offers no renewal or other action: the screen is read-only', async () => {
    renderHebergement()
    await reached('ready')

    // The year picker is the only control; the record itself offers nothing to press.
    expect(
      screen.queryAllByRole('button').filter((b) => b.getAttribute('aria-haspopup') !== 'listbox'),
    ).toHaveLength(0)
    expect(screen.queryAllByRole('link')).toHaveLength(0)
  })

  it('shows only the selected year’s entries, and keeps one with no year', async () => {
    const earlier: Accommodation = { ...record, year: '2025-2026', residence: 'Résidence ancienne' }
    const undated: Accommodation = { ...record, year: null, residence: 'Résidence sans année' }
    renderHebergement({
      client: fakeClient({
        listAccommodationRequests: vi.fn(async () => [record, earlier, undated]),
      }),
    })
    await reached('ready')

    expect(screen.getByText('Résidence A')).toBeTruthy()
    expect(screen.getByText('Résidence sans année')).toBeTruthy()
    expect(screen.queryByText('Résidence ancienne')).toBeNull()
  })

  it('matches a year written with a slash or a dash', () => {
    const rows = [
      { ...record, year: '2025/2026' },
      { ...record, year: '2026/2027' },
    ]
    expect(forYear(rows, '2025-2026')).toEqual([rows[0]])
    expect(forYear(rows, null)).toEqual(rows)
  })

  it('reads null and [] as the same Empty, and offers no retry', async () => {
    renderHebergement({ client: fakeClient({ listAccommodationRequests: vi.fn(async () => []) }) })

    await reached('empty')
    expect(screen.getByText(copy.empty)).toBeTruthy()
    expect(screen.queryByRole('button', { name: common.retry })).toBeNull()
  })

  it('shows a missing pavilion as not provided rather than an empty label', async () => {
    renderHebergement({
      client: fakeClient({
        listAccommodationRequests: vi.fn(async () => [{ ...record, pavilion: null }]),
      }),
    })

    await reached('ready')
    expect(screen.getByText(copy.notProvided)).toBeTruthy()
  })

  it('names a plain cause and reads again when the student asks', async () => {
    const listAccommodationRequests = vi
      .fn<HebergementClient['listAccommodationRequests']>()
      .mockRejectedValueOnce(new Error('500 upstream'))
      .mockResolvedValueOnce([record])
    renderHebergement({ client: fakeClient({ listAccommodationRequests }) })

    await reached('error')
    expect(screen.getByRole('alert').textContent).toBe(common.error)
    expect(screen.getByRole('main').textContent).not.toContain('500')

    fireEvent.click(screen.getByRole('button', { name: common.retry }))

    await reached('ready')
    expect(listAccommodationRequests).toHaveBeenCalledTimes(2)
  })

  it('gates a student with no enrollment and reads no accommodation', async () => {
    const client = fakeClient({ getEnrollments: vi.fn(async () => []) })
    renderHebergement({ client })

    await reached('gated')
    expect(screen.getByText(interpolate(messages.fr.gates.noEnrollment, { year: CURRENT }))).toBeTruthy()
    expect(client.listAccommodationRequests).not.toHaveBeenCalled()
  })

  it('renders its title in Arabic, French and English', async () => {
    for (const locale of LOCALES) {
      renderHebergement({ locale })
      await waitFor(() =>
        expect(
          screen.getByRole('heading', { name: messages[locale].hebergement.title }),
        ).toBeTruthy(),
      )
      cleanup()
    }
  })
})

describe('Hébergement in the Guide Map', () => {
  const main = () => screen.getByRole('main')
  const field = () => main().querySelector('.hebergement-standing.guide-field-content.guide-display')

  it('says on the field that the year has a record, and nothing MESRS did not answer', async () => {
    renderHebergement()
    await reached('ready')

    expect(field()?.textContent).toBe(copy.onRecord)
  })

  it('claims no record when the list holds only another year', async () => {
    renderHebergement({
      client: fakeClient({
        listAccommodationRequests: vi.fn(async () => [{ ...record, year: '2019-2020' }]),
      }),
    })
    await reached('empty')

    expect(field()).toBeNull()
    expect(screen.getByText(copy.empty)).toBeTruthy()
  })

  it('lays each record on its own sheet of ruled rows', async () => {
    renderHebergement()
    await reached('ready')

    expect(main().querySelectorAll('li.guide-sheet > dl.guide-ruled > div')).toHaveLength(4)
  })

  it('shows Cached through the shared Guide Map banner', async () => {
    renderHebergement()
    await reached('ready')
    fireEvent(window, new Event('offline'))
    await reached('cached')

    expect(screen.getByRole('status').classList.contains('guide-cached')).toBe(true)
    expect(field()).not.toBeNull()
  })
})
