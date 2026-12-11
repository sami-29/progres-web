import { asEnrollmentId, asEnrollmentUuid, type Enrollment } from '@progres/client'
import {
  accommodationPayload,
  buildCardQrPayloads,
  inscriptionPayload,
  transportPayload,
} from '@progres/hooks'
import { describe, expect, it } from 'vitest'

const ENROLMENT_UUID = '4f2a6b0c-1111-2222-3333-444455556666'
const DIA_ID = 42

/** Only the two fields Cartes reads: the numeric id and the uuid must stay distinct. */
const enrollment = (uuid: string | null = ENROLMENT_UUID): Enrollment =>
  ({
    id: asEnrollmentId(DIA_ID),
    uuid: uuid === null ? null : asEnrollmentUuid(uuid),
  }) as Enrollment

describe('Cartes QR payloads', () => {
  it('builds each code from the enrolment uuid in the official app’s form', () => {
    // The enrolment and transport literals carry a leading slash; the accommodation one does not.
    expect(inscriptionPayload(ENROLMENT_UUID)).toBe(`/checkInscription/${ENROLMENT_UUID}`)
    expect(transportPayload(ENROLMENT_UUID)).toBe(`/checkTransport/${ENROLMENT_UUID}`)
    expect(accommodationPayload(ENROLMENT_UUID)).toBe(`checkHebergement/${ENROLMENT_UUID}`)
  })

  it('builds the enrolment and transport payloads from the enrolment uuid', () => {
    expect(buildCardQrPayloads(enrollment())).toEqual({
      inscription: `/checkInscription/${ENROLMENT_UUID}`,
      transport: `/checkTransport/${ENROLMENT_UUID}`,
      accommodation: null,
    })
  })

  it('adds the accommodation payload only when a record exists', () => {
    expect(buildCardQrPayloads(enrollment(), { hasAccommodation: true }).accommodation).toBe(
      `checkHebergement/${ENROLMENT_UUID}`,
    )
    expect(buildCardQrPayloads(enrollment(), { hasAccommodation: false }).accommodation).toBeNull()
  })

  it('never falls back to the numeric enrolment id', () => {
    const payloads = buildCardQrPayloads(enrollment(null), { hasAccommodation: true })

    expect(payloads).toEqual({ inscription: null, transport: null, accommodation: null })
    expect(JSON.stringify(payloads)).not.toContain(String(DIA_ID))
  })

  it('builds nothing when there is no enrolment to read', () => {
    expect(buildCardQrPayloads(null)).toEqual({
      inscription: null,
      transport: null,
      accommodation: null,
    })
  })
})
