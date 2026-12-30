/** @vitest-environment happy-dom */
import type { AnnualReport, PeriodReport } from '@progres/client'
import { LOCALES, interpolate, messages } from '@progres/i18n'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createWebQueryCache } from '../session/queryCache'
import { Releve, RELEVE_STATES, type ReleveClient, type ReleveProps } from './Releve'
import {
  CURRENT,
  UUID,
  annualReport,
  fakeAcademic,
  identity,
  memoryStorage,
  periodReport,
  previous,
  selectionStore,
} from './screens.fixtures'

const copy = messages.fr.releve
const common = messages.fr.state

const fakeClient = (overrides: Partial<ReleveClient> = {}): ReleveClient => ({
  ...fakeAcademic(),
  listPeriodReports: vi.fn(async () => [periodReport('Semestre 1'), periodReport('Semestre 2')]),
  getAnnualReport: vi.fn(async () => annualReport()),
  ...overrides,
})

const renderReleve = (props: Partial<ReleveProps> = {}) => {
  const onPrint = vi.fn()
  const onLeave = vi.fn()
  const client = props.client ?? fakeClient()
  const result = render(
    <Releve
      locale="fr"
      client={client}
      isOnline={() => true}
      now={() => Date.now()}
      onLeave={onLeave}
      onPrint={onPrint}
      cache={props.cache ?? createWebQueryCache({ store: memoryStorage() })}
      {...props}
    />,
  )
  return { ...result, client, onPrint, onLeave }
}

/** The words of each cell of a table row, headers included, in reading order. */
const cells = (row: Element): string[] =>
  [...row.querySelectorAll('th, td')].map((cell) => cell.textContent?.replace(/\s+/g, ' ').trim() ?? '')

const rowsOf = (table: HTMLElement): string[][] => within(table).getAllByRole('row').map(cells)

