import type { StorageLike } from '@progres/client'

/** An in-memory `localStorage`, with its entries open to the test. */
export const memoryStorage = (): StorageLike & { readonly values: Map<string, string> } => {
  const values = new Map<string, string>()
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value)
    },
    removeItem: (key) => {
      values.delete(key)
    },
  }
}

const refuse = (): never => {
  throw new DOMException('blocked', 'SecurityError')
}

/** A browser that blocks storage: private mode or strict settings. */
export const blockedStorage = (): StorageLike => ({
  getItem: refuse,
  setItem: refuse,
  removeItem: refuse,
})

/**
 * Makes reading the `localStorage` property itself throw, as some browsers do when site data is
 * blocked. Returns the function that puts the original back.
 */
export const blockLocalStorageProperty = (): (() => void) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: refuse })
  return () => {
    if (original === undefined) Reflect.deleteProperty(globalThis, 'localStorage')
    else Object.defineProperty(globalThis, 'localStorage', original)
  }
}
