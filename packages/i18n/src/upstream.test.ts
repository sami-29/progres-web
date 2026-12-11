import { describe, expect, it } from 'vitest'
import { LOCALES, messages } from '@progres/i18n'
import { createI18n } from '@progres/i18n/i18next'

/**
 * MESRS wire field names. They are data and never catalogue keys. The wire
 * field `quitus` is left out: it is also the French word the screen is named
 * after, so its presence in the French copy proves nothing.
 */
const UPSTREAM_FIELDS = [
  'recoursDemande',
  'recoursAccorde',
  'autorisationDemandeRecours',
  'libellePeriode',
  'idPeriode',
  'llPeriode',
  'NoteExamen',
  'NoteCc',
  'wilayaInscription',
]

describe('upstream text', () => {
  it('never appears in the catalogue', () => {
    const catalog = JSON.stringify(messages)
    for (const field of UPSTREAM_FIELDS) {
      expect(catalog, field).not.toContain(field)
    }
    for (const locale of LOCALES) {
      expect(Object.keys(messages[locale]).length, locale).toBeGreaterThan(0)
    }
  })

  it('is not accepted as a translation key', async () => {
    const i18n = await createI18n('fr')

    // @ts-expect-error upstream field names are not catalogue keys
    expect(i18n.t('recoursDemande')).toBe('recoursDemande')
  })
})