const state = () => screen.getByRole('main').getAttribute('data-state')
const reached = (kind: string) => waitFor(() => expect(state()).toBe(kind))

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('Relevé with a transcript', () => {
  it('declares every state of the contract, then shows each period and the annual summary', async () => {
    const { client } = renderReleve()

    expect(state()).toBe('loading')
    expect(screen.getByRole('main').getAttribute('data-states')).toBe(RELEVE_STATES.join(' '))

    await reached('ready')

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(copy.title)
    expect(screen.getByRole('heading', { name: copy.summary })).toBeTruthy()
    expect(screen.getByRole('heading', { name: copy.periods })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Semestre 1 — Licence 2' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Semestre 2 — Licence 2' })).toBeTruthy()
    expect(screen.getAllByText('Algorithmique').length).toBeGreaterThan(0)
    expect(screen.getAllByText('UEF1')).toHaveLength(2)
    expect(screen.getAllByText(copy.average).length).toBeGreaterThan(0)
    expect(screen.getAllByText('12,4')).toHaveLength(2)
    expect(screen.getByText('11,5')).toBeTruthy()
    expect(screen.getByText('60')).toBeTruthy()
    expect(screen.getByText('Admis')).toBeTruthy()
    expect(client.getAnnualReport).toHaveBeenCalledWith(UUID, 12)
  })

  it('answers first: each period average, the annual average and the decision sit above the tables', async () => {
    renderReleve({
      client: fakeClient({
        listPeriodReports: vi.fn(async () => [
          periodReport('Semestre 1', 12.4),
          periodReport('Semestre 2', 8.75),
        ]),
      }),
    })
    await reached('ready')

    const summary = screen.getByRole('region', { name: copy.summary })
    const words = summary.textContent?.replace(/\s+/g, ' ') ?? ''
    expect(words).toContain(`Semestre 112,4 ${messages.fr.grades.pass}`)
    expect(words).toContain(`Semestre 28,75 ${messages.fr.grades.fail}`)
    expect(words).toContain(`${copy.annual}11,5 ${messages.fr.grades.pass}`)
    expect(words).toContain(`${copy.decision}Admis`)
    expect(words).toContain(`${copy.credits} 60`)

    const firstTable = screen.getAllByRole('table')[0] as HTMLElement
    expect(summary.compareDocumentPosition(firstTable) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(summary.contains(firstTable)).toBe(false)
  })

  it('gives each period one table: column headers, then each module under its UE subtotal', async () => {
    renderReleve()
    await reached('ready')

    expect(screen.getAllByRole('table')).toHaveLength(2)
    const table = screen.getByRole('table', { name: 'Semestre 1 — Licence 2' })
    const [header, subtotal, module, ...rest] = rowsOf(table)
    expect(header).toEqual([copy.module, copy.coefficientShort, copy.average, copy.creditsUnit])
    expect(subtotal).toEqual([
      'UEF1 — Fondamentale',
      `13 ${messages.fr.grades.pass}`,
      '18 / 18',
    ])
    expect(module).toEqual(['Algorithmique', '3', `14 ${messages.fr.grades.pass}`, '6'])
    expect(rest).toEqual([])
    expect(within(table).getByRole('rowheader', { name: 'Algorithmique' })).toBeTruthy()
  })

  it('drops a unit type its own name already says, and keeps one the name is silent on', async () => {
    const base = periodReport('Semestre 1')
    const unit = base.units[0]!
    const said: PeriodReport = {
      ...base,
      units: [{ ...unit, unit: { fr: 'UE fondamentale 1', ar: 'وحدة أساسية 1' } }],
    }
    renderReleve({
      client: fakeClient({ listPeriodReports: vi.fn(async () => [said, periodReport('Semestre 2')]) }),
    })
    await reached('ready')

    const [, repeated] = rowsOf(screen.getByRole('table', { name: 'Semestre 1 — Licence 2' }))
    expect(repeated?.[0]).toBe('UE fondamentale 1')
    const [, silent] = rowsOf(screen.getByRole('table', { name: 'Semestre 2 — Licence 2' }))
    expect(silent?.[0]).toBe('UEF1 — Fondamentale')
  })

  it('names a module as every other screen does, without the dash MESRS leaves on it', async () => {
    const report = periodReport('Semestre 1')
    const [unit] = report.units
    const dashed: typeof report = {
      ...report,
      units: unit === undefined ? [] : [{ ...unit, modules: unit.modules.map((module) => ({ ...module, module: { fr: 'Algorithmique -', ar: 'الخوارزميات -' } })) }],
    }
    renderReleve({ client: fakeClient({ listPeriodReports: vi.fn(async () => [dashed]) }) })
    await reached('ready')

    expect(screen.getByRole('rowheader', { name: 'Algorithmique' })).toBeTruthy()
  })

  it('says a failed unit or module fails, and leaves a missing figure quiet but named', async () => {
    const report = periodReport('Semestre 1')
    const unit = report.units[0] as (typeof report.units)[number]
    renderReleve({
      client: fakeClient({
        listPeriodReports: vi.fn(async () => [
          {
            ...report,
            units: [
              {
                ...unit,
                average: 7.5,
                creditsEarned: 0,
                modules: [
                  { module: { fr: 'Analyse', ar: null }, coefficient: 2, average: 6.25, credits: 0 },
                  { module: { fr: 'Anglais', ar: null }, coefficient: null, average: null, credits: null },
                ],
              },
            ],
          },
        ]),
      }),
    })
    await reached('ready')

    const [, subtotal, failed, missing] = rowsOf(screen.getByRole('table'))
    expect(subtotal).toEqual(['UEF1 — Fondamentale', `7,5 ${messages.fr.grades.fail}`, '0 / 18'])
    expect(failed).toEqual(['Analyse', '2', `6,25 ${messages.fr.grades.fail}`, '0'])
    const quiet = `—${copy.notProvided}`
    expect(missing).toEqual(['Anglais', quiet, quiet, quiet])
  })

  it('keeps a period without units as a table that says nothing was provided', async () => {
    renderReleve({
      client: fakeClient({
        listPeriodReports: vi.fn(async () => [{ ...periodReport('Semestre 1'), units: [] }]),
      }),
    })
    await reached('ready')

    expect(rowsOf(screen.getByRole('table'))).toEqual([
      [copy.module, copy.coefficientShort, copy.average, copy.creditsUnit],
      [copy.notProvided],
    ])
  })

  it('heads the Arabic tables in Arabic, with the same shared number format', async () => {
    renderReleve({ locale: 'ar' })
    await reached('ready')

    const arabic = messages.ar.releve
    const table = screen.getAllByRole('table')[0] as HTMLElement
    const [header, subtotal, module] = rowsOf(table)
    expect(header).toEqual([arabic.module, arabic.coefficientShort, arabic.average, arabic.creditsUnit])
    expect(subtotal?.[1]).toBe(`13 ${messages.ar.grades.pass}`)
    expect(module?.[0]).toBe('الخوارزميات')
  })

  it('writes every average in the number format of the screen and says whether it passes', async () => {
    const reports = fakeClient({
      listPeriodReports: vi.fn(async () => [periodReport('Semestre 1', 12.4), periodReport('Semestre 2', 8.75)]),
      getAnnualReport: vi.fn(async () => annualReport({ average: 10.5 })),
    })
    const french = renderReleve({ client: reports })
    await reached('ready')

    const passing = screen.getByText('12,4')
    expect(passing.closest('dd')?.textContent).toContain(messages.fr.grades.pass)
    const failing = screen.getByText('8,75')
    expect(failing.closest('dd')?.textContent).toContain(messages.fr.grades.fail)
    expect(screen.getByText('10,5').closest('dd')?.textContent).toContain(messages.fr.grades.pass)
    expect(screen.getByRole('main').textContent).not.toMatch(/\d\.\d/)
    french.unmount()

    renderReleve({ client: reports, locale: 'ar' })
    await reached('ready')
    expect(screen.getByText('8,75').closest('dd')?.textContent).toContain(messages.ar.grades.fail)
    expect(screen.getByText('10,5').closest('dd')?.textContent).toContain(messages.ar.grades.pass)
    expect(screen.getByRole('main').textContent).not.toMatch(/\d\.\d/)
  })

  it('shows the annual summary alone when no period report was published', async () => {
    renderReleve({
      client: fakeClient({ listPeriodReports: vi.fn(async () => [] as PeriodReport[]) }),
    })

    await reached('ready')
    expect(screen.getByText(copy.noPeriods)).toBeTruthy()
    expect(screen.getByText('11,5')).toBeTruthy()
    expect(screen.queryByRole('button', { name: common.retry })).toBeNull()
  })

  it('reads null and [] as the same Empty, and offers no retry', async () => {
    renderReleve({
      client: fakeClient({
        listPeriodReports: vi.fn(async () => [] as PeriodReport[]),
        getAnnualReport: vi.fn(async () => null as AnnualReport | null),
      }),
    })

    await reached('empty')
    expect(screen.getByText(copy.empty)).toBeTruthy()
    expect(screen.queryByRole('button', { name: common.retry })).toBeNull()
  })

  it('names a plain cause and reads again when the student asks', async () => {
    const listPeriodReports = vi
      .fn<ReleveClient['listPeriodReports']>()
      .mockRejectedValueOnce(new Error('503 from upstream'))
      .mockResolvedValueOnce([periodReport('Semestre 1')])
    renderReleve({ client: fakeClient({ listPeriodReports }) })

    await reached('error')
    expect(screen.getByRole('alert').textContent).toBe(common.error)
    expect(screen.getByRole('main').textContent).not.toContain('503')

    fireEvent.click(screen.getByRole('button', { name: common.retry }))

    await reached('ready')
    expect(listPeriodReports).toHaveBeenCalledTimes(2)
  })

  it('keeps the transcript under a dated banner when the connection drops', async () => {
    let online = true
    renderReleve({ isOnline: () => online })
    await reached('ready')

    online = false
    fireEvent(window, new Event('offline'))

    await reached('cached')
    expect(screen.getByRole('status').textContent).toContain(
      messages.fr.banner.offline.split('{{')[0],
    )
    expect(screen.getAllByText('Algorithmique').length).toBeGreaterThan(0)
  })

  it('prints from the browser, and only once the transcript is on screen', async () => {
    const { onPrint, client } = renderReleve()
    expect(screen.queryByRole('button', { name: copy.print })).toBeNull()

    await reached('ready')
    fireEvent.click(screen.getByRole('button', { name: copy.print }))

    expect(onPrint).toHaveBeenCalledTimes(1)
    expect(client.listPeriodReports).toHaveBeenCalledTimes(1)
  })
})

