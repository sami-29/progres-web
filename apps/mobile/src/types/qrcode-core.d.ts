/**
 * The QR encoder's own core module, imported directly: `qrcode`'s entry point pulls its canvas,
 * PNG and filesystem renderers, which a phone neither has nor needs. The core is plain
 * JavaScript and returns the module matrix the screen draws itself — no native module, no
 * dependency beyond the one the web app already uses.
 */
declare module 'qrcode/lib/core/qrcode' {
  export interface QrBitMatrix {
    readonly size: number
    /** Row-major module values: `1` is dark, `0` is light. */
    readonly data: Uint8Array
  }

  export interface QrSymbol {
    readonly modules: QrBitMatrix
  }

  export interface QrCreateOptions {
    readonly errorCorrectionLevel?: 'low' | 'medium' | 'quartile' | 'high' | 'L' | 'M' | 'Q' | 'H'
    readonly maskPattern?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7
    readonly toSJISFunc?: (codePoint: string) => number
  }

  const QRCode: {
    create(text: string, options?: QrCreateOptions): QrSymbol
  }

  export default QRCode
}
