import { asEnrollmentId, asEnrollmentUuid, type Enrollment } from '@progres/client'
import {
  accommodationPayload,
  buildCardQrPayloads,
  confirmedCards,
  hasSetramCard,
  inscriptionPayload,
  transportPayload,
} from '@progres/hooks'
import { describe, expect, it } from 'vitest'

const ENROLLMENT_UUID = '4f2a6b0c-1111-2222-3333-444455556666'
const DIA_ID = 42

/** Only the two fields Cartes reads: the numeric id and the uuid must stay distinct. */
const enrollment = (uuid: string | null = ENROLLMENT_UUID): Enrollment =>
  ({
    id: asEnrollmentId(DIA_ID),
    uuid: uuid === null ? null : asEnrollmentUuid(uuid),
  }) as Enrollment

describe('Cartes QR payloads', () => {
  it('builds each code from the enrollment uuid in the official app’s form', () => {
    // The enrollment and transport literals carry a leading slash; the accommodation one does not.
    expect(inscriptionPayload(ENROLLMENT_UUID)).toBe(`/checkInscription/${ENROLLMENT_UUID}`)
    expect(transportPayload(ENROLLMENT_UUID)).toBe(`/checkTransport/${ENROLLMENT_UUID}`)
    expect(accommodationPayload(ENROLLMENT_UUID)).toBe(`checkHebergement/${ENROLLMENT_UUID}`)
  })

  it('builds the enrollment and transport payloads from the enrollment uuid', () => {
    expect(buildCardQrPayloads(enrollment())).toEqual({
      inscription: `/checkInscription/${ENROLLMENT_UUID}`,
      transport: `/checkTransport/${ENROLLMENT_UUID}`,
      accommodation: null,
    })
  })

  it('adds the accommodation payload only when a record exists', () => {
    expect(buildCardQrPayloads(enrollment(), { hasAccommodation: true }).accommodation).toBe(
      `checkHebergement/${ENROLLMENT_UUID}`,
    )
    expect(buildCardQrPayloads(enrollment(), { hasAccommodation: false }).accommodation).toBeNull()
  })

  it('never falls back to the numeric enrollment id', () => {
    const payloads = buildCardQrPayloads(enrollment(null), { hasAccommodation: true })

    expect(payloads).toEqual({ inscription: null, transport: null, accommodation: null })
    expect(JSON.stringify(payloads)).not.toContain(String(DIA_ID))
  })

  it('builds nothing when there is no enrollment to read', () => {
    expect(buildCardQrPayloads(null)).toEqual({
      inscription: null,
      transport: null,
      accommodation: null,
    })
  })
})

describe('the cards an account has', () => {
  const setram = { qrCode: 'SETRAM-QR-1', expiresAt: '2027-06-30' }

  it('shows the transport card only when MESRS says transport is paid', () => {
    expect(confirmedCards({ transportRequest: { paid: true }, setram: null, accommodation: [] })).toEqual({
      transport: true,
      setram: null,
      accommodation: false,
    })
    // Unpaid, unanswered and never read are all "no card": nothing is guessed.
    expect(confirmedCards({ transportRequest: { paid: false }, setram: null, accommodation: null }).transport).toBe(false)
    expect(confirmedCards({ transportRequest: { paid: null }, setram: null, accommodation: null }).transport).toBe(false)
    expect(confirmedCards({ transportRequest: undefined, setram: undefined, accommodation: undefined }).transport).toBe(false)
  })

  it('shows the SETRAM card only when MESRS holds one with a code or a date', () => {
    expect(confirmedCards({ transportRequest: null, setram, accommodation: null }).setram).toEqual(setram)
    expect(
      confirmedCards({ transportRequest: null, setram: { qrCode: null, expiresAt: null }, accommodation: null }).setram,
    ).toBeNull()
    expect(hasSetramCard({ qrCode: null, expiresAt: '2027-06-30' })).toBe(true)
    expect(hasSetramCard(null)).toBe(false)
  })

  it('shows the accommodation card only when a residence record exists', () => {
    expect(confirmedCards({ transportRequest: null, setram: null, accommodation: [{ id: 1 }] }).accommodation).toBe(true)
    expect(confirmedCards({ transportRequest: null, setram: null, accommodation: [] }).accommodation).toBe(false)
  })
})
