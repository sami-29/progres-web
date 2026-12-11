const BASE64URL =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

/**
 * Decodes without `atob`/`TextDecoder`, which Hermes does not ship. Only the numeric `exp`
 * claim is read, so byte values outside ASCII never affect the result.
 */
const decodeBase64Url = (value: string): string => {
  let bits = 0
  let buffer = 0
  let decoded = ''
  for (const character of value.replace(/=+$/, '')) {
    const index = BASE64URL.indexOf(character)
    if (index === -1) throw new Error('not base64url')
    buffer = (buffer << 6) | index
    bits += 6
    if (bits >= 8) {
      bits -= 8
      decoded += String.fromCharCode((buffer >> bits) & 0xff)
    }
  }
  return decoded
}

/** A `seconds` claim beyond this (~year 5138) is really milliseconds or corruption. */
const MAX_EXP_SECONDS = 100_000_000_000

/**
 * The Credential's own expiry claim, in epoch milliseconds. `null` when the token is absent
 * or unreadable, so the caller decides what to do instead of trusting a malformed value.
 */
export function jwtExpiry(token: string): number | null {
  const payload = token.split('.')[1]
  if (payload === undefined || payload === '') return null
  try {
    const claims: unknown = JSON.parse(decodeBase64Url(payload))
    if (typeof claims !== 'object' || claims === null) return null
    const exp = (claims as { exp?: unknown }).exp
    return typeof exp === 'number' && Number.isFinite(exp) && exp <= MAX_EXP_SECONDS
      ? exp * 1000
      : null
  } catch {
    return null
  }
}
