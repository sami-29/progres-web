import type { Accommodation } from '@progres/client'
import { LOCALES, messages } from '@progres/i18n'
import { describe, expect, it } from 'vitest'
import { HEBERGEMENT_STATES, hebergementText, hebergementView } from './hebergement'

const record = (overrides: Partial<Accommodation> = {}): Accommodation => ({
  year: '2026-2027',
  provider: 'ONOU',
  residence: 'Résidence A',
  pavilion: 'B',
  ...overrides,
})

describe('mobile Hébergement', () => {
  it('declares the same states as the web screen', () => {
    expect(HEBERGEMENT_STATES).toEqual([
      'loading',
      'empty',
      'error',
      'cached',
      'ready',
      'saved-copy',
      'gated',
    ])
  })

  it('shows each residence record read-only, with its four fields labelled', () => {
    const view = hebergementView('fr', [record()])

    expect(view.rows).toEqual([
      { year: '2026-2027', provider: 'ONOU', residence: 'Résidence A', pavilion: 'B' },
    ])
    expect(view.labels).toEqual({
      year: 'Année universitaire',
      provider: 'Prestataire',
      residence: 'Résidence',
      pavilion: 'Pavillon',
    })
  })

  it('offers no renewal, no write and no other action', () => {
    const view = hebergementView('fr', [record()])

    expect(Object.keys(view)).not.toContain('renew')
    expect(Object.keys(view.rows[0] ?? {})).toEqual(['year', 'provider', 'residence', 'pavilion'])
  })

  it('shows a field MESRS left empty as not provided, never as a blank row', () => {
    const view = hebergementView('ar', [
      record({ year: null, provider: null, residence: null, pavilion: null }),
    ])

    expect(view.rows[0]).toEqual({
      year: messages.ar.hebergement.notProvided,
      provider: messages.ar.hebergement.notProvided,
      residence: messages.ar.hebergement.notProvided,
      pavilion: messages.ar.hebergement.notProvided,
    })
    expect(view.labels.residence).toBe('الإقامة')
  })

  it('reads no record as the Empty state, worded in the language of the screen', () => {
    expect(hebergementView('fr', []).rows).toEqual([])

    expect(hebergementText('fr')).toEqual({
      title: 'Hébergement',
      empty: 'Aucun hébergement enregistré.',
    })
    expect(hebergementText('en')).toEqual({
      title: 'Accommodation',
      empty: 'No accommodation is on record.',
    })
    expect(hebergementText('ar')).toEqual({
      title: 'الإيواء',
      empty: 'لا يوجد أي إيواء مسجل.',
    })

    for (const locale of LOCALES) {
      expect(hebergementText(locale).title).toBe(messages[locale].hebergement.title)
      expect(hebergementText(locale).empty).toBe(messages[locale].hebergement.empty)
    }
  })
})
