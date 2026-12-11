import type { StorageLike } from '@progres/client'

/**
 * The browser's `localStorage`, or `null` where it is missing (the server render) or blocked.
 * Private mode and strict settings can throw on merely reading the property, so the lookup itself
 * is wrapped; every caller treats `null` as "nothing saved".
 */
export function browserStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}
