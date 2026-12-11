/** The alphabet a data URL uses. */
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/**
 * Encodes bytes as base64 by hand: `btoa` is not promised by Expo's JavaScript runtime and
 * `Buffer` does not exist in the browser, so the client carries neither.
 */
export function base64(bytes: Uint8Array): string {
  let encoded = ''
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index] ?? 0
    const second = bytes[index + 1]
    const third = bytes[index + 2]
    const chunk = (first << 16) | ((second ?? 0) << 8) | (third ?? 0)
    encoded += ALPHABET.charAt((chunk >> 18) & 63)
    encoded += ALPHABET.charAt((chunk >> 12) & 63)
    encoded += second === undefined ? '=' : ALPHABET.charAt((chunk >> 6) & 63)
    encoded += third === undefined ? '=' : ALPHABET.charAt(chunk & 63)
  }
  return encoded
}

/** Decodes up to `maxBytes` from a base64 string, returning `null` if the input is malformed. */
export function decodeBase64Prefix(encoded: string, maxBytes: number): Uint8Array | null {
  if (encoded.length === 0 || encoded.length % 4 === 1) return null
  const padded =
    encoded.length % 4 === 0 ? encoded : encoded + '='.repeat(4 - (encoded.length % 4))
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(padded)) return null
  const out: number[] = []
  for (let index = 0; index < padded.length && out.length < maxBytes; index += 4) {
    const first = ALPHABET.indexOf(padded.charAt(index))
    const second = ALPHABET.indexOf(padded.charAt(index + 1))
    const thirdChar = padded.charAt(index + 2)
    const fourthChar = padded.charAt(index + 3)
    const third = thirdChar === '=' ? 0 : ALPHABET.indexOf(thirdChar)
    const fourth = fourthChar === '=' ? 0 : ALPHABET.indexOf(fourthChar)
    if (first < 0 || second < 0 || third < 0 || fourth < 0) return null
    const chunk = (first << 18) | (second << 12) | (third << 6) | fourth
    out.push((chunk >> 16) & 255)
    if (thirdChar !== '=' && out.length < maxBytes) out.push((chunk >> 8) & 255)
    if (fourthChar !== '=' && out.length < maxBytes) out.push(chunk & 255)
  }
  return new Uint8Array(out)
}
