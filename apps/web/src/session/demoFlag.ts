import type { FetchLike, StorageLike } from '@progres/client'
import { browserStorage } from './browserStorage'

/** Stored while Demo mode is active (`GLOSSARY.md`). Never holds a Credential. */
export const DEMO_MODE_KEY = 'progres.demo'

/** Whether this browser is currently running Demo mode. Safe under blocked storage. */
export function isDemoMode(storage?: StorageLike | null): boolean {
  const store = storage === undefined ? browserStorage() : storage
  if (store === null) return false
  try {
    return store.getItem(DEMO_MODE_KEY) === '1'
  } catch {
    return false
  }
}

export function setDemoMode(storage?: StorageLike | null): void {
  const store = storage === undefined ? browserStorage() : storage
  if (store === null) return
  try {
    store.setItem(DEMO_MODE_KEY, '1')
  } catch {
    // Blocked storage: Demo mode cannot persist across pages.
  }
}

export function clearDemoMode(storage?: StorageLike | null): void {
  const store = storage === undefined ? browserStorage() : storage
  if (store === null) return
  try {
    store.removeItem(DEMO_MODE_KEY)
  } catch {
    // Blocked storage: nothing to remove.
  }
}

let demoModule: Promise<typeof import('../demo/demoTransport')> | null = null

/** The fixture transport, loaded only when Demo mode is active (ADR 0009). */
const loadDemo = () => (demoModule ??= import('../demo/demoTransport'))

/**
 * Dynamically loads the fixture transport only when Demo mode is active, so non-demo first loads
 * stay within the 48 KiB / 64 KiB Brotli page-weight budgets (ADR 0009).
 */
export const lazyDemoFetch: FetchLike = async (input, init) =>
  (await loadDemo()).demoFetch(input, init)

/** Drops the demo's cached answers when they were filled in another language (see the module). */
export const alignDemoLanguage = async (storage?: StorageLike | null): Promise<void> =>
  (await loadDemo()).alignDemoLanguage(storage)