describe('Relevé in the Guide Map world', () => {
  const summary = () => screen.getByRole('region', { name: copy.summary })
  const block = () => summary().querySelector('.guide-average')

  it('sets the year’s result on the field, with its pass word and MESRS’s decision', async () => {
    renderReleve()
    await reached('ready')

    expect(block()?.getAttribute('data-result')).toBe('pass')
    expect(block()?.querySelector('.average-verdict')?.textContent).toBe(messages.fr.grades.pass)
    expect(block()?.textContent).toContain('11,5')
    expect(block()?.textContent).toContain(`${copy.decision}Admis`)
  })

  it('says a failed year fails, in words', async () => {
    renderReleve({ client: fakeClient({ getAnnualReport: vi.fn(async () => annualReport({ average: 9.999 })) }) })
    await reached('ready')

    expect(block()?.getAttribute('data-result')).toBe('fail')
    expect(block()?.querySelector('.average-verdict')?.textContent).toBe(messages.fr.grades.fail)
    expect(block()?.textContent).toContain('9,99')
  })

  it('keeps the decision, and gives no verdict, for a year MESRS left without an average', async () => {
    renderReleve({ client: fakeClient({ getAnnualReport: vi.fn(async () => annualReport({ average: null })) }) })
    await reached('ready')

    expect(block()).toBeNull()
    expect(summary().textContent).toContain(`${copy.annual}${copy.notProvided}`)
    expect(summary().textContent).toContain(`${copy.decision}Admis`)
    expect(within(summary()).queryByText(messages.fr.grades.fail)).toBeNull()
  })

  it('says so, with no ink block, when there is no annual report', async () => {
    renderReleve({ client: fakeClient({ getAnnualReport: vi.fn(async () => null) }) })
    await reached('ready')

    expect(block()).toBeNull()
    expect(within(summary()).getByText(copy.noAnnual)).toBeTruthy()
  })

  it('shows pass and fail words beside the figures, not to a screen reader alone', async () => {
    renderReleve()
    await reached('ready')

    const table = screen.getByRole('table', { name: 'Semestre 1 — Licence 2' })
    for (const result of table.querySelectorAll('[data-result]')) {
      expect(result.querySelector('.grade-word')).toBeTruthy()
    }
  })

  it('simulates with the same words, and re-reads the verdict as a mark is typed', async () => {
    renderReleve({ client: fakeClient({ listPeriodReports: vi.fn(async () => [periodReport('Semestre 1')]) }) })
    await reached('ready')
    // Releve loads the simulator with a dynamic import. Cold, vite-node transforms it and its
    // imports on first use, which under a loaded full-suite run can outlast findBy's 1 s default.
    // Warming the module here (the test's own 30 s budget) leaves only a cached import to await.
    await import('./ReleveSimulator')
    fireEvent.click(screen.getByRole('button', { name: messages.fr.simulator.open }))

    const simulator = await screen.findByRole('region', { name: messages.fr.simulator.title })
    const input = within(simulator).getAllByRole('textbox')[0] as HTMLInputElement
    const row = input.closest('li') as HTMLElement
    expect(row.querySelector('[data-result="pass"]')?.textContent).toBe(messages.fr.grades.pass)

    fireEvent.input(input, { target: { value: '4' } })

    await waitFor(() =>
      expect(row.querySelector('[data-result="fail"]')?.textContent).toBe(messages.fr.grades.fail),
    )
    expect(simulator.textContent).toContain(`4 ${messages.fr.grades.fail}`)
  })

  it('writes and reads the simulator marks with the locale decimal comma', async () => {
    renderReleve({ client: fakeClient({ listPeriodReports: vi.fn(async () => [periodReport('Semestre 1')]) }) })
    await reached('ready')
    await import('./ReleveSimulator')
    fireEvent.click(screen.getByRole('button', { name: messages.fr.simulator.open }))

    const simulator = await screen.findByRole('region', { name: messages.fr.simulator.title })
    const input = within(simulator).getAllByRole('textbox')[0] as HTMLInputElement
    expect(input.getAttribute('inputmode')).toBe('decimal')
    expect(input.type).toBe('text')
    // A mark from the transcript is written as the page writes it, never with the browser's dot.
    expect(input.value).not.toContain('.')

    // Mid-typing the comma stays where the student put it.
    fireEvent.input(input, { target: { value: '12,' } })
    expect(input.value).toBe('12,')
    fireEvent.input(input, { target: { value: '12,88' } })
    expect(input.value).toBe('12,88')
    const row = input.closest('li') as HTMLElement
    await waitFor(() => expect(row.querySelector('[data-result="pass"]')).toBeTruthy())

    // Leaving the field writes the mark the sheet kept, in the locale's format.
    fireEvent.input(input, { target: { value: '25' } })
    fireEvent.blur(input)
    expect(input.value).toBe('20')
  })
})

