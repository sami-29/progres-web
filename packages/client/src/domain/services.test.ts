import { describe, expect, it } from 'vitest'
import {
  toAccommodations,
  toPeriodReports,
  toRegistrationWilaya,
  toSetramCard,
  toTransportRequest,
  toUncapturedPayload,
  toUncapturedRows,
} from '@progres/client'

/**
 * The period report is the one captured multi-row payload of this group. Transport, SETRAM,
 * accommodation and the four Situation endpoints were empty in the only capture; their
 * non-empty shapes stay permissive and an unrecognised payload must come back as no data.
 */
describe('period reports', () => {
  const captured = {
    id: 1,
    periodeLibelleFr: 'Semestre 1',
    periodeLibelleAr: 'السداسي 1',
    niveauLibelleLongLt: 'Licence 2',
    niveauLibelleLongAr: 'ليسانس 2',
    moyenneSemestre: 12.4,
    creditAcquis: 24,
    bilanUes: [
      {
        id_bilan_session: 3,
        ueLibelleFr: 'UEF1',
        ueLibelleAr: 'و ح 1',
        ueNatureLcFr: 'Fondamentale',
        ueNatureLcAr: 'أساسية',
        moyenne: 13,
        credit: 18,
        creditAcquis: 18,
        bilanMcs: [
          {
            id_bilan_ue: 4,
            mcLibelleFr: 'Algorithmique',
            mcLibelleAr: 'الخوارزميات',
            coefficient: 3,
            moyenneGenerale: 14,
            creditObtenu: 6,
          },
        ],
      },
    ],
  }

  it('reads the period, its units and its modules by their declared keys', () => {
    const [period] = toPeriodReports([captured])

    expect(period?.period).toEqual({ fr: 'Semestre 1', ar: 'السداسي 1' })
    expect(period?.level).toEqual({ fr: 'Licence 2', ar: 'ليسانس 2' })
    expect(period?.average).toBe(12.4)
    expect(period?.creditsEarned).toBe(24)
    expect(period?.units[0]?.unit).toEqual({ fr: 'UEF1', ar: 'و ح 1' })
    expect(period?.units[0]?.nature).toEqual({ fr: 'Fondamentale', ar: 'أساسية' })
    expect(period?.units[0]?.credits).toBe(18)
    expect(period?.units[0]?.modules[0]).toEqual({
      module: { fr: 'Algorithmique', ar: 'الخوارزميات' },
      coefficient: 3,
      average: 14,
      credits: 6,
    })
  })

  it('reads null and [] as the same empty, and an unknown row as no row', () => {
    expect(toPeriodReports(null)).toEqual([])
    expect(toPeriodReports(undefined)).toEqual([])
    expect(toPeriodReports([])).toEqual([])
    expect(toPeriodReports('nope' as never)).toEqual([])
    expect(toPeriodReports([{ foo: 'bar' }])).toEqual([])
  })

  it('keeps a real zero and a missing figure as null, never a zeroed shell', () => {
    const [period] = toPeriodReports([{ ...captured, moyenneSemestre: 0, creditAcquis: null }])

    expect(period?.average).toBe(0)
    expect(period?.creditsEarned).toBeNull()
  })
})

describe('the transport request', () => {
  it('reads the declared fields of a request', () => {
    const request = toTransportRequest({
      id: 3,
      dateDemandeTransport: '2026-10-01',
      dateExpirationCardSetram: '2027-10-01',
      qrCodeCardSetram: 'SETRAM/abc',
      transportPayed: true,
    })

    expect(request).toEqual({
      id: 3,
      requestedAt: '2026-10-01',
      cardExpiresAt: '2027-10-01',
      qrCode: 'SETRAM/abc',
      paid: true,
    })
  })

  it('reads no request for null, an empty object or an unknown payload', () => {
    expect(toTransportRequest(null)).toBeNull()
    expect(toTransportRequest(undefined)).toBeNull()
    expect(toTransportRequest({})).toBeNull()
    expect(toTransportRequest({ foo: 'bar' })).toBeNull()
  })

  it('keeps transportPayed null when MESRS did not answer a boolean', () => {
    expect(toTransportRequest({ transportPayed: null })?.paid).toBeNull()
    expect(toTransportRequest({ transportPayed: 'yes' })?.paid).toBeNull()
    expect(toTransportRequest({ transportPayed: false })?.paid).toBe(false)
  })
})

describe('the SETRAM card', () => {
  it('reads the two fields the transport request declares and the card infers', () => {
    expect(
      toSetramCard({ qrCodeCardSetram: 'SETRAM/abc', dateExpirationCardSetram: '2027-10-01' }),
    ).toEqual({ qrCode: 'SETRAM/abc', expiresAt: '2027-10-01' })
  })

  it('invents nothing: null, an empty object and an unknown payload are no card', () => {
    expect(toSetramCard(null)).toBeNull()
    expect(toSetramCard({})).toBeNull()
    expect(toSetramCard({ foo: 'bar' })).toBeNull()
  })
})

describe('the accommodation record', () => {
  it('reads the declared fields and keeps a missing pavilion null', () => {
    const rows = toAccommodations([
      {
        anneeAcademiqueLibelleFr: '2025-2026',
        llPrestataire: 'ONOU',
        llResidence: 'Résidence A',
        pavillonAffecte: null,
      },
    ])

    expect(rows).toEqual([
      {
        year: '2025-2026',
        provider: 'ONOU',
        residence: 'Résidence A',
        pavilion: null,
      },
    ])
  })

  it('drops a row whose shape is unknown instead of inventing its fields', () => {
    expect(toAccommodations(null)).toEqual([])
    expect(toAccommodations(undefined)).toEqual([])
    expect(toAccommodations([{ foo: 'bar' }])).toEqual([])
  })
})

describe('endpoints with no captured non-empty shape', () => {
  it('reads null and [] as the same empty for the row endpoints', () => {
    expect(toUncapturedRows(null)).toBeNull()
    expect(toUncapturedRows(undefined)).toBeNull()
    expect(toUncapturedRows([])).toBeNull()
    expect(toUncapturedRows('nope' as never)).toBeNull()
  })

  it('carries a non-empty row set without naming a field', () => {
    expect(toUncapturedRows([{ foo: 'bar' }])).toEqual([{ foo: 'bar' }])
  })

  it('reads null and an empty object as no payload for the object endpoints', () => {
    expect(toUncapturedPayload(null)).toBeNull()
    expect(toUncapturedPayload(undefined)).toBeNull()
    expect(toUncapturedPayload({})).toBeNull()
    expect(toUncapturedPayload({ foo: 'bar' })).toEqual({ foo: 'bar' })
  })
})

describe('the wilaya of registration', () => {
  it('is the bare JSON string the contract captures', () => {
    expect(toRegistrationWilaya('16')).toBe('16')
  })

  it('is null for anything that is not a non-empty string', () => {
    expect(toRegistrationWilaya(null)).toBeNull()
    expect(toRegistrationWilaya('')).toBeNull()
    expect(toRegistrationWilaya(16 as never)).toBeNull()
    expect(toRegistrationWilaya({ code: '16' } as never)).toBeNull()
  })
})
