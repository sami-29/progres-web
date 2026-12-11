import { describe, expect, it } from 'vitest'
import { QUERY_KEY_PREFIX } from '@progres/hooks'

describe('@progres/hooks', () => {
  it('keys the shared cache with the platform-neutral prefix (ADR 0004)', () => {
    expect(QUERY_KEY_PREFIX).toBe('progres')
  })
})
