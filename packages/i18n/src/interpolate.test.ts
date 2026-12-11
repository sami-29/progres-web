import { describe, expect, it } from 'vitest'
import { LOCALES, interpolate, messages } from '@progres/i18n'

describe('interpolate', () => {
  it('fills every named placeholder from the catalogue', () => {
    for (const locale of LOCALES) {
      const rendered = interpolate(messages[locale].gates.historicalYear, { year: '2023-2024' })
      expect(rendered, locale).toContain('2023-2024')
      expect(rendered, locale).not.toContain('{{')
    }
  })

  it('leaves a placeholder it was given no value for, rather than printing undefined', () => {
    expect(interpolate('Aucune inscription pour {{year}}.', {})).toBe(
      'Aucune inscription pour {{year}}.',
    )
  })

  it('fills a value more than once and never re-reads the substitution', () => {
    expect(interpolate('{{a}} et {{a}} — {{b}}', { a: '{{b}}', b: 'fin' })).toBe('{{b}} et {{b}} — fin')
  })
})
