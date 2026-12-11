import {
  parseStoredIdentity,
  type CredentialStore,
  type SessionIdentity,
  type SessionStore,
} from '@progres/client'

/** The key of the one secure entry; keys may contain dots (expo-secure-store). */
export const SESSION_KEY = 'progres.session'

/** The part of `expo-secure-store` this store needs, so tests supply an in-memory fake. */
export interface SecureStorage {
  getItemAsync(key: string): Promise<string | null>
  setItemAsync(key: string, value: string): Promise<void>
  deleteItemAsync(key: string): Promise<void>
}

interface StoredSession {
  readonly identity: SessionIdentity | null
  readonly credential: string | null
}

const EMPTY: StoredSession = { identity: null, credential: null }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * Identity and Credential in one secure entry, so a session is written and cleared as a
 * unit. The Credential never leaves this module through `load` (ADR 0003).
 */
export function createSecureSessionStore(
  storage: SecureStorage,
): SessionStore & CredentialStore {
  const read = async (): Promise<StoredSession> => {
    let raw: string | null
    try {
      raw = await storage.getItemAsync(SESSION_KEY)
    } catch {
      // An unavailable keychain is signed out; starting the app must not crash.
      return EMPTY
    }
    if (raw === null) return EMPTY
    try {
      const value: unknown = JSON.parse(raw)
      if (!isRecord(value)) return EMPTY
      const credential =
        typeof value.credential === 'string' && value.credential !== ''
          ? value.credential
          : null
      return { identity: parseStoredIdentity(value.identity), credential }
    } catch {
      return EMPTY
    }
  }

  const write = async (next: StoredSession): Promise<void> => {
    if (next.identity === null && next.credential === null) {
      await storage.deleteItemAsync(SESSION_KEY)
      return
    }
    await storage.setItemAsync(SESSION_KEY, JSON.stringify(next))
  }

  return {
    load: async () => (await read()).identity,
    save: async (identity) => {
      await write({ ...(await read()), identity })
    },
    clear: async () => {
      await storage.deleteItemAsync(SESSION_KEY)
    },
    loadCredential: async () => (await read()).credential,
    saveCredential: async (credential) => {
      await write({ ...(await read()), credential })
    },
    clearCredential: async () => {
      await write({ ...(await read()), credential: null })
    },
  }
}
