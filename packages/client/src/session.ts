import { asStudentUuid, isStudentUuid, type StudentUuid } from './domain/ids'

/**
 * The non-secret facts a sign-in yields. The Credential is never part of it (ADR 0003):
 * on web the proxy holds it in an HttpOnly cookie, and app code reads only this.
 */
export interface SessionIdentity {
  readonly uuid: StudentUuid
  readonly individualId: number | null
  readonly establishmentId: number | null
  readonly userId: number | null
  readonly userName: string | null
  /**
   * The matricule the student typed at sign-in. It is the only identifier the student card can
   * show; a stored identity from before this field reads back as `null`.
   */
  readonly matricule?: string | null
  /** Epoch milliseconds, taken from the Credential's JWT `exp` claim. */
  readonly expiresAt: number | null
}

/** Load, save, clear. Web holds identity only; mobile adds the Credential (ADR 0003). */
export interface SessionStore {
  load(): SessionIdentity | null | Promise<SessionIdentity | null>
  save(identity: SessionIdentity): void | Promise<void>
  clear(): void | Promise<void>
}

/**
 * Mobile only: secure storage keeps the Credential beside the identity, so `tokenAuth`
 * can put it on requests. App code never reads it; only the auth strategy does.
 */
export interface CredentialStore {
  loadCredential(): string | null | Promise<string | null>
  saveCredential(credential: string): void | Promise<void>
  clearCredential(): void | Promise<void>
}

/** The part of `localStorage` the browser store needs, so tests can supply their own. */
export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export const SESSION_STORAGE_KEY = 'progres.session'

/** A session stops being usable this long before its Credential expires (ADR 0003). */
export const SESSION_EXPIRY_MARGIN_MS = 60_000

/**
 * Web only: a session nobody has used for this long ends the way a 401 ends it (ADR 0003). The
 * web client records the last activity under its own key; mobile never reads this.
 */
export const SESSION_IDLE_LIMIT_MS = 30 * 60_000

/**
 * The presence and expiry rule for one stored entry, already parsed from JSON: a valid uuid,
 * and an expiry (when there is one) beyond the margin. Restore applies it, and a page head
 * script can inline it with `String(sessionIsLive)` before any bundle loads, so it must stay
 * self-contained: no import, no outer constant (the margin is written out; a test pins it).
 */
export function sessionIsLive(value: unknown, nowMs: number): boolean {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const entry = value as { readonly uuid?: unknown; readonly expiresAt?: unknown }
  if (
    typeof entry.uuid !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(entry.uuid)
  ) {
    return false
  }
  if (typeof entry.expiresAt !== 'number') return true
  return entry.expiresAt - 60_000 > nowMs
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Validates one stored entry. A corrupt one is signed out, never a partial identity. */
export function parseStoredIdentity(value: unknown): SessionIdentity | null {
  if (!isRecord(value) || typeof value.uuid !== 'string' || !isStudentUuid(value.uuid)) {
    return null
  }
  const number = (field: unknown): number | null => (typeof field === 'number' ? field : null)
  return {
    uuid: asStudentUuid(value.uuid),
    individualId: number(value.individualId),
    establishmentId: number(value.establishmentId),
    userId: number(value.userId),
    userName: typeof value.userName === 'string' ? value.userName : null,
    // Kept out of the parsed shape when absent, so an older entry round-trips unchanged.
    ...(typeof value.matricule === 'string' ? { matricule: value.matricule } : {}),
    expiresAt: number(value.expiresAt),
  }
}

/** Identity only, in `localStorage`. A corrupt entry is treated as signed out. */
export function browserSessionStore(
  storage: StorageLike = globalThis.localStorage,
): SessionStore {
  return {
    load: () => {
      const raw = storage.getItem(SESSION_STORAGE_KEY)
      if (raw === null) return null
      try {
        return parseStoredIdentity(JSON.parse(raw))
      } catch {
        return null
      }
    },
    save: (identity) => {
      storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(identity))
    },
    clear: () => {
      storage.removeItem(SESSION_STORAGE_KEY)
    },
  }
}
