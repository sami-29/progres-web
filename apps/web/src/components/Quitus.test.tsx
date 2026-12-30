/** @vitest-environment happy-dom */
import type { Discharge } from '@progres/client'
import { LOCALES, interpolate, messages } from '@progres/i18n'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createWebQueryCache } from '../session/queryCache'
import { Quitus, QUITUS_STATES, type QuitusClient, type QuitusProps } from './Quitus'
import { CURRENT, fakeAcademic, memoryStorage } from './screens.fixtures'

const copy = messages.fr.discharge
const common = messages.fr.state

const discharge = (overrides: Partial<Discharge> = {}): Discharge => ({
  department: { status: 'cleared', rejectionReason: null },
  faculty: { status: 'blocked', rejectionReason: 'Dossier incomplet' },
  library: { status: 'unknown', rejectionReason: null },
  residence: { status: 'cleared', rejectionReason: null },
  scholarship: { status: 'unknown', rejectionReason: null },
  ...overrides,
})

const fakeClient = (overrides: Partial<QuitusClient> = {}): QuitusClient => ({
  ...fakeAcademic(),
  getDischarge: vi.fn(async () => discharge()),
  ...overrides,
})

const renderQuitus = (props: Partial<QuitusProps> = {}) => {
  const onPrint = vi.fn()
  const client = props.client ?? fakeClient()
  const result = render(
    <Quitus
      locale="fr"
      client={client}
      isOnline={() => true}
      now={() => Date.now()}
      onPrint={onPrint}
      cache={props.cache ?? createWebQueryCache({ store: memoryStorage() })}
      {...props}
    />,
  )
  return { ...result, client, onPrint }
}

const state = () => screen.getByRole('main').getAttribute('data-state')
const reached = (kind: string) => waitFor(() => expect(state()).toBe(kind))

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('Quitus', () => {
  it('declares its states and shows the five statuses and each rejection reason', async () => {
    renderQuitus()
    await reached('ready')

    expect(screen.getByRole('main').getAttribute('data-states')).toBe(QUITUS_STATES.join(' '))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(copy.title)
    for (const level of [
      copy.department,
      copy.faculty,
      copy.library,
      copy.residence,
      copy.scholarship,
    ]) {
      expect(screen.getByText(level)).toBeTruthy()
    }
    // A cleared level is the ordinary case: no chip, only a status for assistive technology.
    // Anything else (refused, not on record) carries one visible chip.
    const rows = [...screen.getByRole('main').querySelectorAll('li[data-level]')]
    expect(rows).toHaveLength(5)
    const cleared = rows.filter((row) => row.getAttribute('data-status') === 'cleared')
    expect(cleared).toHaveLength(2)
    for (const row of cleared) {
      expect(row.querySelector('[data-chip]')).toBeNull()
      expect(row.querySelector('.sr-only')?.textContent).toContain(copy.cleared)
    }
    expect(screen.queryByText(copy.cleared)).toBeNull()
    expect(screen.getByText(copy.blocked).hasAttribute('data-chip')).toBe(true)
    const unknown = screen.getAllByText(copy.unknown)
    expect(unknown).toHaveLength(2)
    expect(unknown.every((chip) => chip.hasAttribute('data-chip'))).toBe(true)
    expect(screen.getByText(copy.reason)).toBeTruthy()
    expect(screen.getByText('Dossier incomplet')).toBeTruthy()
  })

  it('reads null and an empty array as the same Empty, with no retry', async () => {
    renderQuitus({ client: fakeClient({ getDischarge: vi.fn(async () => null) }) })

    await reached('empty')
    expect(screen.getByText(copy.empty)).toBeTruthy()
    expect(screen.queryByRole('button', { name: common.retry })).toBeNull()
  })

  it('names a plain cause, never the upstream body, and reads again on request', async () => {
    const getDischarge = vi
      .fn<QuitusClient['getDischarge']>()
      .mockRejectedValueOnce(new Error('403 forbidden upstream'))
      .mockResolvedValueOnce(discharge())
    renderQuitus({ client: fakeClient({ getDischarge }) })

    await reached('error')
    expect(screen.getByRole('alert').textContent).toBe(common.error)
    expect(screen.getByRole('main').textContent).not.toContain('403')

    fireEvent.click(screen.getByRole('button', { name: common.retry }))

    await reached('ready')
    expect(getDischarge).toHaveBeenCalledTimes(2)
  })

  it('prints from the browser once the certificate is on screen', async () => {
    const { onPrint } = renderQuitus()
    expect(screen.queryByRole('button', { name: copy.print })).toBeNull()

    await reached('ready')
    fireEvent.click(screen.getByRole('button', { name: copy.print }))

    expect(onPrint).toHaveBeenCalledTimes(1)
  })

  it('gates a student with no enrollment and reads no discharge', async () => {
    const client = fakeClient({ getEnrollments: vi.fn(async () => []) })
    renderQuitus({ client })

    await reached('gated')
    expect(screen.getByText(interpolate(messages.fr.gates.noEnrollment, { year: CURRENT }))).toBeTruthy()
    expect(client.getDischarge).not.toHaveBeenCalled()
  })

  it('renders its title in Arabic, French and English', async () => {
    for (const locale of LOCALES) {
      renderQuitus({ locale })
      await waitFor(() =>
        expect(screen.getByRole('heading', { name: messages[locale].discharge.title })).toBeTruthy(),
      )
      cleanup()
    }
  })
})

describe('Quitus in the Guide Map', () => {
  const main = () => screen.getByRole('main')
  const standing = () => main().querySelector('.quitus-standing.guide-field-content.guide-display')
  const answering = (value: Discharge) => fakeClient({ getDischarge: vi.fn(async () => value) })
  const all = (status: 'cleared' | 'unknown') =>
    discharge({
      faculty: { status, rejectionReason: null },
      department: { status: 'cleared', rejectionReason: null },
      library: { status: 'cleared', rejectionReason: null },
      residence: { status: 'cleared', rejectionReason: null },
      scholarship: { status: 'cleared', rejectionReason: null },
    })

  it.each([
    ['a refused level', discharge(), `${copy.title} ${copy.blocked}`],
    ['every level cleared', all('cleared'), copy.cleared],
    ['a level not on record', all('unknown'), `${copy.title} ${copy.unknown}`],
  ])('sets the overall status on the field: %s', async (_, value, expected) => {
    renderQuitus({ client: answering(value) })
    await reached('ready')

    expect(standing()?.textContent).toBe(expected)
  })

  it('lays the levels on a sheet of ruled rows, coral only on a refused pill', async () => {
    renderQuitus()
    await reached('ready')

    expect(main().querySelectorAll('ul.guide-sheet.guide-ruled > li')).toHaveLength(5)
    const chips = [...main().querySelectorAll('[data-chip].guide-capsule')]
    expect(chips.map((chip) => chip.getAttribute('data-tone'))).toEqual(['fail', null, null])
  })

  it('shows Cached through the shared Guide Map banner', async () => {
    renderQuitus()
    await reached('ready')
    fireEvent(window, new Event('offline'))
    await reached('cached')

    expect(screen.getByRole('status').classList.contains('guide-cached')).toBe(true)
    expect(standing()).not.toBeNull()
  })
})
