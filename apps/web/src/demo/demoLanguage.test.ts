/** @vitest-environment happy-dom */
import { cookieAuth, createProgresClient, type StorageLike } from '@progres/client'
import { afterEach, describe, expect, it } from 'vitest'
import {
  DEMO_LANGUAGE_KEY,
  DEMO_SESSION_IDENTITY,
  DEMO_UUID,
  alignDemoLanguage,
  demoFetch,
} from './demoTransport'

const memoryStorage = (): StorageLike & { readonly map: Map<string, string> } => {
  const map = new Map<string, string>()
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value)
    },
    removeItem: (key) => {
      map.delete(key)
    },
  }
}

const demoClient = () =>
  createProgresClient({
    baseUrls: { progres: '' },
    auth: cookieAuth(),
    fetch: demoFetch,
    store: {
      load: async () => DEMO_SESSION_IDENTITY,
      save: async () => undefined,
      clear: async () => undefined,
    },
  })

const onPage = (lang: string) => {
  document.documentElement.lang = lang
}

afterEach(() => {
  document.documentElement.lang = ''
})

describe('the demo in the language of the page', () => {
  it('keeps the French labels on the French page', async () => {
    onPage('fr')
    const client = demoClient()
    await client.restore()

    const [current] = await client.getEnrollments(DEMO_UUID)
    expect(current?.program.field.fr).toBe('Informatique')
  })

  it('puts English in the Latin field on the English page, and keeps the Arabic pair', async () => {
    onPage('en')
    const client = demoClient()
    await client.restore()

    const [current] = await client.getEnrollments(DEMO_UUID)
    expect(current?.program.field.fr).toBe('Computer science')
    expect(current?.program.domain.fr).toBe('Mathematics and computer science')
    expect(current?.level.fr).toBe('Bachelor year 2')
    expect(current?.institution.fr).toBe('Ahmed Ben Bella University, Oran 1')
    expect(current?.program.field.ar).toBe('إعلام آلي')
  })

  it('gives the labels MESRS sends in one language an Arabic form on the Arabic page', async () => {
    onPage('ar')
    const client = demoClient()
    await client.restore()

    const [current] = await client.getEnrollments(DEMO_UUID)
    // The Arabic pair is untouched; it was already there.
    expect(current?.program.field.ar).toBe('إعلام آلي')
    const [stay] = await client.listAccommodationRequests(DEMO_UUID)
    expect(JSON.stringify(stay)).toContain('الإقامة الجامعية السانية 2')
  })
})

describe('alignDemoLanguage', () => {
  it('notes the language on a first visit and clears nothing', async () => {
    onPage('fr')
    const storage = memoryStorage()

    await alignDemoLanguage(storage)

    expect(storage.map.get(DEMO_LANGUAGE_KEY)).toBe('fr')
  })

  it('leaves the same language alone and records a changed one', async () => {
    const storage = memoryStorage()
    onPage('fr')
    await alignDemoLanguage(storage)
    await alignDemoLanguage(storage)
    expect(storage.map.get(DEMO_LANGUAGE_KEY)).toBe('fr')

    onPage('en')
    await alignDemoLanguage(storage)
    expect(storage.map.get(DEMO_LANGUAGE_KEY)).toBe('en')
  })

  it('does nothing without storage', async () => {
    onPage('fr')
    await expect(alignDemoLanguage(null)).resolves.toBeUndefined()
  })
})
