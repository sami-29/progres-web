export type FreshnessTier = 'settled' | 'slow' | 'live'

/** ADR 0004: Settled never refetches, Slow 24 h, Live 15 min. */
export const TIER_STALE_TIME: Readonly<Record<FreshnessTier, number>> = {
  settled: Number.POSITIVE_INFINITY,
  slow: 24 * 60 * 60 * 1000,
  live: 15 * 60 * 1000,
}

export const staleTimeFor = (tier: FreshnessTier): number => TIER_STALE_TIME[tier]

/**
 * A year that is not the current academic year cannot change, so its queries become Settled.
 * The decision waits for the current year to resolve: until then the base tier stands.
 */
export function resolveFreshnessTier(
  base: FreshnessTier,
  yearCode: string | null,
  currentYearCode: string | null,
): FreshnessTier {
  if (yearCode === null || currentYearCode === null) return base
  return yearCode === currentYearCode ? base : 'settled'
}
