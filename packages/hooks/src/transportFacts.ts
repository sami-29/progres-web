import type { ProgresClient, SetramCard, StudentUuid, TransportRequest } from '@progres/client'

/**
 * Kept apart from the Cartes read plan (`./cards`), so the Transport page loads this and not the plan.
 *
 * What both apps store under `keys.transportFacts(diaId)`: the Transport screen's three reads for
 * one enrollment, in one entry. Cartes reads its Transport and SETRAM cards from the same entry.
 */
export interface TransportFacts {
  readonly request: TransportRequest | null
  readonly card: SetramCard | null
  readonly wilaya: string | null
}

/** The one fetch behind `keys.transportFacts`: the three reads, together. */
export async function readTransportFacts(
  client: Pick<ProgresClient, 'getTransportRequest' | 'getSetramCard' | 'getRegistrationWilaya'>,
  uuid: StudentUuid,
  diaId: number,
): Promise<TransportFacts> {
  const [request, card, wilaya] = await Promise.all([
    client.getTransportRequest(uuid, diaId),
    client.getSetramCard(uuid, diaId),
    client.getRegistrationWilaya(diaId),
  ])
  return { request, card, wilaya }
}

/** A card with neither figure is no card: nothing is invented from an empty object. */
export const hasSetramCard = (card: SetramCard | null | undefined): card is SetramCard =>
  card != null && (card.qrCode !== null || card.expiresAt !== null)
