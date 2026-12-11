import type { StorageLike } from '@progres/client'

/**
 * The matricule a student asked Connexion to remember on this device. Only the matricule: never
 * the password, the code or the name (ADR 0003). A deliberate sign-out erases it; a session that
 * MESRS ends keeps it, since that is when Connexion offers it again.
 */
export const REMEMBERED_MATRICULE_KEY = 'progres.remembered-matricule'

/**
 * The matricule of the student who ticked Stay signed in on this device (ADR 0008, amendment). It
 * is the consent behind the kept session and the silent sign-in, so only a ticked sign-in writes
 * it: a matricule remembered under the old "remember my matricule" box fills the field but keeps
 * the box unticked and never signs in on its own.
 */
export const STAY_SIGNED_IN_KEY = 'progres.stay-signed-in'

// Every access is wrapped: private mode and strict settings throw, and a blocked store must
// behave as "nothing saved", never break sign-in. Reaching `localStorage` at all goes through
// `browserStorage`, which is guarded the same way.

/** The saved matricule, or `null` when there is none or the store cannot be read. */
export function readRememberedMatricule(storage: StorageLike | null): string | null {
  try {
    const saved = storage?.getItem(REMEMBERED_MATRICULE_KEY)?.trim()
    return saved === undefined || saved === '' ? null : saved
  } catch {
    return null
  }
}

/** Whether the student who ticked Stay signed in on this device is this matricule. */
export function staysSignedIn(storage: StorageLike | null, matricule: string | null): boolean {
  try {
    return matricule !== null && storage?.getItem(STAY_SIGNED_IN_KEY) === matricule
  } catch {
    return false
  }
}

/**
 * Keeps the trimmed matricule and the Stay signed in consent for it; a store that refuses the
 * write keeps nothing.
 */
export function rememberMatricule(storage: StorageLike | null, matricule: string): void {
  const value = matricule.trim()
  if (value === '') {
    forgetRememberedMatricule(storage)
    return
  }
  try {
    storage?.setItem(REMEMBERED_MATRICULE_KEY, value)
    storage?.setItem(STAY_SIGNED_IN_KEY, value)
  } catch {
    // Nothing is remembered; the sign-in itself already succeeded.
  }
}

/**
 * Erases the saved matricule, and tells the browser to stop handing the saved login back without a
 * form, so Connexion cannot sign in on its own until the student signs in again with Stay signed in
 * (ADR 0008, amendment). A store that refuses the removal is left as it is.
 */
export function forgetRememberedMatricule(storage: StorageLike | null): void {
  try {
    storage?.removeItem(REMEMBERED_MATRICULE_KEY)
  } catch {
    // Nothing else can be done here; sign-in and sign-out carry on.
  }
  withdrawStay(storage)
}

/**
 * Withdraws Stay signed in and keeps the matricule: a saved password MESRS refused must not be
 * sent again on its own. The browser stops handing the login back without a form.
 */
export function withdrawStay(storage: StorageLike | null): void {
  try {
    storage?.removeItem(STAY_SIGNED_IN_KEY)
  } catch {
    // The silent sign-in then still checks the browser, which is told to stop below.
  }
  try {
    void navigator.credentials?.preventSilentAccess?.().catch(() => undefined)
  } catch {
    // No Credential Management API: there is no silent sign-in to stop.
  }
}
