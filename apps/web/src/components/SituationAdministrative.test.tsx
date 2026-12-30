/** @vitest-environment happy-dom */
import type { UncapturedPayload, UncapturedRows } from '@progres/client'
import { LOCALES, interpolate, messages } from '@progres/i18n'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createWebQueryCache } from '../session/queryCache'
import { baseCss, compactCss, situationCss } from '../styles/theme'
import {
  SituationAdministrative,
  SITUATION_STATES,
  type SituationAdministrativeProps,
  type SituationClient,
} from './SituationAdministrative'
import { CURRENT, fakeAcademic, memoryStorage } from './screens.fixtures'

const copy = messages.fr.situation
const common = messages.fr.state

const fakeClient = (overrides: Partial<SituationClient> = {}): SituationClient => ({
  ...fakeAcademic(),
  listAbsences: vi.fn(async (): Promise<UncapturedRows | null> => null),
  listExclusions: vi.fn(async (): Promise<UncapturedRows | null> => null),
  getAcademicLeave: vi.fn(async (): Promise<UncapturedRows | null> => null),
  listDebts: vi.fn(async (): Promise<UncapturedPayload | null> => null),
  ...overrides,
})

const renderSituation = (props: Partial<SituationAdministrativeProps> = {}) => {
  const client = props.client ?? fakeClient()
  const result = render(
    <SituationAdministrative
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
const segment = (name: string) => screen.getByRole('button', { name })

afterEach(() => {
  cleanup()
  localStorage.clear()
})

/** Rows MESRS holds for a section; their fields were never captured, so these are opaque. */
const ROWS: UncapturedRows = [{ motifInconnu: 'secret-upstream-value' }]

describe('Situation administrative', () => {
  it('reads all four sections on entry and says once that nothing is on record', async () => {
    const { client } = renderSituation()

    await reached('empty')
    expect(screen.getByRole('main').getAttribute('data-states')).toBe(SITUATION_STATES.join(' '))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(copy.title)
    // One line, not four section headings each repeating the same absence.
    expect(screen.getAllByText(copy.empty)).toHaveLength(1)
    expect(screen.getByRole('main').querySelectorAll('li > button')).toHaveLength(0)
    for (const method of ['listAbsences', 'listExclusions', 'getAcademicLeave', 'listDebts'] as const) {
      expect(client[method], method).toHaveBeenCalledTimes(1)
    }
    expect(screen.getByRole('main').textContent).not.toContain('Aucune absence enregistrée.')
  })

  it('lists only the sections MESRS holds entries for', async () => {
    renderSituation({
      client: fakeClient({
        listAbsences: vi.fn(async () => ROWS),
        listDebts: vi.fn(async () => ({ montantInconnu: 400 })),
      }),
    })

    await reached('ready')
    expect(segment(copy.attendance)).toBeTruthy()
    expect(segment(copy.debts)).toBeTruthy()
    expect(screen.queryByRole('button', { name: copy.exclusions })).toBeNull()
    expect(screen.queryByRole('button', { name: copy.leave })).toBeNull()
    expect(screen.queryByText(copy.empty)).toBeNull()
  })

  it('opens a section without another read, and never invents a field of an uncaptured row', async () => {
    const client = fakeClient({
      listAbsences: vi.fn(async () => ROWS),
      listDebts: vi.fn(async () => ({ montantInconnu: 400 })),
    })
    renderSituation({ client })
    await reached('ready')

    fireEvent.click(segment(copy.attendance))
    await waitFor(() => expect(screen.getAllByText(copy.unknown)).toHaveLength(1))
    expect(segment(copy.attendance).getAttribute('aria-expanded')).toBe('true')
    // One section is open at a time.
    fireEvent.click(segment(copy.debts))
    await waitFor(() => expect(segment(copy.debts).getAttribute('aria-expanded')).toBe('true'))
    expect(segment(copy.attendance).getAttribute('aria-expanded')).toBe('false')
    expect(screen.getAllByText(copy.unknown)).toHaveLength(1)
    expect(client.listAbsences).toHaveBeenCalledTimes(1)
    expect(client.listDebts).toHaveBeenCalledTimes(1)
    const text = screen.getByRole('main').textContent ?? ''
    expect(text).not.toContain('secret-upstream-value')
    expect(text).not.toContain('montantInconnu')
    expect(text).not.toContain('400')
  })

  it('closes a section when its toggle is pressed again', async () => {
    renderSituation({ client: fakeClient({ listAbsences: vi.fn(async () => ROWS) }) })
    await reached('ready')

    fireEvent.click(segment(copy.attendance))
    await waitFor(() => expect(segment(copy.attendance).getAttribute('aria-expanded')).toBe('true'))
    fireEvent.click(segment(copy.attendance))

    expect(segment(copy.attendance).getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByText(copy.unknown)).toBeNull()
  })

  it('names a plain cause when a read fails, and reads again on request', async () => {
    const listAbsences = vi
      .fn<SituationClient['listAbsences']>()
      .mockRejectedValueOnce(new Error('503 from upstream'))
      .mockResolvedValueOnce(ROWS)
    renderSituation({ client: fakeClient({ listAbsences }) })

    await reached('error')
    expect(screen.getByRole('alert').textContent).toBe(common.error)
    expect(screen.getByRole('main').textContent).not.toContain('503')

    fireEvent.click(screen.getByRole('button', { name: common.retry }))

    await reached('ready')
    expect(segment(copy.attendance)).toBeTruthy()
    expect(listAbsences).toHaveBeenCalledTimes(2)
  })

  it('gates a student with no enrollment, and reads nothing', async () => {
    const client = fakeClient({ getEnrollments: vi.fn(async () => []) })
    renderSituation({ client })

    await reached('gated')
    expect(screen.getByText(interpolate(messages.fr.gates.noEnrollment, { year: CURRENT }))).toBeTruthy()
    expect(screen.queryByRole('button', { name: copy.attendance })).toBeNull()
    expect(client.listAbsences).not.toHaveBeenCalled()
  })

  it('renders its title in Arabic, French and English', async () => {
    for (const locale of LOCALES) {
      renderSituation({ locale })
      await waitFor(() =>
        expect(
          screen.getByRole('heading', { name: messages[locale].situation.title }),
        ).toBeTruthy(),
      )
      cleanup()
    }
  })
})

/** #61: a closed section read as a label, not as something that opens. */
describe('Situation administrative sections visibly expand', () => {
  const caretOf = (button: HTMLElement) => button.querySelector('svg.situation-caret')

  const withEntries = (overrides: Partial<SituationClient> = {}) =>
    fakeClient({
      listAbsences: vi.fn(async () => ROWS),
      listExclusions: vi.fn(async () => ROWS),
      getAcademicLeave: vi.fn(async () => ROWS),
      listDebts: vi.fn(async () => ({ montantInconnu: 400 })),
      ...overrides,
    })

  it('draws a caret in every section toggle, hidden from the accessible name', async () => {
    renderSituation({ client: withEntries() })
    await reached('ready')

    for (const label of [copy.attendance, copy.exclusions, copy.leave, copy.debts]) {
      const toggle = segment(label)
      const caret = caretOf(toggle)
      expect(caret, label).not.toBeNull()
      expect(caret?.getAttribute('aria-hidden')).toBe('true')
      expect(toggle.textContent).toBe(label)
    }
  })

  it('puts the caret after the label, so it sits at the inline end and mirrors in Arabic', async () => {
    renderSituation({ locale: 'ar', client: withEntries() })
    await reached('ready')

    const toggle = segment(messages.ar.situation.attendance)
    expect(caretOf(toggle)).not.toBeNull()
    expect(toggle.lastElementChild).toBe(caretOf(toggle))
    expect(toggle.firstChild?.textContent).toBe(messages.ar.situation.attendance)
  })

  it('keeps aria-expanded on the toggle while the caret turns', async () => {
    renderSituation({ client: withEntries() })
    await reached('ready')
    const toggle = segment(copy.attendance)
    expect(toggle.getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(toggle)

    await waitFor(() => expect(segment(copy.attendance).getAttribute('aria-expanded')).toBe('true'))
    expect(caretOf(segment(copy.attendance))).not.toBeNull()
  })

  it('turns the caret and marks the open row in the stylesheet, still when motion is reduced', () => {
    const css = compactCss(situationCss)
    expect(css).toMatch(
      /\.situation-administrative li > button\{[^}]*display:flex[^}]*justify-content:space-between/,
    )
    expect(css).toMatch(/\[aria-expanded="true"\] \.situation-caret\{[^}]*transform:rotate\(180deg\)/)
    expect(css).toMatch(/\.situation-caret\{[^}]*transition:transform/)
    expect(css).toMatch(
      /\.situation-administrative li > button\[aria-expanded="true"\]\{[^}]*background:var\(--locator\)[^}]*color:var\(--locator-ink\)/,
    )
    // The app-wide reduced-motion rule stills the turn; the caret keeps no transition of its own.
    expect(compactCss(baseCss)).toMatch(/prefers-reduced-motion:reduce\)\{\*,\*::before,\*::after\{[^}]*transition:none !important/)
  })
})

describe('Situation administrative in the Guide Map', () => {
  const main = () => screen.getByRole('main')

  it('says on the field that something is on record, over a sheet of ruled rows', async () => {
    renderSituation({ client: fakeClient({ listAbsences: vi.fn(async () => ROWS) }) })
    await reached('ready')

    const standing = main().querySelector('.situation-standing.guide-field-content')
    expect(standing?.querySelector('p:not(.guide-display)')?.textContent).toBe(copy.title)
    expect(standing?.querySelector('p.guide-display')?.textContent).toBe(copy.onRecord)
    expect(main().querySelectorAll('ul.guide-sheet.guide-ruled > li')).toHaveLength(1)
    // The status is a paragraph: the headings stay as they were.
    expect(screen.getAllByRole('heading')).toHaveLength(1)
  })

  it('leaves the nothing-on-record standing to the shared Empty view', async () => {
    renderSituation()
    await reached('empty')

    expect(main().querySelector('.situation-standing')).toBeNull()
    expect(main().querySelector('[data-state-view="empty"]')?.textContent).toBe(copy.empty)
  })
})
