import type { Enrollment } from '@progres/client'

/** The three payloads the Cartes screen renders; a null is "do not show this code". */
export interface CardQrPayloads {
  readonly inscription: string | null
  readonly transport: string | null
  readonly accommodation: string | null
}

export interface CardQrOptions {
  /** The hébergement card is shown only when a cached accommodation record exists. */
  readonly hasAccommodation?: boolean
}

/**
 * The official app's payload forms (inventory, "QR contract", `docs/specs/qr-payloads.md`):
 * `/checkInscription/<dia.uuid>` and `/checkTransport/<dia.uuid>` are bundle literals. Each is
 * built from the enrolment's own uuid, never the numeric id.
 */
export const inscriptionPayload = (uuid: string): string => `/checkInscription/${uuid}`

/** The transport code; the official literal carries the leading slash too. */
export const transportPayload = (uuid: string): string => `/checkTransport/${uuid}`

/**
 * The accommodation code is an undocumented guess: the official app emits a literal with no
 * leading slash, and its argument was never captured. Do not change it without a scanner check.
 */
export const accommodationPayload = (uuid: string): string => `checkHebergement/${uuid}`

/** The three forms for one enrolment; a null uuid is "do not show this code". */
export function buildCardQrPayloads(
  enrollment: Pick<Enrollment, 'uuid'> | null | undefined,
  options: CardQrOptions = {},
): CardQrPayloads {
  const uuid = enrollment?.uuid ?? null
  if (uuid === null) {
    return { inscription: null, transport: null, accommodation: null }
  }
  return {
    inscription: inscriptionPayload(uuid),
    transport: transportPayload(uuid),
    accommodation: options.hasAccommodation === true ? accommodationPayload(uuid) : null,
  }
}
