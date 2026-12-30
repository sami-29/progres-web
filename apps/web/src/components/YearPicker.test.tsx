import { render } from 'preact-render-to-string'
import { describe, expect, it } from 'vitest'
import type { StudentUuid } from '@progres/client'
import type { YearSelection } from '@progres/hooks/selection'
import { YearPicker } from './YearPicker'

/** The brand is nominal: a test fixture is allowed to assert an identifier it controls. */
const UUID = '11111111-1111-4111-8111-111111111111' as StudentUuid

const enrollments = [
  { diaId: 25, yearCode: '2026/2027', label: 'Informatique' },
  { diaId: 18, yearCode: '2025/2026', label: 'Informatique' },
  { diaId: 11, yearCode: '2024/2025', label: 'Mathématiques' },
] as const

describe('the year picker', () => {
  it('is a button that opens a list, not a native select', () => {
    const html = render(
      <YearPicker
        locale="fr"
        uuid={UUID}
        enrollments={enrollments}
        currentYearCode="2026/2027"
        selected={null}
        onSelect={() => {}}
      />,
    )

    expect(html).toContain('year-picker-trigger')
    expect(html).toContain('aria-haspopup="listbox"')
    expect(html).toContain('aria-expanded="false"')
    expect(html).toContain('2026/2027')
    expect(html).toContain('Informatique')
    expect(html).not.toContain('<select')
  })

  it('is a fixed label when the student holds one enrollment', () => {
    const html = render(
      <YearPicker
        locale="fr"
        uuid={UUID}
        enrollments={[enrollments[0]]}
        currentYearCode="2026/2027"
        selected={null}
        onSelect={() => {}}
      />,
    )

    expect(html).toContain('data-fixed="true"')
    expect(html).not.toContain('year-picker-trigger')
  })

  it('keeps the picker, with the year it names, on a past year and says nothing about read-only', () => {
    const historical: YearSelection = { uuid: UUID, diaId: 18, yearCode: '2025/2026' }
    const html = render(
      <YearPicker
        locale="fr"
        uuid={UUID}
        enrollments={enrollments}
        currentYearCode="2026/2027"
        selected={historical}
        onSelect={() => {}}
      />,
    )

    expect(html).toContain('year-picker-trigger')
    expect(html).toContain('2025/2026')
    expect(html).not.toContain('year-picker-readonly')
    expect(html).not.toContain('Lecture seule')
  })

  it('renders nothing without an enrollment', () => {
    const html = render(
      <YearPicker
        locale="fr"
        uuid={UUID}
        enrollments={[]}
        currentYearCode={null}
        selected={null}
        onSelect={() => {}}
      />,
    )

    expect(html).toBe('')
  })
})
