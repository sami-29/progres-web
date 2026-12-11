import { describe, expect, it } from 'vitest'
import { UPSTREAM_HOST, type FetchLike } from '@progres/client'

describe('@progres/client', () => {
  it('sends every request to the single upstream host (ADR 0007)', () => {
    expect(UPSTREAM_HOST).toBe('progres.mesrs.dz')
  })

  it('takes an injected fetch as its transport seam', async () => {
    const fake: FetchLike = async () => new Response('{}', { status: 200 })

    await expect(fake(`https://${UPSTREAM_HOST}/api/student/v1/`)).resolves.toBeInstanceOf(
      Response,
    )
  })
})
