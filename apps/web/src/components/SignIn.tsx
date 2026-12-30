import {
  InvalidCredentialsError,
  RequestTimeoutError,
  TooManyAttemptsError,
  UpstreamError,
  cookieAuth,
  createProgresClient,
  type LoginCredentials,
  type SessionIdentity,
  type StorageLike,
} from '@progres/client'
import { gradeResult } from '@progres/hooks/grades'
import { LOCALES, type Locale } from '@progres/i18n'
import { messages } from '../copy'
import { DEMO_LATEST_PERIOD } from '../demo/demoFacts'
import { Grade } from './Grade'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { Arrow, ErrorMark, EyeIcon } from '../icons'
import { href } from '../routes'
import { browserStorage } from '../session/browserStorage'
import { LAST_ACTIVITY_KEY, keepSignedIn, recordActivity } from '../session/idle'
import {
  REMEMBERED_MATRICULE_KEY,
  STAY_SIGNED_IN_KEY,
  forgetRememberedMatricule,
  readRememberedMatricule,
  rememberMatricule,
  staysSignedIn,
  withdrawStay,
} from '../session/rememberedMatricule'
import {
  canSignInSilently,
  markSilentSignIn,
  saveCredential,
  savedCredential,
  silentSignInAllowed,
} from '../session/savedCredential'
import {
  SESSION_ENDED_PARAM,
  dropEndedSession,
  endStoredSession,
  resumePendingLogout,
  sessionEndedUnseen,
  storedSessionState,
} from '../session/webSession'
import { Wordmark } from './Wordmark'

/** The client calls a sign-in needs; `ProgresClient` satisfies it. */
export interface SignInClient {
  getMfaStatus(username: string): Promise<boolean>
  login(credentials: LoginCredentials): Promise<SessionIdentity>
  /** Ends a session nobody is waiting for any more; optional so a narrow double still signs in. */
  endSession?(): Promise<void>
}

export interface SignInProps {
  locale: Locale
  /**
   * Where a successful sign-in goes; this locale's Accueil by default, which shows the CGU in
   * place when the student still has to accept them.
   */
  next?: string
  /** Injected in tests; the page uses the real cookie-auth client. */
  client?: SignInClient
  /** Injected in tests; `navigator.onLine` in the browser. */
  isOnline?: () => boolean
  /** Injected in tests; the page lets the browser navigate. */
  onSignedIn?: (identity: SessionIdentity) => void
  /**
   * Where a remembered matricule lives. `localStorage` by default; `null` remembers nothing.
   * Injected in tests.
   */
  storage?: StorageLike | null
  /** Injected in tests; the page address's query string in the browser. */
  search?: string
}

/**
 * Idle shows the matricule and the password. Second factor adds the code once the status check
 * says the account needs one, and keeps the password the student already typed (ADR 0003).
 */
type Stage = 'idle' | 'checking' | 'second-factor' | 'submitting'

/**
 * How long a sign-in waits for this page's own logouts. A logout answers in well under a second;
 * past this the proxy is not answering, and a sign-in through it would not get through either.
 */
export const LOGOUT_WAIT_LIMIT_MS = 5_000

/** The names of the screen's declared states, shown on the root as `data-state`. */
type Problem = 'invalid-credentials' | 'too-many-attempts' | 'upstream-error' | 'offline' | null

/**
 * Every class this screen renders. `signInCss` styles each one and the auth-page test walks this
 * map, so dropping a class from either side fails the suite instead of shipping bare HTML again.
 */
export const signInClasses = {
  root: 'signin-layout',
  lead: 'signin-lead',
  title: 'guide-display',
  work: 'signin-work',
  content: 'signin-content',
  account: 'account',
  field: 'field',
  passwordWrap: 'password-wrap',
  passwordToggle: 'password-toggle',
  hint: 'hint',
  code: 'code-input',
  notice: 'error-message',
  running: 'running-label',
  activity: 'activity',
  submit: 'primary',
  secondary: 'back-link',
  remember: 'remember-option',
  consentCard: 'consent-card',
  consent: 'consent-option',
  consentRequired: 'consent-required',
  privacy: 'privacy-notice',
  demoCard: 'signin-demo',
  demoFigure: 'signin-demo-figure',
  demoTerm: 'signin-demo-term',
  demo: 'demo-button',
  source: 'source-link',
} as const

/** The public repository, so anyone reading the sign-in page can check the code it runs. */
export const SOURCE_URL = 'https://github.com/sami-29/progres-web'

