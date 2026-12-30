import { LOCALES, messages } from '@progres/i18n'
import { describe, expect, it } from 'vitest'
import { RELEVE_STATES, releveIsEmpty, releveText, releveView } from './releve'
import { annualReport, periodReport } from './fixtures'

describe('mobile Relevé', () => {
  it('declares the same states as the web transcript', () => {
    expect(RELEVE_STATES).toEqual([
      'loading',
      'empty',
      'error',
      'cached',
      'ready',
      'saved-copy',
      'gated',
    ])
  })

  it('shows every period, its units and their modules with the figures MESRS sent', () => {
    const view = releveView('fr', { periods: [periodReport()], annual: annualReport() })

    expect(view.periods).toHaveLength(1)
    const period = view.periods[0]
    expect(period?.name).toBe('Semestre 1')
    expect(period?.level).toBe('Licence 2')
    expect(period?.average).toBe('12.5')
    expect(period?.credits).toBe('30')

    const unit = period?.units[0]
    expect(unit?.name).toBe('UE 1')
    expect(unit?.nature).toBe('Fondamentale')
    expect(unit?.credits).toBe('6')
    expect(unit?.modules[0]).toEqual({
      name: 'Algorithmique',
      coefficient: '3',
      average: '14',
      credits: '4',
    })

    expect(view.annual).toEqual({ average: '13.25', credits: '60', decision: 'Admis' })
  })

  it('drops a unit type its name already says, and keeps it where the name is silent', () => {
    const base = periodReport()
    const named = { ...base.units[0]!, unit: { fr: 'UE fondamentale 1', ar: 'الوحدة 1' } }
    const view = releveView('fr', {
      periods: [periodReport({ units: [named, base.units[0]!] })],
      annual: null,
    })

    expect(view.periods[0]?.units.map((unit) => unit.nature)).toEqual([null, 'Fondamentale'])
  })

  it('shows Arabic labels in Arabic and never invents a figure it was not given', () => {
    const view = releveView('ar', {
      periods: [periodReport({ average: null, creditsEarned: null })],
      annual: null,
    })

    expect(view.periods[0]?.name).toBe('السداسي 1')
    expect(view.periods[0]?.average).toBe(messages.ar.releve.notProvided)
    expect(view.periods[0]?.credits).toBe(messages.ar.releve.notProvided)
    expect(view.noAnnual).toBe(messages.ar.releve.noAnnual)
  })

  it('reads no period and no annual report as one Empty, and each alone as content', () => {
    expect(releveIsEmpty({ periods: [], annual: null })).toBe(true)
    expect(releveIsEmpty({ periods: [periodReport()], annual: null })).toBe(false)
    expect(releveIsEmpty({ periods: [], annual: annualReport() })).toBe(false)
  })

  it('names what is missing when one of the two reports is absent', () => {
    const view = releveView('fr', { periods: [], annual: null })

    expect(view.periods).toEqual([])
    expect(view.annual).toBeNull()
    expect(view.noPeriods).toBe(messages.fr.releve.noPeriods)
    expect(view.noAnnual).toBe(messages.fr.releve.noAnnual)
  })

  it('titles the screen and words the Empty state from the catalogue in three languages', () => {
    expect(releveText('fr')).toEqual({
      title: 'Relevé de notes',
      empty: 'Aucun bilan n’est disponible pour cette inscription.',
    })
    expect(releveText('en')).toEqual({
      title: 'Transcript',
      empty: 'No report is available for this enrolment.',
    })
    expect(releveText('ar').title).toBe('كشف النقاط')

    for (const locale of LOCALES) {
      expect(releveText(locale).title).toBe(messages[locale].releve.title)
      expect(releveText(locale).empty).toBe(messages[locale].releve.empty)
    }
  })

  it('offers no print control, because mobile has no browser print', () => {
    const view = releveView('fr', { periods: [periodReport()], annual: annualReport() })

    expect(Object.keys(view)).not.toContain('print')
    for (const locale of LOCALES) {
      expect(JSON.stringify(releveText(locale))).not.toContain(messages[locale].releve.print)
    }
  })
})
