import { toDischarge, type Discharge, type WireDischarge } from '@progres/client'
import { LOCALES, messages } from '@progres/i18n'
import { describe, expect, it } from 'vitest'
import { DISCHARGE_LEVELS, QUITUS_STATES, quitusText, quitusView } from './quitus'

const discharge = (overrides: Partial<Discharge> = {}): Discharge => ({
  department: { status: 'cleared', rejectionReason: null },
  faculty: { status: 'blocked', rejectionReason: 'Dossier incomplet' },
  library: { status: 'unknown', rejectionReason: null },
  residence: { status: 'cleared', rejectionReason: null },
  scholarship: { status: 'unknown', rejectionReason: null },
  ...overrides,
})

describe('mobile Quitus', () => {
  it('declares the same states as the web certificate', () => {
    expect(QUITUS_STATES).toEqual([
      'loading',
      'empty',
      'error',
      'cached',
      'ready',
      'saved-copy',
      'gated',
    ])
  })

  it('shows the five sit_* levels in the order the inventory names them', () => {
    expect(DISCHARGE_LEVELS).toEqual([
      'department',
      'faculty',
      'library',
      'residence',
      'scholarship',
    ])

    const view = quitusView('fr', discharge())

    expect(view.rows.map((row) => row.label)).toEqual([
      'Département',
      'Faculté',
      'Bibliothèque',
      'Hébergement',
      'Bourse',
    ])
  })

  it('words each status in the language of the screen, with the rejection reason as data', () => {
    expect(quitusView('fr', discharge()).rows.map((row) => row.status)).toEqual([
      messages.fr.discharge.cleared,
      messages.fr.discharge.blocked,
      messages.fr.discharge.unknown,
      messages.fr.discharge.cleared,
      messages.fr.discharge.unknown,
    ])
    expect(quitusView('en', discharge()).rows[1]?.status).toBe('Refused')
    expect(quitusView('ar', discharge()).rows[1]?.status).toBe('مرفوضة')

    const blocked = quitusView('fr', discharge()).rows[1]
    expect(blocked?.reason).toBe('Dossier incomplet')
    expect(quitusView('fr', discharge()).rows[0]?.reason).toBeNull()
  })

  it('takes the certificate from the first element of the array MESRS answers', () => {
    const wire = [
      {
        sit_dep: true,
        sit_dep_motif_rejet: null,
        sit_bf: false,
        sit_bf_motif_rejet: 'Dossier incomplet',
      } as WireDischarge,
    ]

    const unwrapped = toDischarge(wire)
    expect(unwrapped).not.toBeNull()

    const view = quitusView('fr', unwrapped as Discharge)
    expect(view.rows[0]?.status).toBe(messages.fr.discharge.cleared)
    expect(view.rows[1]?.status).toBe(messages.fr.discharge.blocked)
    expect(view.rows[1]?.reason).toBe('Dossier incomplet')
  })

  it('titles the screen and words the Empty state from the catalogue in three languages', () => {
    expect(quitusText('fr')).toEqual({
      title: 'Quitus',
      empty: 'Aucun quitus n’est disponible pour cette inscription.',
    })
    expect(quitusText('en')).toEqual({
      title: 'Clearance',
      empty: 'No clearance is available for this enrolment.',
    })
    expect(quitusText('ar').title).toBe('براءة الذمة')

    for (const locale of LOCALES) {
      expect(quitusText(locale).title).toBe(messages[locale].discharge.title)
      expect(quitusText(locale).empty).toBe(messages[locale].discharge.empty)
    }
  })

  it('offers no print or export control, because mobile has neither', () => {
    const view = quitusView('fr', discharge())

    expect(Object.keys(view)).not.toContain('print')
    for (const locale of LOCALES) {
      expect(JSON.stringify(quitusText(locale))).not.toContain(messages[locale].discharge.print)
    }
  })
})
