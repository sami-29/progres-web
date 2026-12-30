import { describe, expect, it } from 'vitest'
import { qrDataUrl } from './qr'

const PAYLOAD = '/checkInscription/enrollment-12'

describe('the QR image', () => {
  it('draws the code as an SVG data URL, so a card renders it as an image', async () => {
    const url = await qrDataUrl(PAYLOAD)

    expect(url.startsWith('data:image/svg+xml')).toBe(true)
    expect(decodeURIComponent(url)).toContain('<svg')
  })
})
