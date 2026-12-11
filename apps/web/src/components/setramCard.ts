import type { SetramCard } from '@progres/client'

/** A card with neither figure is no card: nothing is invented from an empty object. */
export const hasSetramCard = (card: SetramCard | null | undefined): card is SetramCard =>
  card != null && (card.qrCode !== null || card.expiresAt !== null)
