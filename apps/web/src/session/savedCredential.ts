/**
 * The browser's own password store, through the Credential Management API (Chrome and Edge,
 * Android included). A student who ticks Stay signed in is offered to save their login there, and
 * when the Credential expires Connexion asks the browser for it and signs in again without the
 * form (ADR 0008, amendment). The site never stores the password: the browser keeps it, hands it
 * only to this origin, and the student can delete it from the browser at any time. Firefox and
 * Safari have no such API; there everything here does nothing and the browser's autofill remains.
 * Signing out stops the silent sign-in through `forgetRememberedMatricule`, which every page has.
 */

interface SavedPassword {
  readonly id: string
  readonly password: string
}

interface PasswordCredentialConstructor {
  new (data: { id: string; password: string }): Credential
}

/** The constructor, where the browser has one. */
const passwordCredential = (): PasswordCredentialConstructor | null => {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return null
  if (navigator.credentials === undefined) return null
  const constructor = (window as unknown as { PasswordCredential?: PasswordCredentialConstructor })
    .PasswordCredential
  return constructor ?? null
}

/** Whether this browser can hand a saved password back without a form. */
export const canSignInSilently = (): boolean => passwordCredential() !== null

/** How long a save waits before the page moves on; the browser's own prompt outlives the page. */
const SAVE_WAIT_MS = 1_500

/** Offers the browser to save the login. A refusal, or no API, costs nothing. */
export async function saveCredential(id: string, password: string): Promise<void> {
  const Constructor = passwordCredential()
  if (Constructor === null) return
  try {
    await Promise.race([
      navigator.credentials.store(new Constructor({ id, password })),
      new Promise((resolve) => setTimeout(resolve, SAVE_WAIT_MS)),
    ])
  } catch {
    // Refused or unsupported: the student signs in with the form next time.
  }
}

/**
 * The saved login for this matricule, asked for without any browser UI. Null when there is none,
 * when it belongs to another matricule, or when the student turned silent access off (signing
 * out does).
 */
export async function savedCredential(matricule: string): Promise<SavedPassword | null> {
  if (passwordCredential() === null) return null
  try {
    const found = (await navigator.credentials.get({
      password: true,
      mediation: 'silent',
    } as CredentialRequestOptions)) as (Credential & { password?: unknown }) | null
    if (found === null || found.type !== 'password') return null
    if (found.id !== matricule || typeof found.password !== 'string') return null
    return { id: found.id, password: found.password }
  } catch {
    return null
  }
}

/**
 * When Connexion last signed in on its own, in this tab. A silent sign-in whose session ends at
 * once (an account MESRS refuses after login, a CGU loop) brings the student straight back here;
 * the next try waits this long, so it can never loop.
 */
const ATTEMPT_KEY = 'progres.silent-sign-in'
export const SILENT_RETRY_MS = 5 * 60_000

export function silentSignInAllowed(nowMs: number): boolean {
  try {
    const last = Number(sessionStorage.getItem(ATTEMPT_KEY))
    return !(Number.isFinite(last) && last > 0 && nowMs - last < SILENT_RETRY_MS && last <= nowMs)
  } catch {
    return false
  }
}

export function markSilentSignIn(nowMs: number): void {
  try {
    sessionStorage.setItem(ATTEMPT_KEY, String(nowMs))
  } catch {
    // Without the mark, `silentSignInAllowed` already said no.
  }
}
