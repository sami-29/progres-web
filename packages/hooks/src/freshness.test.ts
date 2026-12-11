import { describe, expect, it } from 'vitest'
import {
  resolveFreshnessTier,
  staleTimeFor,
  TIER_STALE_TIME,
} from '@progres/hooks'

describe('freshness tiers', () => {
  it('holds Slow data for 24 hours and Live data for 15 minutes', () => {
    expect(staleTimeFor('slow')).toBe(24 * 60 * 60 * 1000)
    expect(staleTimeFor('live')).toBe(15 * 60 * 1000)
    expect(staleTimeFor('settled')).toBe(Number.POSITIVE_INFINITY)
    expect(TIER_STALE_TIME.slow).toBe(86_400_000)
    expect(TIER_STALE_TIME.live).toBe(900_000)
  })

  it('settles a past year and leaves the current year on its own tier', () => {
    expect(resolveFreshnessTier('live', '2024-2025', '2025-2026')).toBe('settled')
    expect(resolveFreshnessTier('slow', '2024-2025', '2025-2026')).toBe('settled')
    expect(resolveFreshnessTier('live', '2025-2026', '2025-2026')).toBe('live')
  })

  it('does not settle a year before the current year has resolved', () => {
    expect(resolveFreshnessTier('live', '2024-2025', null)).toBe('live')
    expect(resolveFreshnessTier('slow', null, '2025-2026')).toBe('slow')
  })
})
