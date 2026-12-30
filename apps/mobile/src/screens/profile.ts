import type { Enrollment, LocalizedText, Student, StudentUuid } from '@progres/client'
import {
  createStudentKeys,
  resolveScreenState,
  staleTimeFor,
  type ScreenQueryResult,
  type SessionState,
  type StudentKeys,
} from '@progres/hooks'
import { formatDate, LOCALES, interpolate, messages, pickLocalized, type Direction, type Locale } from '@progres/i18n'
import { cachedStudentKeys } from '../cache/savedCopy'
import type { LanguageSwitch } from '../i18n/locale'
import { fullName, initialsOf } from './identity'
import { readThroughCache, type MobileQueryClient } from './read'

/** The three reads Profil makes; `ProgresClient` satisfies it. */
export interface ProfileClient {
  getStudent(uuid: StudentUuid): Promise<Student>
  /** A `data:` URL, or `null` when MESRS has no photo on file. */
  getStudentPhoto(uuid: StudentUuid): Promise<string | null>
  getEnrollments(uuid: StudentUuid): Promise<Enrollment[]>
  /** Whether the account has two-factor on, by its sign-in name; Profil only reports it. */
  getMfaStatus?(username: string): Promise<boolean>
}

export interface ProfileLabels {
  readonly noPhoto: string
  readonly noName: string
  readonly establishment: string
  readonly noEstablishment: string
  readonly language: string
  readonly twoFactor: string
  readonly signOut: string
  readonly signOutQuestion: string
  readonly signOutDetail: string
  readonly cancel: string
  readonly signingOut: string
}

export type ProfileModel = {
  readonly state: 'loading' | 'empty' | 'error' | 'cached' | 'saved-copy' | 'ready'
  readonly locale: Locale
  readonly dir: Direction
  readonly title: string
  readonly name: string | null
  /** At most two letters; the card shows them only when MESRS has no photo. */
  readonly initials: string | null
  readonly showInitials: boolean
  readonly photo: string | null
  readonly establishment: string | null
  readonly labels: ProfileLabels
  readonly languages: readonly { readonly value: Locale; readonly label: string }[]
  /** The entry point only: #46 builds the screen and is blocked on a live capture. */
  readonly twoFactor: {
    readonly label: string
    readonly available: boolean
    /** "Activée" or "Désactivée", as the web says it; `null` while MESRS has not answered. */
    readonly status: string | null
  }
  readonly confirming: boolean
  readonly signingOut: boolean
  readonly canSignOut: boolean
  readonly banner: string | null
  readonly error: string | null
  readonly retry: string
}

export interface ProfileDeps {
  /** Absent in a Saved copy: the cache answers, the client is never asked. */
  readonly client?: ProfileClient
  readonly uuid: StudentUuid | null
  /** The sign-in name the two-factor read asks about; `null` in a Saved copy. */
  readonly username?: string | null
  readonly session: SessionState
  readonly queryClient: MobileQueryClient
  readonly language: LanguageSwitch
  /**
   * The deliberate logout. The Profil screen passes `() => shell.logout()`, never
   * `endSession()` alone: only the shell's logout also wipes the Saved copy (ADR 0004, #48).
   */
  readonly signOut: () => Promise<void>
  /** #46 has not shipped its screen, so the entry point is visible but not yet openable. */
  readonly twoFactorAvailable?: boolean
  readonly online?: boolean
  readonly now?: () => number
}

export interface ProfileController {
  model(): ProfileModel
  subscribe(listener: (model: ProfileModel) => void): () => void
  load(): Promise<ProfileModel>
  askSignOut(): void
  cancelSignOut(): void
  confirmSignOut(): Promise<void>
  changeLanguage(locale: Locale): void
  dispose(): void
}

const newestEstablishment = (enrollments: readonly Enrollment[]): LocalizedText | null => {
  const newest = [...enrollments].sort((a, b) =>
    (b.yearCode ?? '').localeCompare(a.yearCode ?? ''),
  )[0]
  return newest?.institution ?? null
}

/**
 * Profil: identity, photo or initials, establishment, the language switch and the sign-out
 * confirmation. The switch is the app-wide `LanguageSwitch`, so Arabic applies to every tab in
 * the same tick — text and direction — without a reload or an app restart.
 */
