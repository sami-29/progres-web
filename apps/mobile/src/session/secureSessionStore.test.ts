import { asStudentUuid, type SessionIdentity } from '@progres/client'
import { describe, expect, it } from 'vitest'
import {
  createSecureSessionStore,
  SESSION_KEY,
  type SecureStorage,
} from './secureSessionStore'

const UUID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'

const identity = (userName = 'Amina'): SessionIdentity => ({
  uuid: asStudentUuid(UUID),
  individualId: 7,
  establishmentId: 3,
  userId: 42,
  userName,
  expiresAt: 1_800_000_000_000,
})

/** The device seam: `expo-secure-store`, faked as an in-memory key-value map. */
const fakeSecureStorage = (): SecureStorage & { readonly values: Map<string, string> } => {
  const values = new Map<string, string>()
  return {
    values,
    getItemAsync: async (key) => values.get(key) ?? null,
    setItemAsync: async (key, value) => {
      values.set(key, value)
    },
    deleteItemAsync: async (key) => {
      values.delete(key)
    },
  }
}

describe('secure session store', () => {
  it('keeps the identity and the Credential in one secure entry', async () => {
    const storage = fakeSecureStorage()
    const store = createSecureSessionStore(storage)

    await store.save(identity())
    await store.saveCredential('header.payload.signature')

    expect(storage.values.has(SESSION_KEY)).toBe(true)
    expect(await store.load()).toEqual(identity())
    expect(await store.loadCredential()).toBe('header.payload.signature')
  })

  it('clears both the identity and the Credential', async () => {
    const storage = fakeSecureStorage()
    const store = createSecureSessionStore(storage)
    await store.save(identity())
    await store.saveCredential('header.payload.signature')

    await store.clear()

    expect(storage.values.has(SESSION_KEY)).toBe(false)
    expect(await store.load()).toBeNull()
    expect(await store.loadCredential()).toBeNull()
  })

  it('keeps the existing half when the other half is replaced', async () => {
    const store = createSecureSessionStore(fakeSecureStorage())
    await store.save(identity())

    await store.saveCredential('header.payload.signature')
    expect(await store.load()).toEqual(identity())

    await store.save(identity('Samir'))
    expect(await store.loadCredential()).toBe('header.payload.signature')
    expect(await store.load()).toEqual(identity('Samir'))

    await store.clearCredential()
    expect(await store.loadCredential()).toBeNull()
    expect(await store.load()).toEqual(identity('Samir'))
  })

  it('treats a corrupt entry as signed out rather than crashing', async () => {
    const storage = fakeSecureStorage()
    storage.values.set(SESSION_KEY, '{nope')
    const store = createSecureSessionStore(storage)

    await expect(store.load()).resolves.toBeNull()
    await expect(store.loadCredential()).resolves.toBeNull()
  })

  it('rejects an entry whose identity is malformed but keeps the Credential readable', async () => {
    const storage = fakeSecureStorage()
    storage.values.set(
      SESSION_KEY,
      JSON.stringify({ identity: { uuid: 'not-a-uuid' }, credential: 'header.payload.signature' }),
    )

    await expect(createSecureSessionStore(storage).load()).resolves.toBeNull()
    await expect(createSecureSessionStore(storage).loadCredential()).resolves.toBe(
      'header.payload.signature',
    )
  })

  it('never writes the Credential as the stored identity', async () => {
    const storage = fakeSecureStorage()
    const store = createSecureSessionStore(storage)
    await store.save(identity())
    await store.saveCredential('header.payload.signature')

    const raw = storage.values.get(SESSION_KEY) ?? ''
    expect(JSON.parse(raw)).toEqual({ identity: identity(), credential: 'header.payload.signature' })
    expect(JSON.stringify(await store.load())).not.toContain('header.payload.signature')
  })
})
