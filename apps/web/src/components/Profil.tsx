import {
  type Enrollment,
  type LocalizedText,
  type ProgresClient,
  type SessionIdentity,
  type Student,
  type StudentUuid,
} from '@progres/client'
import { staleTimeFor } from '@progres/hooks/freshness'
import { resolveScreenState, type ScreenQueryResult, type ScreenState } from '@progres/hooks/state'
import { LOCALES, documentAttributes, formatDate, pickLocalized, type Locale } from '@progres/i18n'
import { hasMessages, loadMessages, messages } from '../copy'
import { href } from '../routes'
import { useEffect, useRef, useState } from 'preact/hooks'
import { bootScreen, type Boot } from '../session/boot'
import { useRefetchPolicy } from '../session/useRefetchPolicy'
import type { CguClient } from './CguGate'
import { nameOf } from './studentName'
import { PickerFrame } from './PickerFrame'
import { frameFor, SCREEN_CLASS } from './ScreenFrame'
import { StateView } from './ScreenStates'

/** The state contract's set for Profil (ADR 0006). Saved copy exists on mobile only, and Profil has no gate. */
export const PROFIL_STATES = ['loading', 'empty', 'error', 'cached', 'ready'] as const

/** Where the web client remembers the language the student picked; the spec left the key open. */
export const LOCALE_STORAGE_KEY = 'progres-locale'

/** The reads a Profil needs, plus the one session-end path every ending goes through (t32). */
export interface ProfilClient extends Pick<ProgresClient, 'onSessionEnded' | 'endSession'> {
  /** Local only: the identity of a session already signed in, or `null`. */
  restore(): Promise<SessionIdentity | null>
  getStudent(uuid: StudentUuid): Promise<Student>
  /** A `data:` URL, or `null` when MESRS has no photo on file. */
  getStudentPhoto(uuid: StudentUuid): Promise<string | null>
  getEnrollments(uuid: StudentUuid): Promise<Enrollment[]>
  /** Whether the account has two-factor on; the status is a nicety, so a failed read shows none. */
  getMfaStatus?(username: string): Promise<boolean>
}

export interface ProfilProps {
  locale: Locale
  /** Where a student with no session goes, and where signing out lands. */
  signIn: string
  /**
   * The two-factor screen's route. Profil only holds the entry point to it: the screen itself
   * is its own ticket, so the address is a prop rather than a link built here.
   */
  twoFactor: string
  /** Injected in tests; the page uses the real cookie-auth client. */
  client?: ProfilClient
  /** Injected in tests; the page lets the screen create its own gate client. */
  readonly gateClient?: CguClient | null
  /** Injected in tests; `navigator.onLine` in the browser. */
  isOnline?: () => boolean
  /** Injected in tests; `Date.now` in the browser, and the date the cached banner shows. */
  now?: () => number
  /** Injected in tests; the page lets the browser navigate. */
  onLeave?: (href: string) => void
  /** Injected in tests; the page uses the web session's own sign-out. */
  signOut?: () => Promise<void>
}

interface ProfilData {
  readonly name: LocalizedText
  /** Absent in a copy cached before the first name was kept. */
  readonly firstName?: LocalizedText
  readonly establishment: LocalizedText | null
  readonly photo: string | null
  /** Absent in a copy cached before the status was read, and when the read failed. */
  readonly twoFactor?: boolean | null
}

/** Profil, photo and enrollments are Slow (ADR 0004): 24 hours, then Cached with its date. */
const STALE_TIME = staleTimeFor('slow')

/** At most two initials, so a long name still reads as a monogram. */
const initials = (name: string): string =>
  name
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0)
    .slice(0, 2)
    .map((word) => word.charAt(0))
    .join('')
    .toUpperCase()

const fill = (template: string, values: Record<string, string>): string =>
  template.replace(/\{\{(\w+)\}\}/g, (placeholder, key: string) => values[key] ?? placeholder)

export function Profil(props: ProfilProps) {
  const frame = frameFor('profil', 'list', messages[props.locale].profil.title, PROFIL_STATES)
  return bootScreen<ProfilClient>(props, { frame }, (boot) => <ProfilBody {...props} boot={boot} />)
}