/** The latest Android release page on GitHub, never a versioned file. */
export const ANDROID_URL = `${SOURCE_URL}/releases/latest`

/**
 * Whether the address carries the session-ended marker a page put there (ADR 0008). The browser's
 * address drops it once read, so a reload or a restore from the cache does not say it again.
 */
const takeEndedMarker = (search: string | undefined): boolean => {
  if (search !== undefined) return new URLSearchParams(search).has(SESSION_ENDED_PARAM)
  const { pathname, search: query, hash } = window.location
  const params = new URLSearchParams(query)
  if (!params.has(SESSION_ENDED_PARAM)) return false
  params.delete(SESSION_ENDED_PARAM)
  const rest = params.toString()
  try {
    window.history.replaceState(window.history.state, '', `${pathname}${rest ? `?${rest}` : ''}${hash}`)
  } catch {
    // The message still shows; only a reload would show it once more.
  }
  return true
}

const LOCALE_LABELS: Record<Locale, string> = { ar: 'العربية', fr: 'FR', en: 'EN' }

export function SignIn({ locale, next, client, isOnline, onSignedIn, storage, search }: SignInProps) {
  const catalog = messages[locale]
  const copy = catalog.signIn
  const demoResult = gradeResult(DEMO_LATEST_PERIOD.average)
  const online = isOnline ?? (() => navigator.onLine)
  const destination = next ?? href(locale, 'home')

  const [matricule, setMatricule] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [code, setCode] = useState('')
  const [stage, setStage] = useState<Stage>('idle')
  /**
   * The session ended without the student signing out. Read on mount, since the server render
   * sees neither the address nor the device's storage.
   */
  const [sessionEnded, setSessionEnded] = useState(false)
  const [problem, setProblem] = useState<Problem>(null)
  /** The status check said this account needs a code; Retour is the only way back. */
  const [needsCode, setNeedsCode] = useState(false)
  /**
   * Stay signed in. Off by default: a shared computer keeps nothing unless the student asks. Ticked,
   * it keeps the matricule, lifts the thirty-minute idle end and offers the browser the login.
   */
  const [remember, setRemember] = useState(false)
  /** Unchecked by default (Loi n° 18-07 Art. 7): affirmative consent before transmitting credentials. */
  const [consent, setConsent] = useState(false)
  /** Set when submit is pressed without consent: the reason appears and the box takes focus. */
  const [consentRefused, setConsentRefused] = useState(false)
  const consentBox = useRef<HTMLInputElement>(null)
  /** A remembered matricule filled the field, so the cursor starts in the password. */
  const [prefilled, setPrefilled] = useState(false)
  const passwordField = useRef<HTMLInputElement>(null)
  /** Set while a call is out, and kept once sign-in succeeds: one request per submit. */
  const inFlight = useRef(false)
  /** Moved on by a restore from the cache, so a call sent before it can no longer touch the form. */
  const attempt = useRef(0)
  /**
   * False in the server-rendered HTML and until the island mounts. A submit before then would be
   * a native one, so the fields stay disabled and the form posts: it can never put them in a URL.
   */
  const [mounted, setMounted] = useState(false)
  /** Set once sign-in succeeds; the hand-over waits until the emptied form has rendered. */
  const [signedIn, setSignedIn] = useState<SessionIdentity | null>(null)
  /** True while the Demo mode fixture chunk is loading and seeding the cache. */
  const [enteringDemo, setEnteringDemo] = useState(false)

  /**
   * Every logout this page has started, one after another. A sign-in waits for them before it asks
   * for a cookie, so a late logout cannot clear the session the student just opened. The wait is
   * capped: a logout that never answers must not leave the form stuck on Submitting.
   */
  const pendingLogouts = useRef<Promise<void>>(Promise.resolve())
  const queueLogout = (task: () => Promise<unknown>): void => {
    pendingLogouts.current = pendingLogouts.current.then(task).then(
      () => undefined,
      () => undefined,
    )
  }
  const logoutsSettled = (): Promise<void> =>
    Promise.race([
      pendingLogouts.current,
      new Promise<void>((resolve) => setTimeout(resolve, LOGOUT_WAIT_LIMIT_MS)),
    ])
  /** The login of the submit in progress, so a restore can end the session it opens. */
  const openLogin = useRef<Promise<SessionIdentity> | null>(null)

  // A logout the previous page could not deliver leaves a live cookie; this is the one screen
  // that can retry it before the student signs in again. A session left idle with no tab open
  // reaches here the same way: the head script sent the student over without wiping it. A fresh
  // load and a restore from the back/forward cache both run this.
  // An identity past its expiry is ended the same way, as a 401 is, so its cache goes too and the
  // message shows once. The message shows as soon as the leftover is found, not when the logout
  // behind it answers.
  const closeLeftoverSession = (): void => {
    if (sessionEndedUnseen(storedSessionState(browserStorage(), Date.now()))) setSessionEnded(true)
    queueLogout(async () => {
      await dropEndedSession(browserStorage(), Date.now())
      await resumePendingLogout()
    })
  }
  useEffect(() => {
    setMounted(true)
    // A page that ended the session sent the student here with the marker; a plain sign-out did not.
    if (takeEndedMarker(search)) setSessionEnded(true)
    closeLeftoverSession()
  }, [])

  // Read once: the server render cannot see the device's storage, so the field fills on mount.
  const store = (): StorageLike | null =>
    storage === undefined ? browserStorage() : storage
  /** The value the field was filled with, while the student has not changed it. */
  const filledWith = useRef<string | null>(null)
  const currentMatricule = useRef(matricule)
  currentMatricule.current = matricule
  /**
   * What a fresh load shows: the remembered matricule, with Stay signed in ticked only when that
   * student ticked it themselves (a matricule kept by the old box fills the field and no more).
   */
  const fillFromStore = (): string | null => {
    const saved = readRememberedMatricule(store())
    filledWith.current = saved
    setMatricule(saved ?? '')
    setRemember(staysSignedIn(store(), saved))
    setPrefilled(saved !== null)
    return saved
  }
  /** Any input on the form; a silent sign-in never overrides what the student did. */
  const touched = useRef(false)

  /**
   * A student who ticked Stay signed in comes back here when the Credential expires. Where the
   * browser saved their login, Connexion asks it for that login and signs in again with no form
   * (ADR 0008, amendment). The matricule must match the remembered one, and the form must be
   * untouched: anything the student typed wins.
   */
  const signInSilently = async (saved: string | null): Promise<void> => {
    touched.current = false
    if (saved === null || storage === null || !canSignInSilently()) return
    if (!staysSignedIn(store(), saved) || !online() || !silentSignInAllowed(Date.now())) return
    // A live session needs no new one; an ended one was dropped by `closeLeftoverSession`.
    if (storedSessionState(browserStorage(), Date.now()) === 'active') return
    const mine = attempt.current
    const found = await savedCredential(saved)
    if (found === null || attempt.current !== mine || inFlight.current || touched.current) return
    if (currentMatricule.current !== saved) return
    markSilentSignIn(Date.now())
    // The password goes straight to the request; it never sits in the field, where Afficher
    // would reveal it to whoever is at the device.
    await send({ username: found.id, password: found.password })
  }

  useEffect(() => {
    void signInSilently(fillFromStore())
  }, [])

  // A sign-out in another tab erases the saved matricule; a Connexion tab already showing it
  // lets it go too, unless the student has started typing their own.
  useEffect(() => {
    const onStorage = (event: StorageEvent): void => {
      if (event.key !== null && event.key !== REMEMBERED_MATRICULE_KEY && event.key !== STAY_SIGNED_IN_KEY) {
        return
      }
      if (!staysSignedIn(store(), readRememberedMatricule(store()))) setRemember(false)
      const filled = filledWith.current
      if (filled === null || currentMatricule.current !== filled) return
      if (readRememberedMatricule(store()) !== null) return
      filledWith.current = null
      setMatricule('')
      setRemember(false)
      setPrefilled(false)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  // Back can bring this page out of the browser's cache exactly as it was left: typed in and
  // mid-sign-in. It comes back as a fresh load shows it instead. A plain load changes nothing.
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent): void => {
      if (!event.persisted) return
      attempt.current += 1
      // A login still out when the page was left opens a session nobody is waiting for. Its end,
      // cookie included, joins the queue now, so a sign-in from the fresh form waits for it.
      const abandoned = openLogin.current
      openLogin.current = null
      if (abandoned !== null) {
        queueLogout(async () => {
          const opened = await abandoned.then(
            () => true,
            () => false,
          )
          if (opened) await endStoredSession(browserStorage(), { client: activeClient() })
        })
      }
      inFlight.current = false
      setSignedIn(null)
      setPassword('')
      setShowPassword(false)
      setCode('')
      setNeedsCode(false)
      setConsent(false)
      setProblem(null)
      setStage('idle')
      void signInSilently(fillFromStore())
      // Said again only if the restore finds a session that ended since.
      setSessionEnded(false)
      closeLeftoverSession()
    }
    window.addEventListener('pageshow', onPageShow)
    return () => window.removeEventListener('pageshow', onPageShow)
  }, [])

  // The password field is disabled until the island mounts, so focus waits for both.
  useEffect(() => {
    if (mounted && prefilled) passwordField.current?.focus()
  }, [mounted, prefilled])

  const createdClient = useRef<SignInClient | null>(null)
  const activeClient = (): SignInClient => {
    if (client !== undefined) return client
    createdClient.current ??= createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
    })
    return createdClient.current
  }

  /**
   * A transport failure with no response means the request never reached MESRS, so the
   * student is told to check the connection; a timeout or an answered 5xx is upstream.
   */
  const problemFrom = (error: unknown): Problem => {
    if (error instanceof InvalidCredentialsError) return 'invalid-credentials'
    if (error instanceof TooManyAttemptsError) return 'too-many-attempts'
    if (error instanceof RequestTimeoutError) return 'upstream-error'
    if (error instanceof UpstreamError) return error.status === null ? 'offline' : 'upstream-error'
    return online() ? 'upstream-error' : 'offline'
  }

  /**
   * One submit. From Idle it checks the account's two-factor status first (the ADR 0003 order)
   * and, when none applies, signs in on the same submit; when one does, it stops at the code
   * step. From the code step it sends the matricule, the password and the code together.
   */
  const send = async (saved?: { username: string; password: string }): Promise<void> => {
    if (inFlight.current || (saved === undefined && !consent)) return
    setProblem(null)
    if (!online()) {
      setProblem('offline')
      return
    }
    inFlight.current = true
    const mine = attempt.current
    const username = saved?.username ?? matricule.trim()
    const secret = saved?.password ?? password
    const keep = saved !== undefined || remember
    const withCode = needsCode
    try {
      if (!withCode) {
        setStage('checking')
        const needsSecondFactor = await activeClient().getMfaStatus(username)
        if (attempt.current !== mine) return
        if (needsSecondFactor && saved !== undefined) {
          // A silent sign-in cannot type the code: the student signs in with the form.
          inFlight.current = false
          setStage('idle')
          return
        }
        if (needsSecondFactor) {
          inFlight.current = false
          setNeedsCode(true)
          setStage('second-factor')
          return
        }
      }
      setStage('submitting')
      await logoutsSettled()
      if (attempt.current !== mine) return
      const login = activeClient().login({
        username,
        password: secret,
        ...(withCode ? { code } : {}),
      })
      openLogin.current = login
      const identity = await login
      // The page came back as a fresh form while this was out; the restore ends that session.
      if (attempt.current !== mine) return
      openLogin.current = null
      // A sign-out in another tab withdrew Stay signed in while the silent login was out: the
      // session it opened is ended, not kept.
      if (saved !== undefined && !staysSignedIn(store(), username)) {
        await endStoredSession(browserStorage(), { client: activeClient() })
        inFlight.current = false
        setStage('idle')
        return
      }
      // The new session starts in use; the next page's head script reads this beside the identity.
      // A kept session has no idle end at all.
      // An unticked sign-in replaces any kept record outright, so it gets the idle end.
      if (keep) keepSignedIn(browserStorage())
      else {
        try {
          browserStorage()?.removeItem(LAST_ACTIVITY_KEY)
        } catch {
          // Blocked storage writes no record either; the head script then finds none and ends it.
        }
        recordActivity(browserStorage(), Date.now())
      }
      // Only a sign-in that succeeded decides what stays: a mistyped matricule is never kept.
      if (keep) {
        rememberMatricule(store(), username)
        markSilentSignIn(Date.now())
        if (saved === undefined) await saveCredential(username, secret)
      } else {
        forgetRememberedMatricule(store())
      }
      // A page the browser keeps for Back must not keep what was typed.
      setPassword('')
      setShowPassword(false)
      setCode('')
      setSignedIn(identity)
    } catch (error) {
      if (attempt.current !== mine) return
      openLogin.current = null
      inFlight.current = false
      setStage(withCode ? 'second-factor' : 'idle')
      const failure = problemFrom(error)
      setProblem(failure)
      // A saved password MESRS refuses is never sent again on its own: that could lock the account.
      if (saved !== undefined && (failure === 'invalid-credentials' || failure === 'too-many-attempts')) {
        withdrawStay(store())
        setRemember(false)
      }
    }
  }

  useLayoutEffect(() => {
    if (signedIn === null) return
    if (onSignedIn === undefined) window.location.assign(destination)
    else onSignedIn(signedIn)
  }, [signedIn])

  /** Retour leaves the code step and forgets the password and the code; the matricule stays. */
  const back = (): void => {
    setPassword('')
    setShowPassword(false)
    setCode('')
    setNeedsCode(false)
    setProblem(null)
    setStage('idle')
  }

  /** One-click Demo mode: dynamically loads fictional fixture data, zero MESRS calls (ADR 0009). */
  const openDemo = async (): Promise<void> => {
    if (inFlight.current || enteringDemo) return
    inFlight.current = true
    setEnteringDemo(true)
    setProblem(null)
    try {
      const { enterDemoMode } = await import('../demo/demoTransport')
      const identity = await enterDemoMode(store())
      setPassword('')
      setCode('')
      setSignedIn(identity)
    } catch {
      inFlight.current = false
      setEnteringDemo(false)
    }
  }

  const busy = stage === 'checking' || stage === 'submitting' || enteringDemo
  const blocked = problem === 'too-many-attempts'
  const problemCopy =
    problem === null
      ? null
      : {
          'invalid-credentials': copy.invalidCredentials,
          'too-many-attempts': copy.tooManyAttempts,
          'upstream-error': copy.upstreamError,
          offline: copy.offline,
        }[problem]

  return (
    <>
      <header class="masthead">
        <div class="masthead-inner">
          <Wordmark locale={locale} />
          <div class="lang-switch" role="group" aria-label={catalog.profil.language}>
            {LOCALES.map((loc) => (
              <a
                key={loc}
                href={href(loc, 'signIn')}
                hreflang={loc}
                lang={loc}
                aria-current={loc === locale ? 'true' : undefined}
              >
                {LOCALE_LABELS[loc]}
              </a>
            ))}
          </div>
        </div>
      </header>
      <main class={signInClasses.root} data-state={problem ?? stage} aria-busy={busy}>
        {/* The task is the display fact on the field, as the class in progress is on Accueil. */}
        <div class={signInClasses.lead}>
          <h1 id="sign-in-title" class={signInClasses.title}>
            {copy.title}
          </h1>
          <p class={signInClasses.account}>{copy.account}</p>
          {sessionEnded && (
            <p class={signInClasses.account} role="status">
              {copy.sessionEnded}
            </p>
          )}
        </div>
        <section class={signInClasses.work} aria-labelledby="sign-in-title">
          <div class={signInClasses.content}>
            <form
              method="post"
              onInput={() => {
                touched.current = true
              }}
              onChange={() => {
                touched.current = true
              }}
              onSubmit={(event) => {
                event.preventDefault()
                if (busy || blocked) return
                // The box is a real gate, so a press says why it is closed instead of doing nothing.
                if (!consent) {
                  setConsentRefused(true)
                  consentBox.current?.focus()
                  return
                }
                void send()
              }}
            >
              <div class={signInClasses.field}>
                <label for="sign-in-matricule">{copy.matricule}</label>
                <input
                  id="sign-in-matricule"
                  aria-describedby="sign-in-matricule-hint"
                  name="matricule"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellcheck={false}
                  required
                  value={matricule}
                  disabled={!mounted || stage !== 'idle'}
                  onInput={(event) => {
                    const value = event.currentTarget.value
                    setMatricule(value)
                    // Stay signed in was ticked for the remembered student, not for whoever
                    // types another matricule on this device.
                    if (filledWith.current !== null && value.trim() !== filledWith.current) {
                      setRemember(false)
                    }
                  }}
                />
                <p class={signInClasses.hint} id="sign-in-matricule-hint">
                  {copy.matriculeHint}
                </p>
              </div>

              <div class={signInClasses.field}>
                <label for="sign-in-password">{copy.password}</label>
                <div class={signInClasses.passwordWrap}>
                  <input
                    id="sign-in-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    ref={passwordField}
                    value={password}
                    disabled={!mounted || busy}
                    onInput={(event) => setPassword(event.currentTarget.value)}
                  />
                  <button
                    type="button"
                    class={signInClasses.passwordToggle}
                    aria-label={showPassword ? copy.hidePassword : copy.showPassword}
                    aria-pressed={showPassword}
                    disabled={!mounted || busy}
                    onClick={() => setShowPassword((visible) => !visible)}
                  >
                    <EyeIcon visible={showPassword} />
                  </button>
                </div>
              </div>

              {needsCode && (
                <div class={signInClasses.field}>
                  <label for="sign-in-code">{copy.code}</label>
                  <input
                    class={signInClasses.code}
                    id="sign-in-code"
                    name="code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                    value={code}
                    disabled={busy}
                    aria-describedby="sign-in-code-hint"
                    onInput={(event) => setCode(event.currentTarget.value)}
                  />
                  <p class={signInClasses.hint} id="sign-in-code-hint">
                    {copy.codeHint}
                  </p>
                </div>
              )}

              {/* The required choice carries the weight; staying signed in stays the quiet one. */}
              <div class={signInClasses.consentCard} data-refused={consentRefused ? '' : undefined}>
                <label class={signInClasses.consent}>
                  <input
                    type="checkbox"
                    name="consent"
                    aria-required="true"
                    checked={consent}
                    disabled={!mounted || busy}
                    ref={consentBox}
                    aria-describedby={consentRefused ? 'sign-in-consent-required' : undefined}
                    onChange={(event) => {
                      setConsent(event.currentTarget.checked)
                      if (event.currentTarget.checked) setConsentRefused(false)
                    }}
                  />
                  <span>{copy.consent}</span>
                </label>
                {consentRefused && (
                  <p class={signInClasses.consentRequired} id="sign-in-consent-required" role="alert">
                    {copy.consentRequired}
                  </p>
                )}
                <p class={signInClasses.privacy}>{copy.privacyNotice}</p>
              </div>

              <label class={signInClasses.remember}>
                <input
                  type="checkbox"
                  name="remember"
                  checked={remember}
                  disabled={!mounted || busy}
                  onChange={(event) => setRemember(event.currentTarget.checked)}
                />
                <span>{copy.remember}</span>
              </label>

              {problemCopy !== null && (
                <div class={signInClasses.notice} role="alert">
                  <ErrorMark />
                  <span>{problemCopy}</span>
                </div>
              )}

              {busy ? (
                // The call in flight takes the action's place: one strip that names the step.
                <div class={`${signInClasses.submit} ${signInClasses.running}`} role="status">
                  {stage === 'checking' ? copy.checking : copy.submitting}
                  <span class={signInClasses.activity} aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                </div>
              ) : (
                <button class={signInClasses.submit} type="submit" disabled={!mounted || blocked}>
                  {copy.submit}
                  <Arrow />
                </button>
              )}
              {stage === 'second-factor' && (
                <button class={signInClasses.secondary} type="button" onClick={back}>
                  {copy.back}
                </button>
              )}
              {/* A stranger deciding whether to type their password can read the code first. */}
              <a
                class={signInClasses.source}
                href={SOURCE_URL}
                target="_blank"
                rel="noopener noreferrer"
                data-action="source"
              >
                {copy.source}
              </a>
              <a
                class={signInClasses.source}
                href={ANDROID_URL}
                target="_blank"
                rel="noopener noreferrer"
                data-action="android"
              >
                {copy.android}
              </a>
            </form>
          </div>
        </section>
        {/* The other way in, on Accueil's ink block: a piece of the made-up student's Accueil, her
            latest average as she will see it, then the way into the whole app. */}
        <section
          class={signInClasses.demoCard}
          aria-labelledby="sign-in-demo-title"
          data-result={demoResult}
        >
          <h2 id="sign-in-demo-title">{copy.demoTitle}</h2>
          <p>{copy.demoBody}</p>
          <p class={signInClasses.demoFigure}>
            <span class={signInClasses.demoTerm}>
              {catalog.accueil.schedule.average} · {locale === 'ar' ? DEMO_LATEST_PERIOD.ar : DEMO_LATEST_PERIOD.fr}
            </span>
            <bdi dir="ltr">
              <Grade locale={locale} score={DEMO_LATEST_PERIOD.average} />
            </bdi>
            <span class="guide-capsule" data-tone={demoResult} aria-hidden="true">
              {catalog.grades[demoResult]}
            </span>
          </p>
          <button
            class={`${signInClasses.demo} guide-capsule`}
            type="button"
            data-action="demo"
            disabled={!mounted || busy}
            onClick={() => void openDemo()}
          >
            <span>{enteringDemo ? copy.enteringDemo : copy.demo}</span>
            <Arrow />
          </button>
        </section>
      </main>
    </>
  )
}