export function createProfileController(deps: ProfileDeps): ProfileController {
  const staleTime = staleTimeFor('slow')
  let phase: ScreenQueryResult<Student> = { status: 'pending' }
  let photo: string | null = null
  // Both languages, so a language switch on this screen renames it without another read.
  let establishment: LocalizedText | null = null
  let twoFactorOn: boolean | null = null
  let confirming = false
  let signingOut = false
  let disposed = false
  const listeners = new Set<(model: ProfileModel) => void>()

  const keys = (): StudentKeys | null =>
    deps.uuid === null ? cachedStudentKeys(deps.queryClient) : createStudentKeys(deps.uuid)

  const state = (locale: Locale): ProfileModel['state'] => {
    const online = deps.online ?? true
    const resolved = resolveScreenState<Student>({
      query: phase,
      session: deps.session,
      online,
      now: deps.now?.() ?? Date.now(),
      staleTime,
      platform: 'mobile',
    })
    if (resolved.kind === 'loading' || resolved.kind === 'error') return resolved.kind
    if (resolved.kind === 'saved-copy') return 'saved-copy'
    if (resolved.kind === 'gated') return 'error'
    if (resolved.kind === 'empty') return 'empty'
    const name = resolved.data === null ? null : fullName(resolved.data, locale)
    const hasPhoto = resolved.data !== null && photo !== null
    if (resolved.kind === 'ready') {
      // The inventory's Empty for Profil is a missing photo or a missing name.
      return name === null || !hasPhoto ? 'empty' : 'ready'
    }
    return 'cached'
  }

  const model = (): ProfileModel => {
    const language = deps.language.state()
    const locale = language.locale
    const copy = messages[locale]
    const self = copy.profil
    const currentState = state(locale)
    const student = phase.data ?? null
    const name = student === null ? null : fullName(student, locale)
    const online = deps.online ?? true
    const now = deps.now?.() ?? Date.now()

    const resolved = resolveScreenState<Student>({
      query: phase,
      session: deps.session,
      online,
      now,
      staleTime,
      platform: 'mobile',
    })
    const fetchedAt = resolved.kind === 'cached' ? resolved.fetchedAt : null
    const banner =
      resolved.kind === 'cached'
        ? interpolate(
            resolved.reason === 'offline' ? self.cachedOffline : self.cachedStale,
            { date: formatDate(locale, fetchedAt ?? now) },
          )
        : null

    return {
      state: currentState,
      locale,
      dir: language.dir,
      title: self.title,
      name,
      initials: name === null ? null : initialsOf(name),
      showInitials: name !== null && photo === null,
      photo,
      establishment: pickLocalized(establishment, locale),
      labels: {
        noPhoto: self.noPhoto,
        noName: self.noName,
        establishment: self.establishment,
        noEstablishment: self.noEstablishment,
        language: self.language,
        twoFactor: self.twoFactor,
        signOut: self.signOut,
        signOutQuestion: self.signOutQuestion,
        signOutDetail: self.signOutDetail,
        cancel: self.cancel,
        signingOut: self.signingOut,
      },
      languages: LOCALES.map((value) => ({ value, label: copy.languages[value] })),
      twoFactor: {
        label: self.twoFactor,
        available: deps.twoFactorAvailable === true,
        status: twoFactorOn === null ? null : twoFactorOn ? self.twoFactorOn : self.twoFactorOff,
      },
      confirming,
      signingOut,
      canSignOut: deps.session === 'live',
      banner,
      error:
        currentState === 'error'
          ? online
            ? self.errorDetail
            : self.offlineDetail
          : null,
      retry: copy.state.retry,
    }
  }

  const emit = (): void => {
    if (disposed) return
    const next = model()
    for (const listener of [...listeners]) listener(next)
  }

  const unsubscribeLanguage = deps.language.subscribe(() => emit())

  const load = async (): Promise<ProfileModel> => {
    const current = keys()
    if (current === null) {
      phase = { status: 'error', error: new Error('No cached student') }
      emit()
      return model()
    }
    // A retry keeps the data already on screen; only a first read is Loading.
    phase =
      phase.data === undefined
        ? { status: 'pending' }
        : { status: 'pending', data: phase.data, dataUpdatedAt: phase.dataUpdatedAt }

    const username = deps.username ?? null
    const client = deps.client
    const [studentRead, photoRead, enrollmentsRead, twoFactor] = await Promise.all([
      readThroughCache<Student>({
        queryClient: deps.queryClient,
        key: current.profile(),
        session: deps.session,
        fetch: async () => {
          if (deps.client === undefined) throw new Error('No client')
          return deps.client.getStudent(current.uuid)
        },
        staleTime,
      }),
      readThroughCache<string | null>({
        queryClient: deps.queryClient,
        key: current.photo(),
        session: deps.session,
        fetch: async () => {
          if (deps.client === undefined) return null
          return deps.client.getStudentPhoto(current.uuid)
        },
        staleTime,
      }),
      readThroughCache<readonly Enrollment[]>({
        queryClient: deps.queryClient,
        key: current.enrollments(),
        session: deps.session,
        fetch: async () => {
          if (deps.client === undefined) return []
          return deps.client.getEnrollments(current.uuid)
        },
        staleTime,
      }),
      // A live read only, as on the web: a failed answer leaves the status unsaid, not wrong.
      username === null || client?.getMfaStatus === undefined
        ? Promise.resolve(null)
        : client.getMfaStatus(username).catch(() => null),
    ])

    phase = studentRead
    photo = photoRead.data ?? null
    const enrollments = Array.isArray(enrollmentsRead.data) ? enrollmentsRead.data : []
    establishment = newestEstablishment(enrollments)
    twoFactorOn = twoFactor
    emit()
    return model()
  }

  const canSignOut = (): boolean => deps.session === 'live'

  return {
    model,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    load,
    askSignOut: () => {
      if (!canSignOut() || signingOut) return
      confirming = true
      emit()
    },
    cancelSignOut: () => {
      if (!confirming) return
      confirming = false
      emit()
    },
    confirmSignOut: async () => {
      if (!canSignOut() || signingOut) return
      signingOut = true
      emit()
      try {
        await deps.signOut()
      } catch {
        // The shell's logout never rejects; a foreign one must not leave the screen latched.
      } finally {
        signingOut = false
        confirming = false
        emit()
      }
    },
    changeLanguage: (locale) => {
      deps.language.choose(locale)
    },
    dispose: () => {
      disposed = true
      unsubscribeLanguage()
      listeners.clear()
    },
  }
}
