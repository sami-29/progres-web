import QRCode from 'qrcode/lib/core/qrcode'

/**
 * One QR code as a grid a React Native `View` can paint. The payload forms are shared with the
 * web app (`packages/hooks/src/cards.ts`); only the drawing differs.
 */
export interface QrSymbol {
  /** Modules per side; a real code is at least 21. */
  readonly size: number
  /** Row-major, `true` for a dark module. */
  readonly modules: readonly boolean[]
}

/**
 * Encode a payload without a canvas or a native module. `errorCorrectionLevel: 'M'` matches the
 * web renderer's choice so both platforms produce the same symbol for the same payload.
 */
export function qrSymbol(payload: string): QrSymbol {
  const code = QRCode.create(payload, { errorCorrectionLevel: 'M' })
  const { size, data } = code.modules
  const modules = new Array<boolean>(size * size)
  for (let index = 0; index < modules.length; index += 1) {
    modules[index] = data[index] === 1
  }
  return { size, modules }
}
