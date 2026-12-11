import type { CredentialStore } from './session'

/**
 * How a platform proves who it is. Only this differs between web and mobile (ADR 0003);
 * the request logic stays in the one client.
 */
export interface AuthStrategy {
  /** Adds the Credential to a request. Cookie mode leaves that to the browser. */
  authorize(init: RequestInit): RequestInit
  /**
   * Mobile only. Puts a persisted Credential in memory before the first request and says
   * whether one exists. Local, never a network call. Web's cookie mode omits it.
   */
  restore?(): boolean | Promise<boolean>
  /** Mobile only. Keeps the Credential a sign-in yielded. */
  accept?(credential: string): void | Promise<void>
  /** Mobile only. Drops the in-memory and the stored Credential when a session ends. */
  forget?(): void | Promise<void>
  /**
   * Mobile only. A session whose local expiry is unknown cannot be enforced, so
   * `restore()` signs it out instead of trusting it.
   */
  readonly requiresExpiry?: boolean
}

/** Web: the proxy's HttpOnly cookie rides along; page scripts never see the Credential. */
export const cookieAuth = (): AuthStrategy => ({
  authorize: (init) => init,
})

/**
 * Mobile: the Credential lives in the secure store and rides on each request as the raw
 * `authorization` header MESRS expects. It is held in this closure only, never exposed.
 */
export const tokenAuth = (store: CredentialStore): AuthStrategy => {
  let credential: string | null = null
  return {
    requiresExpiry: true,
    authorize: (init) => {
      if (credential === null) return init
      const headers = new Headers(init.headers)
      headers.set('authorization', credential)
      return { ...init, headers }
    },
    restore: async () => {
      credential = await store.loadCredential()
      return credential !== null
    },
    accept: async (token) => {
      await store.saveCredential(token)
      credential = token
    },
    forget: async () => {
      credential = null
      await store.clearCredential()
    },
  }
}
