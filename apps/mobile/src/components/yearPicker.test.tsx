/** @vitest-environment happy-dom */
import { interpolate, messages } from '@progres/i18n'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createReactNativeMock, createSafeAreaMock, mountReact, press, type MountedTree } from '../test/rnTestHarness'

vi.mock('react-native', () => createReactNativeMock())
vi.mock('react-native-safe-area-context', () => createSafeAreaMock())
import { YearPicker, type YearPickerOption } from './YearPicker'

const CURRENT = '2026-2027'
const PAST = '2025-2026'

const options: readonly YearPickerOption[] = [
  { diaId: 12, yearCode: CURRENT, label: 'Informatique' },
  { diaId: 11, yearCode: PAST, label: 'Mathématiques' },
]

const mounted: MountedTree[] = []
afterEach(async () => {
  while (mounted.length > 0) await mounted.pop()?.unmount()
})

const mount = async (element: Parameters<typeof mountReact>[0]) => {
  const tree = await mountReact(element)
  mounted.push(tree)
  return tree
}

const trigger = (tree: MountedTree) => tree.container.querySelector<HTMLButtonElement>('[data-testid="year-picker"]')
const choices = (tree: MountedTree) => [...tree.container.querySelectorAll<HTMLButtonElement>('[data-testid^="year-picker:"]')]

/** Every wording the old read-only gate used, in every language. */
const readOnlyWording = (locale: 'fr' | 'en' | 'ar') =>
  ({
    fr: ['lecture seule', 'Lecture seule', 'Revenir à l’année en cours'],
    en: ['read-only', 'Read-only', 'Back to the current year'],
    ar: ['للقراءة فقط', 'قراءة فقط', 'العودة إلى السنة الجارية'],
  })[locale]

describe('the year picker', () => {
  it('draws its chevron on the web’s own path and points it up while the list is open', async () => {
    const tree = await mount(
      <YearPicker locale="fr" options={options} selectedDiaId={12} currentYearCode={CURRENT} onSelect={() => undefined} />,
    )

    const chevron = () => trigger(tree)?.querySelector('[data-testid="year-picker-chevron"]')
    expect(trigger(tree)?.textContent).not.toMatch(/[▾▴]/)
    const path = () => chevron()?.querySelector('path')?.getAttribute('d')
    expect(path()).toBe('M1 1.5 6 6.5 11 1.5')
    await press(trigger(tree)!)
    expect(path()).toBe('M1 6.5 6 1.5 11 6.5')
  })

  it('names one enrollment as a fixed label, never a control', async () => {
    const tree = await mount(
      <YearPicker locale="fr" options={options.slice(0, 1)} selectedDiaId={12} currentYearCode={CURRENT} onSelect={() => undefined} />,
    )

    expect(trigger(tree)).toBeNull()
    expect(tree.container.querySelector('button')).toBeNull()
    expect(tree.container.textContent).toContain(messages.fr.yearSelector.short)
    expect(tree.container.textContent).toContain(CURRENT)
    expect(tree.container.textContent).toContain('Informatique')
  })

  it('shows the selected year on a closed control, then lists every year when opened', async () => {
    const tree = await mount(
      <YearPicker locale="fr" options={options} selectedDiaId={12} currentYearCode={CURRENT} onSelect={() => undefined} />,
    )

    expect(trigger(tree)?.textContent).toContain(CURRENT)
    expect(trigger(tree)?.getAttribute('aria-expanded')).toBe('false')
    expect(choices(tree)).toHaveLength(0)

    await press(trigger(tree)!)

    expect(trigger(tree)?.getAttribute('aria-expanded')).toBe('true')
    expect(choices(tree).map((choice) => choice.textContent)).toEqual([
      expect.stringContaining(CURRENT),
      expect.stringContaining(PAST),
    ])
    expect(choices(tree)[0]?.getAttribute('aria-selected')).toBe('true')
    // The current year is marked as such in the list.
    expect(choices(tree)[0]?.textContent).toContain(messages.fr.yearSelector.current)
    expect(choices(tree)[1]?.textContent).not.toContain(messages.fr.yearSelector.current)
  })

  it('writes the chosen year and closes', async () => {
    const chosen: number[] = []
    const tree = await mount(
      <YearPicker
        locale="fr"
        options={options}
        selectedDiaId={12}
        currentYearCode={CURRENT}
        onSelect={(option) => chosen.push(option.diaId)}
      />,
    )

    await press(trigger(tree)!)
    await press(choices(tree)[1]!)

    expect(chosen).toEqual([11])
    expect(choices(tree)).toHaveLength(0)
  })

  it.each(['fr', 'en', 'ar'] as const)('says nothing about read-only on a past year (%s)', async (locale) => {
    const tree = await mount(
      <YearPicker locale={locale} options={options} selectedDiaId={11} currentYearCode={CURRENT} onSelect={() => undefined} />,
    )
    await press(trigger(tree)!)

    expect(trigger(tree)?.textContent).toContain(PAST)
    for (const wording of readOnlyWording(locale)) {
      expect(tree.container.textContent).not.toContain(wording)
    }
  })

  it('names why there is no year, with the one way out, when the student has no enrollment', async () => {
    let opened = 0
    const tree = await mount(
      <YearPicker
        locale="fr"
        options={[]}
        selectedDiaId={null}
        currentYearCode={CURRENT}
        onSelect={() => undefined}
        onChooseEnrollment={() => (opened += 1)}
      />,
    )

    expect(tree.container.textContent).toContain(interpolate(messages.fr.gates.noEnrollment, { year: CURRENT }))
    await press(tree.container.querySelector('button')!)
    expect(opened).toBe(1)
  })
})
