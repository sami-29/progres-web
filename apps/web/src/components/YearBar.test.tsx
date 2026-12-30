/** @vitest-environment happy-dom */
import { asStudentUuid } from '@progres/client'
import { LOCALES, interpolate, messages } from '@progres/i18n'
import { cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { YearBar, type YearBarEnrollment, type YearBarProps } from './YearBar'

const UUID = asStudentUuid('3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a')
const CURRENT = '2026-2027'

/** The wording the old read-only gate used, in every language. */
const READ_ONLY_WORDING = {
  fr: ['Lecture seule', 'Revenir à l’année en cours'],
  en: ['Read-only', 'Back to the current year'],
  ar: ['قراءة فقط', 'العودة إلى السنة الجارية'],
} as const

const enrollment = (
  diaId: number,
  yearCode: string,
  label = 'Informatique',
): YearBarEnrollment => ({ diaId, yearCode, label })

const current = enrollment(12, CURRENT)
const previous = enrollment(11, '2025-2026')
const older = enrollment(10, '2024-2025')

const copy = (locale: (typeof LOCALES)[number]) => messages[locale]

const renderBar = (props: Partial<YearBarProps> = {}) => {
  const onSelect = vi.fn()
  const result = render(
    <YearBar
      locale="fr"
      uuid={UUID}
      enrollments={[current, previous]}
      currentYearCode={CURRENT}
      selected={{ uuid: UUID, diaId: 12, yearCode: CURRENT }}
      onSelect={onSelect}
      enrollmentsHref="/fr/inscriptions"
      {...props}
    />,
  )
  return { ...result, onSelect }
}

afterEach(cleanup)

describe('the year bar', () => {
  it('shows a fixed label instead of a picker for a student with one enrollment', () => {
    const single = enrollment(12, CURRENT, 'Génie civil')
    const { container } = renderBar({ enrollments: [single] })

    expect(screen.queryByRole('button')).toBeNull()
    const fixed = container.querySelector('[data-fixed="true"]')
    expect(fixed).toBeTruthy()
    expect(fixed?.textContent).toContain(CURRENT)
    expect(fixed?.textContent).toContain('Génie civil')
  })

  it.each(LOCALES)('is one labelled button that opens a list, in %s', (locale) => {
    renderBar({ locale })

    const trigger = screen.getByRole('button', { name: copy(locale).yearSelector.label })
    expect(trigger.getAttribute('aria-haspopup')).toBe('listbox')
    expect(trigger.textContent).toContain(CURRENT)
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('offers every enrollment once there is a real choice, with the chosen one selected', () => {
    const { container } = renderBar()

    fireEvent.click(screen.getByRole('button'))
    const options = screen.getAllByRole('option')
    expect(options.map((option) => option.getAttribute('aria-selected'))).toEqual(['true', 'false'])
    expect(options[0]?.textContent).toContain(CURRENT)
    expect(options[1]?.textContent).toContain('2025-2026')
    expect(container.querySelector('[data-fixed="true"]')).toBeNull()
  })

  it('reports the chosen enrollment, which is what makes the switch a new query key', () => {
    const { onSelect } = renderBar()

    fireEvent.click(screen.getByRole('button'))
    fireEvent.click(screen.getAllByRole('option')[1] as HTMLElement)

    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith({ uuid: UUID, diaId: 11, yearCode: '2025-2026' })
  })

  it('names why there is no year, with one way to choose an enrollment', () => {
    const { container } = renderBar({ enrollments: [], selected: null })

    expect(screen.queryByRole('button')).toBeNull()
    expect(container.textContent).toContain(
      interpolate(copy('fr').gates.noEnrollment, { year: CURRENT }),
    )
    const actions = screen.getAllByRole('link')
    expect(actions).toHaveLength(1)
    expect(actions[0]?.textContent).toBe(copy('fr').gates.noEnrollmentAction)
    expect(actions[0]?.getAttribute('href')).toBe('/fr/inscriptions')
  })

  it('names no year at all when the current year has not resolved', () => {
    const { container } = renderBar({ enrollments: [], selected: null, currentYearCode: null })

    expect(container.textContent).toContain(copy('fr').gates.noEnrollmentNoYear)
    expect(screen.getAllByRole('link')).toHaveLength(1)
  })

  it.each(LOCALES)('keeps the picker on a past year, with no read-only wording, in %s', (locale) => {
    const { container, onSelect } = renderBar({
      locale,
      enrollments: [current, previous, older],
      selected: { uuid: UUID, diaId: 10, yearCode: '2024-2025' },
    })

    const trigger = screen.getByRole('button', { name: copy(locale).yearSelector.label })
    expect(trigger.textContent).toContain('2024-2025')
    expect(container.querySelector('[data-gate]')).toBeNull()
    for (const wording of READ_ONLY_WORDING[locale]) {
      expect(container.textContent, locale).not.toContain(wording)
    }
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('returns to the current year through the same picker', () => {
    const { onSelect } = renderBar({
      enrollments: [current, previous, older],
      selected: { uuid: UUID, diaId: 10, yearCode: '2024-2025' },
    })

    fireEvent.click(screen.getByRole('button'))
    fireEvent.click(screen.getAllByRole('option')[0] as HTMLElement)

    expect(onSelect).toHaveBeenCalledWith({ uuid: UUID, diaId: 12, yearCode: CURRENT })
  })

  it('renders its year isolated for right-to-left, in every language', () => {
    for (const locale of LOCALES) {
      const { container } = renderBar({ locale, enrollments: [current] })
      const year = container.querySelector('bdi')
      expect(year?.textContent, locale).toBe(CURRENT)
      expect(year?.getAttribute('dir'), locale).toBe('ltr')
      cleanup()
    }
  })
})