function ProfilBody({
  locale: initialLocale,
  twoFactor,
  now,
  signOut,
  boot,
}: ProfilProps & { readonly boot: Boot<ProfilClient> }) {
  const clock = now ?? Date.now
  const online = boot.online

  const [locale, setLocale] = useState<Locale>(initialLocale)
  const [query, setQuery] = useState<ScreenQueryResult<ProfilData>>({ status: 'pending' })
  const [confirming, setConfirming] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  /** Guards a second confirm in the same tick: the disabled attribute alone is too late. */
  const sending = useRef(false)

  const copy = messages[locale]
  const self = copy.profil

  /**
   * One read of the three queries. The identity is the screen: when it fails the screen is Error.
   * The photo and the enrollment are secondary, so losing either falls back instead of blanking it.
   * The data already on screen is kept, so a failed refetch resolves as Cached, never Error.
   */
  const load = async (): Promise<void> => {
    setQuery((previous) => ({
      status: 'pending',
      ...(previous.data === undefined ? {} : { data: previous.data }),
      ...(previous.dataUpdatedAt === undefined ? {} : { dataUpdatedAt: previous.dataUpdatedAt }),
    }))
    try {
      const identity = boot.identity
      const username = identity.userName ?? identity.matricule ?? null
      const [student, photo, enrollments, twoFactor] = await Promise.all([
        boot.client.getStudent(identity.uuid),
        boot.client.getStudentPhoto(identity.uuid).catch(() => null),
        boot.client
          .getEnrollments(identity.uuid)
          .catch(() => [] as readonly Enrollment[]),
        username === null || boot.client.getMfaStatus === undefined
          ? Promise.resolve(null)
          : boot.client.getMfaStatus(username).catch(() => null),
      ])
      const newest = [...enrollments].sort((a, b) =>
        (b.yearCode ?? '').localeCompare(a.yearCode ?? ''),
      )
      setQuery({
        status: 'success',
        data: {
          name: student.name,
          firstName: student.firstName,
          establishment: newest[0]?.institution ?? null,
          photo,
          twoFactor,
        },
        dataUpdatedAt: clock(),
      })
    } catch (error) {
      setQuery((previous) => ({
        status: 'error',
        error,
        ...(previous.data === undefined ? {} : { data: previous.data }),
        ...(previous.dataUpdatedAt === undefined ? {} : { dataUpdatedAt: previous.dataUpdatedAt }),
      }))
    }
  }

  const latestLoad = useRef(load)
  latestLoad.current = load

  useEffect(() => {
    void latestLoad.current()
  }, [])

  useRefetchPolicy(online, () => void latestLoad.current())

  const resolved: ScreenState<ProfilData> = resolveScreenState({
    query,
    // Profil only renders under a live session: no session sends the student to sign in instead.
    session: 'live',
    online,
    now: clock(),
    staleTime: STALE_TIME,
    platform: 'web',
  })

  const data: ProfilData | null =
    resolved.kind === 'ready' || resolved.kind === 'cached' || resolved.kind === 'gated'
      ? resolved.data
      : null

  const fullName = data === null ? '' : nameOf(data, locale)
  const name = fullName === '' ? null : fullName
  const establishment = data === null ? null : pickLocalized(data.establishment, locale)

  // The inventory's Empty for Profil is the missing photo, which renders as initials.
  const empty = data !== null && (name === null || data.photo === null)
  const state = resolved.kind === 'ready' && empty ? 'empty' : resolved.kind

  const cause =
    resolved.kind !== 'error' ? null : online ? self.errorDetail : self.offlineDetail
  const banner =
    resolved.kind !== 'cached'
      ? null
      : fill(resolved.reason === 'offline' ? self.cachedOffline : self.cachedStale, {
          date: formatDate(locale, resolved.fetchedAt),
        })

  const busy = resolved.kind === 'loading' || signingOut
  const withContent = data !== null && (state === 'ready' || state === 'empty' || state === 'cached')
  const withFrame = state !== 'loading'

  /** One language applies at once: copy, document direction and the stored preference. */
  const changeLanguage = (event: Event): void => {
    const next = (event.currentTarget as HTMLSelectElement).value as Locale
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, next)
    } catch {
      // A blocked store must not stop the language from switching.
    }
    if (!import.meta.env.SSR && import.meta.env.MODE !== 'test') {
      window.location.assign(href(next, 'profile'))
      return
    }
    // In tests, apply in-place without navigating the jsdom window.
    if (hasMessages(next)) applyLanguage(next)
    else {
      void loadMessages(next)
        .then(() => applyLanguage(next))
        .catch(() => undefined)
    }
  }

  const applyLanguage = (next: Locale): void => {
    setLocale(next)
    const { lang, dir } = documentAttributes(next)
    document.documentElement.lang = lang
    document.documentElement.dir = dir
    document.title = `${messages[next].profil.title} — ${messages[next].appName}`
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, next)
    } catch {
      // A blocked store must not stop the language from switching.
    }
  }

  const confirmSignOut = async (): Promise<void> => {
    if (sending.current) return
    sending.current = true
    setSigningOut(true)
    try {
      await (signOut ?? boot.signOut)()
    } catch {
      // The ending path clears what it can and returns to sign in: the button stays latched.
    }
  }

  return (
    <main
      class={SCREEN_CLASS.profil}
      data-state={state}
      data-states={PROFIL_STATES.join(' ')}
      aria-busy={busy}
    >
      <h1>{self.title}</h1>

      {state === 'loading' && (
        <>
          <p class="sr-only" role="status">
            {copy.state.loading}
          </p>
          {/* The finished shape: the name on the field, then the details and the settings. */}
          <div class="guide-skeleton-field" aria-hidden="true" />
          <StateView kind="loading" rows={1} />
          <StateView kind="loading" rows={2} />
        </>
      )}

      {cause !== null && (
        <StateView
          kind="error"
          message={cause}
          retryLabel={copy.state.retry}
          onRetry={() => void load()}
        />
      )}

      {banner !== null && (
        <p class="guide-cached" role="status">
          {banner}
        </p>
      )}

      {withContent && data !== null && (
        <section class="profil-identity" aria-labelledby="profil-identity">
          <div class="profil-who guide-field-content">
            <h2 class="guide-display" id="profil-identity">
              {name === null ? self.noName : <bdi>{name}</bdi>}
            </h2>

            {data.photo === null ? (
              name !== null && (
                <span role="img" aria-label={name} data-initials="">
                  {initials(name)}
                </span>
              )
            ) : (
              <img src={data.photo} alt={name ?? self.title} />
            )}

            {data.photo === null && <p>{self.noPhoto}</p>}
          </div>

          <dl class="profil-details guide-sheet">
            <div>
              <dt>{self.establishment}</dt>
              <dd>{establishment === null ? self.noEstablishment : <bdi>{establishment}</bdi>}</dd>
            </div>
          </dl>
        </section>
      )}

      {withFrame && (
        <>
          <div class="profil-settings guide-sheet guide-ruled">
            <p class="profil-twofactor">
              <a href={twoFactor}>{self.twoFactor}</a>
              {typeof data?.twoFactor === 'boolean' && (
                <span data-two-factor={data.twoFactor ? 'on' : 'off'}>
                  {data.twoFactor ? self.twoFactorOn : self.twoFactorOff}
                </span>
              )}
            </p>

            <p class="profil-language">
              <label for="profil-language">{self.language}</label>
              <PickerFrame>
                <select id="profil-language" name="language" value={locale} onChange={changeLanguage}>
                  {LOCALES.map((value) => (
                    <option key={value} value={value}>
                      {copy.languages[value]}
                    </option>
                  ))}
                </select>
              </PickerFrame>
            </p>
          </div>

          {confirming ? (
            <section
              class="profil-sign-out guide-sheet"
              role="alertdialog"
              aria-labelledby="profil-sign-out-question"
              aria-describedby="profil-sign-out-detail"
            >
              <h2 id="profil-sign-out-question">{self.signOutQuestion}</h2>
              <p id="profil-sign-out-detail">{self.signOutDetail}</p>
              <button type="button" disabled={signingOut} onClick={() => void confirmSignOut()}>
                {self.signOut}
              </button>
              <button
                type="button"
                disabled={signingOut}
                autoFocus
                onClick={() => setConfirming(false)}
              >
                {self.cancel}
              </button>
              {signingOut && <p role="status">{self.signingOut}</p>}
            </section>
          ) : (
            <button type="button" onClick={() => setConfirming(true)}>
              {self.signOut}
            </button>
          )}
        </>
      )}
    </main>
  )
}