describe('Relevé without an enrollment', () => {
  it('names the reason and points to Mes inscriptions, without reading a transcript', async () => {
    const client = fakeClient({ getEnrollments: vi.fn(async () => []) })
    renderReleve({ client })

    await reached('gated')
    expect(screen.getByText(interpolate(messages.fr.gates.noEnrollment, { year: CURRENT }))).toBeTruthy()
    expect(screen.getByRole('link', { name: messages.fr.gates.noEnrollmentAction }).getAttribute('href')).toBe(
      '/fr/inscriptions',
    )
    expect(client.listPeriodReports).not.toHaveBeenCalled()
  })

  it('reads a past year with no read-only wording, the picker naming the year', async () => {
    const client = fakeClient()
    renderReleve({ client, store: selectionStore({ diaId: previous.id, yearCode: '2025-2026' }) })

    await reached('ready')
    expect(
      screen.getByRole('button', { name: messages.fr.yearSelector.label }).textContent,
    ).toContain('2025-2026')
    expect(screen.queryByText('Lecture seule')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Revenir à l’année en cours' })).toBeNull()
    expect(client.listPeriodReports).toHaveBeenCalledWith(UUID, previous.id)
  })
})

describe('Relevé in every language', () => {
  it('renders its title from the catalogue', async () => {
    for (const locale of LOCALES) {
      renderReleve({ locale })
      await waitFor(() =>
        expect(screen.getByRole('heading', { name: messages[locale].releve.title })).toBeTruthy(),
      )
      cleanup()
    }
    expect(CURRENT).not.toBe('')
  })
})

describe('Relevé through the persisted query cache', () => {
  const cacheClient = (overrides: Partial<ReleveClient> = {}): ReleveClient => ({
    ...fakeClient(overrides),
    session: () => identity,
    onSessionEnded: () => () => undefined,
  })

  it('never refetches a Settled past year, even across a remount', async () => {
    const cache = createWebQueryCache({ store: memoryStorage() })
    const store = selectionStore({ diaId: previous.id, yearCode: '2025-2026' })
    const client = cacheClient()

    renderReleve({ cache, store, client })
    await reached('ready')
    expect(client.getAnnualReport).toHaveBeenCalledTimes(1)

    cleanup()
    renderReleve({ cache, store, client })
    await reached('ready')

    expect(client.getAnnualReport).toHaveBeenCalledTimes(1)
    expect(client.listPeriodReports).toHaveBeenCalledTimes(1)
  })

  it('renders Cached from persistence after a reload, without calling MESRS', async () => {
    const store = memoryStorage()
    const first = createWebQueryCache({ store })
    renderReleve({ cache: first, client: cacheClient() })
    await reached('ready')
    await first.flush()
    cleanup()

    const offline = cacheClient({
      getAnnualReport: vi.fn(async () => {
        throw new Error('network')
      }),
      listPeriodReports: vi.fn(async () => {
        throw new Error('network')
      }),
      getEnrollments: vi.fn(async () => {
        throw new Error('network')
      }),
      getCurrentYear: vi.fn(async () => {
        throw new Error('network')
      }),
    })
    const reloaded = createWebQueryCache({ store })
    renderReleve({ cache: reloaded, client: offline, isOnline: () => false })

    await reached('cached')
    expect(screen.getByRole('heading', { name: 'Semestre 1 — Licence 2' })).toBeTruthy()
    expect(screen.getByRole('status').textContent).toMatch(/Hors ligne — données du/)
    expect(offline.getAnnualReport).not.toHaveBeenCalled()
    expect(offline.listPeriodReports).not.toHaveBeenCalled()
    expect(offline.getEnrollments).not.toHaveBeenCalled()
    expect(offline.getCurrentYear).not.toHaveBeenCalled()
  })
})
