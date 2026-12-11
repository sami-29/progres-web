import QRCode from 'qrcode'

/**
 * The QR as an SVG data URL, so a card renders it as an image: no canvas, no extra request,
 * and no markup injected into the page.
 */
export const qrDataUrl = async (payload: string): Promise<string> => {
  const svg = await QRCode.toString(payload, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' })
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}
