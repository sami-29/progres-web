/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from 'vitest'
import { browserStorage } from './browserStorage'
import { blockLocalStorageProperty } from './storage.fixtures'

let restore: (() => void) | null = null

afterEach(() => {
  restore?.()
  restore = null
})

describe('the browser storage accessor', () => {
  it('returns the page’s localStorage', () => {
    expect(browserStorage()).toBe(localStorage)
  })

  it('returns null when reading the localStorage property throws', () => {
    restore = blockLocalStorageProperty()
    expect(browserStorage()).toBeNull()
  })
})
