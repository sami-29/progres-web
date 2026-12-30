/** @vitest-environment happy-dom */
import {
  InvalidCredentialsError,
  RequestTimeoutError,
  TooManyAttemptsError,
  SESSION_STORAGE_KEY,
  UpstreamError,
  asStudentUuid,
} from '@progres/client'
import { LOCALES, messages } from '@progres/i18n'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { renderToString } from 'preact-render-to-string'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { YEAR_SELECTION_STORAGE_KEY } from '@progres/hooks/selection'
import { LAST_ACTIVITY_KEY } from '../session/idle'
import { REMEMBERED_MATRICULE_KEY, STAY_SIGNED_IN_KEY } from '../session/rememberedMatricule'
import {
  blockLocalStorageProperty,
  blockedStorage,
  memoryStorage,
} from '../session/storage.fixtures'
import { LOGOUT_PATH, LOGOUT_PENDING_KEY } from '../session/webSession'
import { signInCss } from '../styles/theme'
import {
  ANDROID_URL,
  LOGOUT_WAIT_LIMIT_MS,
  SOURCE_URL,
  SignIn,
  signInClasses,
  type SignInClient,
  type SignInProps,
} from './SignIn'

const MATRICULE = '2026123456'
const PASSWORD = 'correct horse battery staple'
const CODE = '123456'

const identity = {
  uuid: asStudentUuid('3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a'),
  individualId: 1,
  establishmentId: 2,
  userId: 3,
  userName: 'Student',
  expiresAt: null,
}

const fakeClient = (overrides: Partial<SignInClient> = {}): SignInClient => ({
  getMfaStatus: vi.fn(async () => false),
  login: vi.fn(async () => identity),
  ...overrides,
})

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

/**
 * A proxy whose logout answers only when the test says so, and a client whose login notes when it
 * was sent, so a test can read the order the two reached the proxy in.
 */
const slowLogout = () => {
  const order: string[] = []
  const logout = deferred<Response>()
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      order.push('logout sent')
      const response = await logout.promise
      order.push('logout answered')
      return response
    }),
  )
  const client = fakeClient({
    login: vi.fn(async () => {
      order.push('login')
      return identity
    }),
  })
  return { order, logout, client }
}

const renderScreen = (props: Partial<SignInProps> = {}) => {
  const onSignedIn = vi.fn()
  const result = render(
    <SignIn
      locale="fr"
      next="/fr/"
      client={fakeClient()}
      isOnline={() => true}
      onSignedIn={onSignedIn}
      {...props}
    />,
  )
  return { ...result, onSignedIn }
}

const state = () => screen.getByRole('main').getAttribute('data-state')

const type = (label: string, value: string) => {
  fireEvent.input(screen.getByLabelText(label), { target: { value } })
}

const consentBox = (locale: (typeof LOCALES)[number] = 'fr') =>
  screen.getByRole('checkbox', { name: labels(locale).consent }) as HTMLInputElement

const checkConsent = () => {
  const box = screen.getByRole('main').querySelector('input[name="consent"]') as HTMLInputElement
  if (!box.checked) fireEvent.click(box)
}

const submit = () => {
  checkConsent()
  fireEvent.submit(screen.getByRole('main').querySelector('form')!)
}

const labels = (locale: (typeof LOCALES)[number]) => messages[locale].signIn

const disabled = (button: HTMLElement) => button.hasAttribute('disabled')

const rememberBox = (locale: (typeof LOCALES)[number] = 'fr') =>
  screen.getByRole('checkbox', { name: labels(locale).remember }) as HTMLInputElement

/** A student who signed in on this device with Stay signed in ticked. */
const keptBy = (storage: Pick<Storage, 'setItem'>) => {
  storage.setItem(REMEMBERED_MATRICULE_KEY, MATRICULE)
  storage.setItem(STAY_SIGNED_IN_KEY, MATRICULE)
}

const matriculeField = () => screen.getByLabelText(labels('fr').matricule) as HTMLInputElement

/** Set by a test that blocks the `localStorage` property; put back before anything reads it. */
let restoreLocalStorage: (() => void) | null = null

// A sign-in that stays signed in marks the tab's session (`progres.silent-sign-in`), and a mark
// less than five minutes old stops the next silent sign-in. It must not outlive its test, or
// whichever test runs after it under a shuffled order finds the silent path closed.
beforeEach(() => {
  sessionStorage.clear()
})

afterEach(() => {
  cleanup()
  restoreLocalStorage?.()
  restoreLocalStorage = null
  localStorage.clear()
  sessionStorage.clear()
  vi.unstubAllGlobals()
})

describe('SignIn', () => {
  it('offers the source code to anyone deciding whether to type a password', () => {
    for (const locale of LOCALES) {
      const { unmount } = renderScreen({ locale })
      const link = screen.getByRole('link', { name: labels(locale).source }) as HTMLAnchorElement

      expect(link.getAttribute('href')).toBe(SOURCE_URL)
      // A password page sends the reader away on purpose: the new tab must not reach this one.
      expect(link.getAttribute('target')).toBe('_blank')
      expect(link.getAttribute('rel')).toBe('noopener noreferrer')
      unmount()
    }
  })

  it('offers the Android app release link beside the source link in every language', () => {
    const expectedLabels: Record<(typeof LOCALES)[number], string> = {
      fr: 'Télécharger l’application Android',
      en: 'Get the Android app',
      ar: 'حمّل تطبيق أندرويد',
    }
    const releaseUrl = 'https://github.com/sami-29/progres-web/releases/latest'
    expect(ANDROID_URL).toBe(releaseUrl)

    for (const locale of LOCALES) {
      const { unmount } = renderScreen({ locale })
      const source = screen.getByRole('link', { name: labels(locale).source }) as HTMLAnchorElement
      const android = screen.getByRole('link', { name: expectedLabels[locale] }) as HTMLAnchorElement

      expect(android.getAttribute('href')).toBe(releaseUrl)
      expect(android.getAttribute('target')).toBe('_blank')
      expect(android.getAttribute('rel')).toBe('noopener noreferrer')
      expect(android.getAttribute('data-action')).toBe('android')
      expect(android.className).toBe(source.className)
      expect(source.getAttribute('data-action')).toBe('source')
      expect(source.nextElementSibling).toBe(android)
      unmount()
    }
  })

  it('retries a logout the previous page could not deliver', async () => {
    localStorage.setItem(LOGOUT_PENDING_KEY, '1')
    const fetch = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetch)

    renderScreen()

    // The idle end runs from a mount effect behind the island's hydration; under a full parallel
    // suite that can take longer than the default wait, so this one gives it room.
    await waitFor(
      () =>
        expect(fetch).toHaveBeenCalledWith(LOGOUT_PATH, {
          method: 'POST',
          credentials: 'same-origin',
        }),
      { timeout: 5000 },
    )
    expect(localStorage.getItem(LOGOUT_PENDING_KEY)).toBeNull()
  })

  it('drops a session left idle with no tab open, and asks the proxy to clear its cookie', async () => {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(identity))
    localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now() - 30 * 60_000))
    keptBy(localStorage)
    const fetch = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetch)

    renderScreen()

    // The idle end runs from a mount effect behind the island's hydration; under a full parallel
    // suite that can take longer than the default wait, so this one gives it room.
    await waitFor(
      () =>
        expect(fetch).toHaveBeenCalledWith(LOGOUT_PATH, {
          method: 'POST',
          credentials: 'same-origin',
        }),
      { timeout: 5000 },
    )
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull()
    expect(localStorage.getItem(LOGOUT_PENDING_KEY)).toBeNull()
    expect(localStorage.getItem(REMEMBERED_MATRICULE_KEY)).toBe(MATRICULE)
    await waitFor(() => expect(matriculeField().value).toBe(MATRICULE))
  })

  describe('the session-ended message', () => {
    const ended = (locale: (typeof LOCALES)[number] = 'fr') => labels(locale).sessionEnded

    it('says so, in each language, after a page ended the session on a 401 or a remote end', () => {
      for (const locale of LOCALES) {
        const { unmount } = renderScreen({ locale, search: '?ended=1' })
        expect(screen.getByText(ended(locale))).toBeTruthy()
        unmount()
      }
      expect(ended('fr')).toBe('Votre session a pris fin. Reconnectez-vous.')
      expect(ended('en')).toBe('Your session ended. Sign in again.')
      expect(ended('ar')).toBe('انتهت جلستك. سجّل الدخول مرة أخرى.')
    })

    it('says so after the idle end Connexion itself runs, with no tab open', async () => {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(identity))
      localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now() - 30 * 60_000))
      vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })))

      renderScreen()

      expect(await screen.findByText(ended())).toBeTruthy()
    })

    it('says so when the stored identity has passed its expiry', async () => {
      localStorage.setItem(
        SESSION_STORAGE_KEY,
        JSON.stringify({ ...identity, expiresAt: Date.now() - 60_000 }),
      )

      renderScreen()

      expect(await screen.findByText(ended())).toBeTruthy()
    })

    it('says it once for an identity past its expiry, and wipes what that session left', async () => {
      localStorage.setItem(
        SESSION_STORAGE_KEY,
        JSON.stringify({ ...identity, expiresAt: Date.now() - 60_000 }),
      )
      localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()))
      localStorage.setItem(YEAR_SELECTION_STORAGE_KEY, JSON.stringify({ uuid: identity.uuid }))
      const fetch = vi.fn(async () => new Response(null, { status: 204 }))
      vi.stubGlobal('fetch', fetch)

      renderScreen()

      expect(await screen.findByText(ended())).toBeTruthy()
      await waitFor(() => expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull())
      expect(localStorage.getItem(LAST_ACTIVITY_KEY)).toBeNull()
      expect(localStorage.getItem(YEAR_SELECTION_STORAGE_KEY)).toBeNull()
      // As after a 401: the Credential in the cookie expired with it, so nothing is posted.
      expect(fetch).not.toHaveBeenCalled()
      cleanup()

      renderScreen()
      await waitFor(() => expect(state()).toBe('idle'))
      expect(screen.queryByText(ended())).toBeNull()
    })

    it('says nothing for a stored entry that is not an identity', async () => {
      localStorage.setItem(SESSION_STORAGE_KEY, '{}')

      renderScreen()
      await waitFor(() => expect(state()).toBe('idle'))
      await Promise.resolve()

      expect(screen.queryByText(ended())).toBeNull()
    })

    it('says so at once for an idle end, while the proxy has not answered the logout', async () => {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(identity))
      localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now() - 30 * 60_000))
      // The logout never answers.
      vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => undefined)))

      renderScreen()

      expect(screen.getByText(ended())).toBeTruthy()
    })

    it('reads the marker once: the address drops it, and a restore from the cache hides it', async () => {
      window.history.replaceState(null, '', '/fr/connexion?ended=1&next=%2Ffr%2F')
      try {
        renderScreen()
        expect(await screen.findByText(ended())).toBeTruthy()
        expect(window.location.search).toBe('?next=%2Ffr%2F')

        window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))

        await waitFor(() => expect(screen.queryByText(ended())).toBeNull())
      } finally {
        window.history.replaceState(null, '', '/')
      }
    })

    it('says so again on a restore that finds a session ended since', async () => {
      renderScreen()
      await waitFor(() => expect(state()).toBe('idle'))
      expect(screen.queryByText(ended())).toBeNull()

      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(identity))
      localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now() - 30 * 60_000))
      vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })))
      window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))

      expect(await screen.findByText(ended())).toBeTruthy()
    })

    it('says nothing after a sign-out, a first visit or a session still in use', async () => {
      renderScreen()
      await waitFor(() => expect(state()).toBe('idle'))
      expect(screen.queryByText(ended())).toBeNull()
      cleanup()

      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(identity))
      localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()))
      renderScreen({ search: '' })
      await Promise.resolve()
      expect(screen.queryByText(ended())).toBeNull()
    })

    it('reads the page address when no search is injected', async () => {
      window.history.replaceState(null, '', '/fr/connexion?ended=1')
      try {
        renderScreen()
        expect(await screen.findByText(ended())).toBeTruthy()
      } finally {
        window.history.replaceState(null, '', '/')
      }
    })
  })

  it('leaves a session in use in another tab alone', async () => {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(identity))
    localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()))
    const fetch = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetch)

    renderScreen()
    await Promise.resolve()

    expect(fetch).not.toHaveBeenCalled()
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).not.toBeNull()
  })

  it('waits for an idle-end logout still in flight before signing in, so it cannot clear the new cookie', async () => {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(identity))
    localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now() - 30 * 60_000))
    const { order, logout, client } = slowLogout()
    const { onSignedIn } = renderScreen({ client })
    await waitFor(() => expect(order).toEqual(['logout sent']))

    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    submit()
    await waitFor(() => expect(client.getMfaStatus).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(client.login).not.toHaveBeenCalled()

    logout.resolve(new Response(null, { status: 204 }))
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith(identity))
    expect(order).toEqual(['logout sent', 'logout answered', 'login'])
  })

  it('waits for a retried logout still in flight before signing in', async () => {
    localStorage.setItem(LOGOUT_PENDING_KEY, '1')
    const { order, logout, client } = slowLogout()
    const { onSignedIn } = renderScreen({ client })
    await waitFor(() => expect(order).toEqual(['logout sent']))

    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    submit()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(client.login).not.toHaveBeenCalled()

    logout.resolve(new Response(null, { status: 204 }))
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith(identity))
    expect(order).toEqual(['logout sent', 'logout answered', 'login'])
  })

  it('signs in anyway once a logout has gone unanswered for the wait limit', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      localStorage.setItem(LOGOUT_PENDING_KEY, '1')
      const { order, client } = slowLogout()
      const { onSignedIn } = renderScreen({ client })
      await waitFor(() => expect(order).toEqual(['logout sent']))

      type(labels('fr').matricule, MATRICULE)
      type(labels('fr').password, PASSWORD)
      submit()
      await vi.advanceTimersByTimeAsync(LOGOUT_WAIT_LIMIT_MS - 100)
      expect(client.login).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(200)

      await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith(identity))
    } finally {
      vi.useRealTimers()
    }
  })

  it('still signs in when the leftover logout fails', async () => {
    localStorage.setItem(LOGOUT_PENDING_KEY, '1')
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('offline')
      }),
    )
    const { onSignedIn } = renderScreen()

    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    submit()

    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith(identity))
  })

  it('records the sign-in as activity, so the next page does not find the session idle', async () => {
    localStorage.setItem(LAST_ACTIVITY_KEY, '1')
    const { onSignedIn } = renderScreen({ storage: null })

    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    const before = Date.now()
    submit()

    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith(identity))
    expect(Number(localStorage.getItem(LAST_ACTIVITY_KEY))).toBeGreaterThanOrEqual(before)
  })

  it('server-renders a form that cannot put the password in the URL before it hydrates', () => {
    const html = renderToString(<SignIn locale="fr" next="/fr/" />)
    expect(html).toMatch(/<form[^>]*method="post"/)
    const submitButton = html.match(/<button[^>]*type="submit"[^>]*>/)?.[0] ?? ''
    expect(submitButton).toContain('disabled')
    for (const field of ['sign-in-matricule', 'sign-in-password']) {
      const input = html.match(new RegExp(`<input[^>]*id="${field}"[^>]*>`))?.[0] ?? ''
      expect(input).toContain('disabled')
    }
  })

  it('enables the form once it has mounted', () => {
    renderScreen()
    expect(disabled(consentBox('fr'))).toBe(false)
    // The submit is live; the consent box is the gate it names when pressed (F1 in the critique).
    expect(disabled(screen.getByRole('button', { name: labels('fr').submit }))).toBe(false)
    expect(disabled(screen.getByLabelText(labels('fr').password))).toBe(false)
  })

  it('shows the matricule and the password from the first render', () => {
    renderScreen()
    expect(state()).toBe('idle')
    expect(screen.getByRole('heading', { name: labels('fr').title })).toBeTruthy()
    expect(screen.getByLabelText(labels('fr').matricule)).toBeTruthy()
    expect(screen.getByLabelText(labels('fr').password)).toBeTruthy()
    expect(screen.queryByLabelText(labels('fr').code)).toBeNull()
    expect(screen.getByRole('button', { name: labels('fr').submit })).toBeTruthy()
    expect(screen.queryByRole('button', { name: labels('fr').back })).toBeNull()
  })

  it('names the product and keeps the phone keyboard from changing the matricule', () => {
    renderScreen()
    expect(screen.getByText('Progres')).toBeTruthy()
    const matricule = screen.getByLabelText(labels('fr').matricule)
    expect(matricule.getAttribute('autocapitalize')).toBe('none')
    expect(matricule.getAttribute('autocorrect')).toBe('off')
    const html = renderToString(<SignIn locale="fr" next="/fr/" />)
    expect(html.match(/<input[^>]*id="sign-in-matricule"[^>]*>/)?.[0]).toContain('spellcheck="false"')
  })

  it('signs in with one submit when no second factor applies, checking the status first', async () => {
    const calls: string[] = []
    const client = fakeClient({
      getMfaStatus: vi.fn(async () => {
        calls.push('status')
        return false
      }),
      login: vi.fn(async () => {
        calls.push('login')
        return identity
      }),
    })
    const { onSignedIn } = renderScreen({ client })

    type(labels('fr').matricule, ` ${MATRICULE} `)
    type(labels('fr').password, PASSWORD)
    submit()

    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith(identity))
    expect(calls).toEqual(['status', 'login'])
    expect(client.getMfaStatus).toHaveBeenCalledWith(MATRICULE)
    expect(client.login).toHaveBeenCalledWith({ username: MATRICULE, password: PASSWORD })
  })

  it('shows Checking while the two-factor status is fetched, then Submitting', async () => {
    const status = deferred<boolean>()
    const pending = deferred<typeof identity>()
    const client = fakeClient({
      getMfaStatus: vi.fn(() => status.promise),
      login: vi.fn(() => pending.promise),
    })
    const { onSignedIn } = renderScreen({ client })

    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    submit()

    expect(state()).toBe('checking')
    expect(screen.getByText(labels('fr').checking)).toBeTruthy()
    expect(client.login).not.toHaveBeenCalled()

    status.resolve(false)
    await waitFor(() => expect(state()).toBe('submitting'))
    expect(screen.getByText(labels('fr').submitting)).toBeTruthy()

    pending.resolve(identity)
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith(identity))
  })

  it('reveals the code with the password still filled in, then sends all three', async () => {
    const pending = deferred<typeof identity>()
    const client = fakeClient({
      getMfaStatus: vi.fn(async () => true),
      login: vi.fn(() => pending.promise),
    })
    const { onSignedIn } = renderScreen({ client })

    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    submit()

    await waitFor(() => expect(state()).toBe('second-factor'))
    expect(client.login).not.toHaveBeenCalled()
    expect((screen.getByLabelText(labels('fr').password) as HTMLInputElement).value).toBe(PASSWORD)
    const code = screen.getByLabelText(labels('fr').code) as HTMLInputElement
    expect(code.value).toBe('')
    expect(code.getAttribute('pattern')).toBe('[0-9]{6}')
    // The status answered for this matricule; it cannot change under the code step.
    expect((screen.getByLabelText(labels('fr').matricule) as HTMLInputElement).disabled).toBe(true)

    type(labels('fr').code, CODE)
    submit()

    expect(state()).toBe('submitting')
    expect(screen.getByText(labels('fr').submitting)).toBeTruthy()
    await waitFor(() =>
      expect(client.login).toHaveBeenCalledWith({
        username: MATRICULE,
        password: PASSWORD,
        code: CODE,
      }),
    )
    expect(client.getMfaStatus).toHaveBeenCalledTimes(1)

    pending.resolve(identity)
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith(identity))
  })

  it('sends one request however often the form is submitted while it is busy', async () => {
    const status = deferred<boolean>()
    const client = fakeClient({ getMfaStatus: vi.fn(() => status.promise) })
    const { onSignedIn } = renderScreen({ client })

    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    submit()
    submit()
    status.resolve(false)
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledTimes(1))
    submit()

    expect(client.getMfaStatus).toHaveBeenCalledTimes(1)
    expect(client.login).toHaveBeenCalledTimes(1)
  })

  it('empties the password and the code before it hands over to the next page', async () => {
    const client = fakeClient({ getMfaStatus: vi.fn(async () => true) })
    const fieldsAtHandover: string[] = []
    renderScreen({
      client,
      onSignedIn: () => {
        fieldsAtHandover.push(
          (screen.getByLabelText(labels('fr').password) as HTMLInputElement).value,
          (screen.getByLabelText(labels('fr').code) as HTMLInputElement).value,
        )
      },
    })

    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    submit()
    await waitFor(() => expect(state()).toBe('second-factor'))
    type(labels('fr').code, CODE)
    submit()

    await waitFor(() => expect(fieldsAtHandover).toHaveLength(2))
    expect(fieldsAtHandover).toEqual(['', ''])
  })

  it('empties the password before the browser leaves for the next page', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })
    let passwordAtHandover: string | null = null
    assign.mockImplementation(() => {
      passwordAtHandover = (screen.getByLabelText(labels('fr').password) as HTMLInputElement).value
    })
    renderScreen({ onSignedIn: undefined })

    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    submit()

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/fr/'))
    expect(passwordAtHandover).toBe('')
  })

  it('opens Accueil after sign-in, not the CGU page', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })
    render(<SignIn locale="ar" client={fakeClient()} isOnline={() => true} />)

    type(labels('ar').matricule, MATRICULE)
    type(labels('ar').password, PASSWORD)
    submit()

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/ar/'))
    expect(assign).toHaveBeenCalledTimes(1)
  })

  it('names a wrong password with the existing message and keeps the form', async () => {
    const client = fakeClient({
      login: vi.fn(async () => {
        throw new InvalidCredentialsError()
      }),
    })
    renderScreen({ client })

    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    submit()

    await waitFor(() => expect(state()).toBe('invalid-credentials'))
    expect(screen.getByRole('alert').textContent).toBe(labels('fr').invalidCredentials)
    expect(screen.queryByLabelText(labels('fr').code)).toBeNull()
    expect((screen.getByLabelText(labels('fr').password) as HTMLInputElement).value).toBe(PASSWORD)
  })

  it('names both a wrong password and a wrong code, and never repeats the client wording', async () => {
    const client = fakeClient({
      getMfaStatus: vi.fn(async () => true),
      login: vi.fn(async () => {
        throw new InvalidCredentialsError()
      }),
    })
    renderScreen({ client })

    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    submit()
    await waitFor(() => expect(state()).toBe('second-factor'))
    type(labels('fr').code, CODE)
    submit()

    await waitFor(() => expect(state()).toBe('invalid-credentials'))
    // A rejected code keeps the code step, so the student types a fresh code and retries.
    expect(screen.getByLabelText(labels('fr').code)).toBeTruthy()
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toBe(labels('fr').invalidCredentials)
    expect(alert.textContent).toContain('Mot de passe')
    expect(alert.textContent).toContain('code')
    expect(screen.queryByText('MESRS rejected the credentials')).toBeNull()
  })

  it('asks a rate-limited student to wait, without offering another attempt', async () => {
    const client = fakeClient({
      getMfaStatus: vi.fn(async () => {
        throw new TooManyAttemptsError()
      }),
    })
    renderScreen({ client })

    type(labels('fr').matricule, MATRICULE)
    submit()

    await waitFor(() => expect(state()).toBe('too-many-attempts'))
    expect(screen.getByRole('alert').textContent).toBe(labels('fr').tooManyAttempts)
    expect(disabled(screen.getByRole('button', { name: labels('fr').submit }))).toBe(true)
  })

  it('names a plain cause for an upstream failure', async () => {
    const client = fakeClient({
      getMfaStatus: vi.fn(async () => {
        throw new UpstreamError(503)
      }),
    })
    renderScreen({ client })

    type(labels('fr').matricule, MATRICULE)
    submit()

    await waitFor(() => expect(state()).toBe('upstream-error'))
    expect(screen.getByRole('alert').textContent).toBe(labels('fr').upstreamError)
    expect(screen.queryByText(/MESRS answered/)).toBeNull()
    expect(disabled(screen.getByRole('button', { name: labels('fr').submit }))).toBe(false)
  })

  it('tells an offline student the sign-in did not reach MESRS', async () => {
    const client = fakeClient()
    renderScreen({ client, isOnline: () => false })

    type(labels('fr').matricule, MATRICULE)
    submit()

    await waitFor(() => expect(state()).toBe('offline'))
    expect(screen.getByRole('alert').textContent).toBe(labels('fr').offline)
    expect(client.getMfaStatus).not.toHaveBeenCalled()
  })

  it('treats a request that never reached MESRS as offline, even when the browser claims a connection', async () => {
    const client = fakeClient({
      getMfaStatus: vi.fn(async () => {
        throw new UpstreamError(null)
      }),
    })
    renderScreen({ client, isOnline: () => true })

    type(labels('fr').matricule, MATRICULE)
    submit()

    await waitFor(() => expect(state()).toBe('offline'))
    expect(screen.getByRole('alert').textContent).toBe(labels('fr').offline)
  })

  it('treats a timed-out request as an upstream failure, not an offline one', async () => {
    const client = fakeClient({
      getMfaStatus: vi.fn(async () => {
        throw new RequestTimeoutError()
      }),
    })
    renderScreen({ client, isOnline: () => true })

    type(labels('fr').matricule, MATRICULE)
    submit()

    await waitFor(() => expect(state()).toBe('upstream-error'))
    expect(screen.getByRole('alert').textContent).toBe(labels('fr').upstreamError)
  })

  it('keeps a login attempt offline from reaching MESRS', async () => {
    let online = true
    const client = fakeClient({ getMfaStatus: vi.fn(async () => true) })
    renderScreen({ client, isOnline: () => online })

    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    submit()
    await waitFor(() => expect(state()).toBe('second-factor'))

    online = false
    type(labels('fr').code, CODE)
    submit()

    await waitFor(() => expect(state()).toBe('offline'))
    expect(screen.getByRole('alert').textContent).toBe(labels('fr').offline)
    expect(client.login).not.toHaveBeenCalled()
    expect((screen.getByLabelText(labels('fr').password) as HTMLInputElement).value).toBe(PASSWORD)
    expect(screen.getByLabelText(labels('fr').code)).toBeTruthy()
  })

  it('clears the password and code when Retour leaves the code step', async () => {
    const client = fakeClient({ getMfaStatus: vi.fn(async () => true) })
    renderScreen({ client })

    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    submit()
    await waitFor(() => expect(state()).toBe('second-factor'))
    type(labels('fr').code, CODE)

    fireEvent.click(screen.getByRole('button', { name: labels('fr').back }))

    expect(state()).toBe('idle')
    expect(screen.queryByLabelText(labels('fr').code)).toBeNull()
    expect((screen.getByLabelText(labels('fr').password) as HTMLInputElement).value).toBe('')
    const matricule = screen.getByLabelText(labels('fr').matricule) as HTMLInputElement
    expect(matricule.value).toBe(MATRICULE)
    expect(matricule.disabled).toBe(false)
    expect(client.login).not.toHaveBeenCalled()
  })

  it('keeps the password out of browser storage while the student fetches a code', async () => {
    renderScreen({ client: fakeClient({ getMfaStatus: vi.fn(async () => true) }) })

    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    submit()
    await waitFor(() => expect(state()).toBe('second-factor'))

    for (const storage of [localStorage, sessionStorage]) {
      for (let index = 0; index < storage.length; index += 1) {
        expect(storage.getItem(storage.key(index) ?? '')).not.toContain(PASSWORD)
      }
    }
  })

  it('offers no forgotten-password link and no biometric prompt', () => {
    const { container } = renderScreen()
    // The source-code and Android release links are the only ways off this screen, and neither
    // leads to a recovery flow the app cannot actually run: recovery is not a thing MESRS offers.
    expect([...container.querySelectorAll('main a')].map((link) => link.getAttribute('href'))).toEqual([
      SOURCE_URL,
      ANDROID_URL,
    ])
    expect(screen.queryByText(/oubli/i)).toBeNull()
    expect(screen.queryByText(/biom/i)).toBeNull()
  })

  it('renders its wording in Arabic, French and English', () => {
    for (const locale of LOCALES) {
      renderScreen({ locale })
      expect(screen.getByRole('heading', { name: labels(locale).title })).toBeTruthy()
      expect(screen.getByRole('button', { name: labels(locale).submit })).toBeTruthy()
      cleanup()
    }
  })

  it('states each failure in the active language', async () => {
    for (const locale of LOCALES) {
      const client = fakeClient()
      renderScreen({ locale, client, isOnline: () => false })
      type(labels(locale).matricule, MATRICULE)
      submit()
      await waitFor(() => expect(state()).toBe('offline'))
      expect(screen.getByRole('alert').textContent).toBe(labels(locale).offline)
      cleanup()
    }
  })
})

describe('remembering the matricule', () => {
  it('starts unticked with an empty matricule on a first visit', () => {
    const storage = memoryStorage()
    renderScreen({ storage })

    expect(rememberBox().checked).toBe(false)
    expect(matriculeField().value).toBe('')
    expect(storage.values.size).toBe(0)
  })

  it('labels the box in Arabic, French and English', () => {
    for (const locale of LOCALES) {
      renderScreen({ locale, storage: memoryStorage() })
      const box = rememberBox(locale)
      expect(box.type).toBe('checkbox')
      cleanup()
    }
  })

  it('is a real checkbox in the tab order, toggled by a click on its label', () => {
    renderScreen({ storage: memoryStorage() })
    const box = rememberBox()
    const label = screen.getByText(labels('fr').remember)

    expect(box.disabled).toBe(false)
    expect(box.tabIndex).toBe(0)
    expect(label.closest('label')).not.toBeNull()

    fireEvent.click(label)
    expect(box.checked).toBe(true)
    fireEvent.click(box)
    expect(box.checked).toBe(false)
  })

  it('mirrors in Arabic: the box leads its label from the reading edge', () => {
    renderScreen({ locale: 'ar', storage: memoryStorage() })
    const box = rememberBox('ar')
    const option = box.closest('label')!

    // A flex row in document order puts the box at the inline start, so `dir="rtl"` on the page
    // moves it to the right with no rule of its own; the stylesheet test bans physical sides.
    expect(option.className).toBe(signInClasses.remember)
    expect(option.firstElementChild).toBe(box)
    expect(option.textContent).toBe(labels('ar').remember)
    expect(option.querySelector('[dir]')).toBeNull()
  })

  it('keeps the trimmed matricule once sign-in succeeds with the box ticked', async () => {
    const storage = memoryStorage()
    const pending = deferred<typeof identity>()
    const client = fakeClient({ login: vi.fn(() => pending.promise) })
    const { onSignedIn } = renderScreen({ client, storage })

    type(labels('fr').matricule, `  ${MATRICULE} `)
    type(labels('fr').password, PASSWORD)
    fireEvent.click(rememberBox())
    submit()

    await waitFor(() => expect(client.login).toHaveBeenCalled())
    expect(storage.values.has(REMEMBERED_MATRICULE_KEY)).toBe(false)

    pending.resolve(identity)
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith(identity))
    expect(storage.values.get(REMEMBERED_MATRICULE_KEY)).toBe(MATRICULE)
  })

  it('leaves the store as it was when sign-in fails', async () => {
    const storage = memoryStorage()
    keptBy(storage)
    const client = fakeClient({
      login: vi.fn(async () => {
        throw new InvalidCredentialsError()
      }),
    })
    renderScreen({ client, storage })
    await waitFor(() => expect(matriculeField().value).toBe(MATRICULE))

    type(labels('fr').matricule, '2026999999')
    type(labels('fr').password, PASSWORD)
    fireEvent.click(rememberBox())
    submit()

    await waitFor(() => expect(state()).toBe('invalid-credentials'))
    expect(storage.values.get(REMEMBERED_MATRICULE_KEY)).toBe(MATRICULE)
  })

  it('keeps nothing when a ticked sign-in fails on a first visit', async () => {
    const storage = memoryStorage()
    const client = fakeClient({
      login: vi.fn(async () => {
        throw new InvalidCredentialsError()
      }),
    })
    renderScreen({ client, storage })

    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    fireEvent.click(rememberBox())
    submit()

    await waitFor(() => expect(state()).toBe('invalid-credentials'))
    expect(storage.values.has(REMEMBERED_MATRICULE_KEY)).toBe(false)
  })

  it('erases a saved matricule when the student signs in with the box unticked', async () => {
    const storage = memoryStorage()
    keptBy(storage)
    const { onSignedIn } = renderScreen({ storage })
    await waitFor(() => expect(rememberBox().checked).toBe(true))

    fireEvent.click(rememberBox())
    type(labels('fr').password, PASSWORD)
    submit()

    await waitFor(() => expect(onSignedIn).toHaveBeenCalled())
    expect(storage.values.has(REMEMBERED_MATRICULE_KEY)).toBe(false)
  })

  it('opens with the saved matricule, the box ticked and the cursor in the password', async () => {
    const storage = memoryStorage()
    keptBy(storage)
    renderScreen({ storage })

    await waitFor(() => expect(matriculeField().value).toBe(MATRICULE))
    expect(rememberBox().checked).toBe(true)
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText(labels('fr').password)),
    )
  })

  it('leaves the focus alone when nothing was saved', async () => {
    renderScreen({ storage: memoryStorage() })

    await waitFor(() => expect(disabled(screen.getByLabelText(labels('fr').password))).toBe(false))
    expect(document.activeElement).not.toBe(screen.getByLabelText(labels('fr').password))
  })

  it('keeps the matricule and the box when Retour leaves the code step', async () => {
    const storage = memoryStorage()
    const client = fakeClient({ getMfaStatus: vi.fn(async () => true) })
    renderScreen({ client, storage })

    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    fireEvent.click(rememberBox())
    submit()
    await waitFor(() => expect(state()).toBe('second-factor'))

    fireEvent.click(screen.getByRole('button', { name: labels('fr').back }))

    expect(state()).toBe('idle')
    expect(matriculeField().value).toBe(MATRICULE)
    expect(rememberBox().checked).toBe(true)
    expect(storage.values.size).toBe(0)
  })

  it('stores the matricule and nothing else after a sign-in with a code', async () => {
    const storage = memoryStorage()
    const client = fakeClient({ getMfaStatus: vi.fn(async () => true) })
    const { onSignedIn } = renderScreen({ client, storage })

    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    fireEvent.click(rememberBox())
    submit()
    await waitFor(() => expect(state()).toBe('second-factor'))
    type(labels('fr').code, CODE)
    submit()

    await waitFor(() => expect(onSignedIn).toHaveBeenCalled())
    expect([...storage.values.entries()]).toEqual([
      [REMEMBERED_MATRICULE_KEY, MATRICULE],
      [STAY_SIGNED_IN_KEY, MATRICULE],
    ])
    for (const store of [localStorage, sessionStorage]) {
      for (let index = 0; index < store.length; index += 1) {
        const value = store.getItem(store.key(index) ?? '') ?? ''
        expect(value).not.toContain(PASSWORD)
        expect(value).not.toContain(CODE)
      }
    }
  })

  it('signs in as if nothing was saved when the browser blocks storage', async () => {
    const { onSignedIn } = renderScreen({ storage: blockedStorage() })

    await waitFor(() => expect(disabled(screen.getByLabelText(labels('fr').password))).toBe(false))
    expect(matriculeField().value).toBe('')
    expect(rememberBox().checked).toBe(false)

    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    fireEvent.click(rememberBox())
    submit()

    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith(identity))
  })

  it('signs in with the box unticked when the browser blocks storage', async () => {
    const { onSignedIn } = renderScreen({ storage: blockedStorage() })

    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    submit()

    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith(identity))
  })

  it('remembers through the browser’s own storage by default', async () => {
    const { onSignedIn } = renderScreen()

    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    fireEvent.click(rememberBox())
    submit()

    await waitFor(() => expect(onSignedIn).toHaveBeenCalled())
    expect(localStorage.getItem(REMEMBERED_MATRICULE_KEY)).toBe(MATRICULE)
  })

  it('signs in as if nothing was saved when there is no storage at all', async () => {
    keptBy(localStorage)
    const { onSignedIn } = renderScreen({ storage: null })

    await waitFor(() => expect(disabled(screen.getByLabelText(labels('fr').password))).toBe(false))
    expect(matriculeField().value).toBe('')
    expect(rememberBox().checked).toBe(false)

    type(labels('fr').matricule, '2026999999')
    type(labels('fr').password, PASSWORD)
    fireEvent.click(rememberBox())
    submit()

    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith(identity))
    expect(localStorage.getItem(REMEMBERED_MATRICULE_KEY)).toBe(MATRICULE)
  })

  it('signs in as if nothing was saved when reading localStorage itself throws', async () => {
    restoreLocalStorage = blockLocalStorageProperty()
    const { onSignedIn } = renderScreen()

    await waitFor(() => expect(disabled(screen.getByLabelText(labels('fr').password))).toBe(false))
    expect(matriculeField().value).toBe('')
    expect(rememberBox().checked).toBe(false)

    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    fireEvent.click(rememberBox())
    submit()

    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith(identity))
  })

  it('clears a prefilled matricule when another tab signs out and erases it', async () => {
    const storage = memoryStorage()
    keptBy(storage)
    renderScreen({ storage })
    await waitFor(() => expect(matriculeField().value).toBe(MATRICULE))

    storage.removeItem(REMEMBERED_MATRICULE_KEY)
    window.dispatchEvent(new StorageEvent('storage', { key: REMEMBERED_MATRICULE_KEY, newValue: null }))

    await waitFor(() => expect(matriculeField().value).toBe(''))
    expect(rememberBox().checked).toBe(false)
  })

  it('keeps what the student typed when another tab erases the saved matricule', async () => {
    const storage = memoryStorage()
    keptBy(storage)
    renderScreen({ storage })
    await waitFor(() => expect(matriculeField().value).toBe(MATRICULE))

    type(labels('fr').matricule, '2026999999')
    window.dispatchEvent(new StorageEvent('storage', { key: null, newValue: null }))

    expect(matriculeField().value).toBe('2026999999')
    // Stay signed in belonged to the remembered student; typing another matricule unticked it.
    expect(rememberBox().checked).toBe(false)
  })
})

describe('a Connexion page the browser restores from its back/forward cache', () => {
  const pageshow = (persisted: boolean): Event => Object.assign(new Event('pageshow'), { persisted })
  const passwordField = () => screen.getByLabelText(labels('fr').password) as HTMLInputElement

  /** Leaves the form mid-sign-in on an account with a code: everything typed, the call still out. */
  const leaveSubmitting = async (props: Partial<SignInProps> = {}) => {
    const login = deferred<typeof identity>()
    const client = fakeClient({
      getMfaStatus: vi.fn(async () => true),
      login: vi.fn(() => login.promise),
    })
    const rendered = renderScreen({ client, ...props })
    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    submit()
    await waitFor(() => expect(state()).toBe('second-factor'))
    type(labels('fr').code, CODE)
    submit()
    await waitFor(() => expect(state()).toBe('submitting'))
    return { ...rendered, client, login }
  }

  it('comes back as a fresh form: nothing typed, no code step, and one request per submit', async () => {
    const { client } = await leaveSubmitting({ storage: memoryStorage() })

    window.dispatchEvent(pageshow(true))

    await waitFor(() => expect(state()).toBe('idle'))
    expect(passwordField().value).toBe('')
    expect(screen.queryByLabelText(labels('fr').code)).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('button', { name: labels('fr').back })).toBeNull()

    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    submit()
    submit()

    await waitFor(() => expect(state()).toBe('second-factor'))
    expect(client.getMfaStatus).toHaveBeenCalledTimes(2)
    expect(client.login).toHaveBeenCalledTimes(1)
  })

  it('shows the remembered matricule with the box ticked, whatever was typed before', async () => {
    const storage = memoryStorage()
    keptBy(storage)
    renderScreen({ storage, client: fakeClient({ getMfaStatus: vi.fn(async () => true) }) })
    await waitFor(() => expect(matriculeField().value).toBe(MATRICULE))
    type(labels('fr').matricule, '2026999999')
    fireEvent.click(rememberBox())
    type(labels('fr').password, PASSWORD)
    submit()
    await waitFor(() => expect(state()).toBe('second-factor'))

    window.dispatchEvent(pageshow(true))

    await waitFor(() => expect(state()).toBe('idle'))
    expect(matriculeField().value).toBe(MATRICULE)
    expect(rememberBox().checked).toBe(true)
    expect(passwordField().value).toBe('')
  })

  it('shows an empty matricule with the box unticked when nothing is remembered', async () => {
    const storage = memoryStorage()
    renderScreen({ storage, client: fakeClient({ getMfaStatus: vi.fn(async () => true) }) })
    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    submit()
    await waitFor(() => expect(state()).toBe('second-factor'))
    fireEvent.click(rememberBox())
    expect(rememberBox().checked).toBe(true)

    window.dispatchEvent(pageshow(true))

    await waitFor(() => expect(state()).toBe('idle'))
    expect(matriculeField().value).toBe('')
    expect(rememberBox().checked).toBe(false)
    expect(storage.values.size).toBe(0)
  })

  it('leaves the form as it is on a plain page show', async () => {
    const { client } = await leaveSubmitting({ storage: memoryStorage() })

    window.dispatchEvent(pageshow(false))
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(state()).toBe('submitting')
    expect(matriculeField().value).toBe(MATRICULE)
    expect(passwordField().value).toBe(PASSWORD)
    expect((screen.getByLabelText(labels('fr').code) as HTMLInputElement).value).toBe(CODE)
    expect(client.login).toHaveBeenCalledTimes(1)
  })

  it('stops listening once the screen is gone', () => {
    const added = vi.spyOn(window, 'addEventListener')
    const removed = vi.spyOn(window, 'removeEventListener')
    const { unmount } = renderScreen({ storage: memoryStorage() })
    const listeners = added.mock.calls.filter(([type]) => type === 'pageshow').map(([, fn]) => fn)
    expect(listeners).toHaveLength(1)

    unmount()

    expect(removed.mock.calls.filter(([type]) => type === 'pageshow').map(([, fn]) => fn)).toEqual(
      listeners,
    )
    added.mockRestore()
    removed.mockRestore()
  })

  it('ends a sign-in that was still out when the page was cached and succeeds later', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetch)
    const storage = memoryStorage()
    const { onSignedIn, login } = await leaveSubmitting({ storage })
    window.dispatchEvent(pageshow(true))
    await waitFor(() => expect(state()).toBe('idle'))
    // An earlier session's activity record, still inside the limit.
    localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()))

    // The real client saves the identity before `login` resolves; the proxy has set the cookie.
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(identity))
    login.resolve(identity)

    // The idle end runs from a mount effect behind the island's hydration; under a full parallel
    // suite that can take longer than the default wait, so this one gives it room.
    await waitFor(
      () =>
        expect(fetch).toHaveBeenCalledWith(LOGOUT_PATH, {
          method: 'POST',
          credentials: 'same-origin',
        }),
      { timeout: 5000 },
    )
    expect(onSignedIn).not.toHaveBeenCalled()
    expect(state()).toBe('idle')
    expect(storage.values.size).toBe(0)
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull()
    expect(localStorage.getItem(LAST_ACTIVITY_KEY)).toBeNull()
    await waitFor(() => expect(localStorage.getItem(LOGOUT_PENDING_KEY)).toBeNull())
  })

  it('ends a session left idle and retries a pending logout when it comes back, as a fresh load does', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetch)
    renderScreen({ storage: memoryStorage() })
    await Promise.resolve()
    expect(fetch).not.toHaveBeenCalled()

    // Signed in elsewhere, then left: the session went idle behind this cached page.
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(identity))
    localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now() - 31 * 60_000))
    window.dispatchEvent(pageshow(true))

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull()

    // A logout an earlier page could not deliver is retried on the next restore too.
    localStorage.setItem(LOGOUT_PENDING_KEY, '1')
    window.dispatchEvent(pageshow(true))

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(localStorage.getItem(LOGOUT_PENDING_KEY)).toBeNull())
  })

  it('ignores a two-factor status that was still out when the page was cached', async () => {
    const status = deferred<boolean>()
    const client = fakeClient({ getMfaStatus: vi.fn(() => status.promise) })
    renderScreen({ client, storage: memoryStorage() })
    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    submit()
    await waitFor(() => expect(state()).toBe('checking'))
    window.dispatchEvent(pageshow(true))
    await waitFor(() => expect(state()).toBe('idle'))

    status.resolve(true)
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(state()).toBe('idle')
    expect(screen.queryByLabelText(labels('fr').code)).toBeNull()
  })

  it('ignores a stale failure, so it neither shows a problem nor frees a submit in flight', async () => {
    let failStale!: (error: unknown) => void
    const stale = new Promise<typeof identity>((_, reject) => {
      failStale = reject
    })
    const status = deferred<boolean>()
    const getMfaStatus = vi.fn().mockResolvedValueOnce(true).mockReturnValueOnce(status.promise)
    const client = fakeClient({ getMfaStatus, login: vi.fn(() => stale) })
    renderScreen({ client, storage: memoryStorage() })
    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    submit()
    await waitFor(() => expect(state()).toBe('second-factor'))
    type(labels('fr').code, CODE)
    submit()
    await waitFor(() => expect(state()).toBe('submitting'))
    window.dispatchEvent(pageshow(true))
    await waitFor(() => expect(state()).toBe('idle'))

    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    submit()
    await waitFor(() => expect(state()).toBe('checking'))
    failStale(new InvalidCredentialsError())
    await new Promise((resolve) => setTimeout(resolve, 20))
    submit()

    expect(getMfaStatus).toHaveBeenCalledTimes(2)
    expect(state()).toBe('checking')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('ends a sign-in that was still out when the page was cached before the fresh form signs in', async () => {
    const stale = deferred<typeof identity>()
    const order: string[] = []
    const logout = deferred<Response>()
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        order.push('logout sent')
        const response = await logout.promise
        order.push('logout answered')
        return response
      }),
    )
    const login = vi
      .fn()
      .mockReturnValueOnce(stale.promise)
      .mockImplementationOnce(async () => {
        order.push('login')
        return identity
      })
    const endSession = vi.fn(async () => undefined)
    const client = fakeClient({ login, endSession })
    const { onSignedIn } = renderScreen({ client, storage: memoryStorage() })
    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    submit()
    await waitFor(() => expect(login).toHaveBeenCalledTimes(1))
    window.dispatchEvent(pageshow(true))
    await waitFor(() => expect(state()).toBe('idle'))

    // The fresh form signs in before the stale login has answered.
    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    submit()
    stale.resolve(identity)
    await waitFor(() => expect(order).toEqual(['logout sent']))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(login).toHaveBeenCalledTimes(1)
    expect(endSession).toHaveBeenCalled()

    logout.resolve(new Response(null, { status: 204 }))
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith(identity))
    expect(order).toEqual(['logout sent', 'logout answered', 'login'])
  })

  it('lets a later sign-out in another tab clear the matricule it restored', async () => {
    const storage = memoryStorage()
    await leaveSubmitting({ storage })
    keptBy(storage)
    window.dispatchEvent(pageshow(true))
    await waitFor(() => expect(matriculeField().value).toBe(MATRICULE))

    storage.removeItem(REMEMBERED_MATRICULE_KEY)
    window.dispatchEvent(new StorageEvent('storage', { key: REMEMBERED_MATRICULE_KEY, newValue: null }))

    await waitFor(() => expect(matriculeField().value).toBe(''))
    expect(rememberBox().checked).toBe(false)
  })

  it.each([
    ['fr', 'passent par Cloudflare et par le serveur de ce site', /uniquement vers/],
    ['en', 'passes through Cloudflare and this site', /goes only to/],
    ['ar', 'عبر Cloudflare وخادم هذا الموقع', /progres\.mesrs\.dz فقط/],
  ] as const)('says a login crosses Cloudflare and the site server, in %s', (locale, path, directClaim) => {
    render(<SignIn locale={locale} client={fakeClient()} />)
    const notice = screen.getByRole('main').querySelector(`.${signInClasses.privacy}`)?.textContent
    expect(notice).toContain(path)
    expect(notice).toContain('progres.mesrs.dz')
    expect(notice).not.toMatch(directClaim)
  })

  it('starts with consent unchecked and refuses a real login until it is checked', async () => {
    const client = fakeClient()
    const { onSignedIn } = renderScreen({ client })

    const box = consentBox('fr')
    expect(box.checked).toBe(false)
    // Required to a screen reader, but not to the browser's own validation: the button is live and
    // the app is what refuses and says why, in the student's language.
    expect(box.getAttribute('aria-required')).toBe('true')

    const submitButton = screen.getByRole('button', { name: labels('fr').submit })
    expect(disabled(submitButton)).toBe(false)

    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    // A real press, not a bare `submit` event: this is the path a student takes.
    fireEvent.click(submitButton)

    expect(client.getMfaStatus).not.toHaveBeenCalled()
    expect(client.login).not.toHaveBeenCalled()
    expect(onSignedIn).not.toHaveBeenCalled()
    // Pressing it says why it is closed, and the box takes focus so the fix is one key away.
    expect(await screen.findByText(labels('fr').consentRequired)).toBeTruthy()
    expect(document.activeElement).toBe(box)

    fireEvent.click(box)
    expect(box.checked).toBe(true)
    expect(screen.queryByText(labels('fr').consentRequired)).toBeNull()

    fireEvent.click(submitButton)
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith(identity))
  })

  it('allows Demo mode without checking consent', async () => {
    const { onSignedIn } = renderScreen()

    expect(consentBox('fr').checked).toBe(false)
    const demoButton = screen.getByRole('button', { name: labels('fr').demo })
    expect(disabled(demoButton)).toBe(false)

    fireEvent.click(demoButton)
    await waitFor(() => expect(onSignedIn).toHaveBeenCalled())
  })

  it('styles every class in signInClasses inside signInCss', () => {
    for (const className of Object.values(signInClasses)) {
      expect(signInCss).toContain(`.${className}`)
    }
  })

  it('toggles password visibility between hidden and plain text', () => {
    renderScreen()
    const input = screen.getByLabelText(labels('fr').password) as HTMLInputElement
    const toggle = screen.getByRole('button', { name: labels('fr').showPassword })

    expect(input.type).toBe('password')
    expect(toggle.getAttribute('aria-pressed')).toBe('false')

    fireEvent.click(toggle)
    expect(input.type).toBe('text')
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    expect(toggle.getAttribute('aria-label')).toBe(labels('fr').hidePassword)

    fireEvent.click(toggle)
    expect(input.type).toBe('password')
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
  })
})

describe('staying signed in', () => {
  /** A browser with the Credential Management API, holding at most one saved login. */
  const browserPasswords = (saved: { id: string; password: string } | null = null) => {
    class FakePasswordCredential {
      readonly type = 'password'
      readonly id: string
      readonly password: string
      constructor(data: { id: string; password: string }) {
        this.id = data.id
        this.password = data.password
      }
    }
    const credentials = {
      store: vi.fn(async () => undefined),
      get: vi.fn(async () => (saved === null ? null : new FakePasswordCredential(saved))),
      preventSilentAccess: vi.fn(async () => undefined),
    }
    vi.stubGlobal('PasswordCredential', FakePasswordCredential)
    Object.defineProperty(navigator, 'credentials', { configurable: true, value: credentials })
    return credentials
  }

  afterEach(() => {
    Object.defineProperty(navigator, 'credentials', { configurable: true, value: undefined })
    sessionStorage.clear()
  })

  it('marks the session as kept and offers the browser the login when the box is ticked', async () => {
    const credentials = browserPasswords()
    const { onSignedIn } = renderScreen()

    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    fireEvent.click(rememberBox())
    submit()

    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith(identity))
    expect(localStorage.getItem(LAST_ACTIVITY_KEY)).toBe('stay')
    expect(credentials.store).toHaveBeenCalledTimes(1)
    expect(credentials.store.mock.calls[0]).toEqual([
      expect.objectContaining({ id: MATRICULE, password: PASSWORD }),
    ])
    expect(credentials.preventSilentAccess).not.toHaveBeenCalled()
  })

  it('keeps the idle end and stops silent sign-in when the box is left unticked', async () => {
    const credentials = browserPasswords()
    const { onSignedIn } = renderScreen()

    type(labels('fr').matricule, MATRICULE)
    type(labels('fr').password, PASSWORD)
    submit()

    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith(identity))
    expect(localStorage.getItem(LAST_ACTIVITY_KEY)).not.toBe('stay')
    expect(credentials.store).not.toHaveBeenCalled()
    expect(credentials.preventSilentAccess).toHaveBeenCalledTimes(1)
  })

  it('signs in again with the saved login, with no form, once the session has run out', async () => {
    keptBy(localStorage)
    const credentials = browserPasswords({ id: MATRICULE, password: PASSWORD })
    const client = fakeClient()
    const { onSignedIn } = renderScreen({ client })

    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith(identity))
    expect(credentials.get).toHaveBeenCalledWith(
      expect.objectContaining({ password: true, mediation: 'silent' }),
    )
    expect(client.login).toHaveBeenCalledWith({ username: MATRICULE, password: PASSWORD })
    expect(localStorage.getItem(LAST_ACTIVITY_KEY)).toBe('stay')
    // The browser already has it; saving it again would prompt the student for nothing.
    expect(credentials.store).not.toHaveBeenCalled()
  })

  it('leaves a two-factor account on the form, with the saved password nowhere on the page', async () => {
    keptBy(localStorage)
    browserPasswords({ id: MATRICULE, password: PASSWORD })
    const client = fakeClient({ getMfaStatus: vi.fn(async () => true) })
    const { onSignedIn } = renderScreen({ client })

    await waitFor(() => expect(client.getMfaStatus).toHaveBeenCalled())
    await waitFor(() => expect(state()).toBe('idle'))
    expect(client.login).not.toHaveBeenCalled()
    expect(onSignedIn).not.toHaveBeenCalled()
    expect((screen.getByLabelText(labels('fr').password) as HTMLInputElement).value).toBe('')
  })

  it('never signs in on its own for a matricule kept by the old remember box', async () => {
    localStorage.setItem(REMEMBERED_MATRICULE_KEY, MATRICULE)
    const credentials = browserPasswords({ id: MATRICULE, password: PASSWORD })
    const client = fakeClient()
    renderScreen({ client })

    await waitFor(() => expect(matriculeField().value).toBe(MATRICULE))
    expect(rememberBox().checked).toBe(false)
    await Promise.resolve()
    expect(credentials.get).not.toHaveBeenCalled()
    expect(client.getMfaStatus).not.toHaveBeenCalled()
  })

  it('unticks the box when someone types another matricule, so their session keeps the idle end', async () => {
    keptBy(localStorage)
    const credentials = browserPasswords()
    const { onSignedIn } = renderScreen()
    await waitFor(() => expect(rememberBox().checked).toBe(true))

    type(labels('fr').matricule, '2026999999')
    type(labels('fr').password, PASSWORD)
    expect(rememberBox().checked).toBe(false)
    submit()

    await waitFor(() => expect(onSignedIn).toHaveBeenCalled())
    expect(localStorage.getItem(LAST_ACTIVITY_KEY)).not.toBe('stay')
    expect(localStorage.getItem(REMEMBERED_MATRICULE_KEY)).toBeNull()
    expect(localStorage.getItem(STAY_SIGNED_IN_KEY)).toBeNull()
    expect(credentials.store).not.toHaveBeenCalled()
  })

  it('withdraws Stay signed in when MESRS refuses the saved password, so it is not sent again', async () => {
    keptBy(localStorage)
    const credentials = browserPasswords({ id: MATRICULE, password: PASSWORD })
    const client = fakeClient({
      login: vi.fn(async () => {
        throw new InvalidCredentialsError()
      }),
    })
    renderScreen({ client })

    await waitFor(() => expect(state()).toBe('invalid-credentials'))
    expect(localStorage.getItem(STAY_SIGNED_IN_KEY)).toBeNull()
    expect(localStorage.getItem(REMEMBERED_MATRICULE_KEY)).toBe(MATRICULE)
    expect(credentials.preventSilentAccess).toHaveBeenCalled()
    expect(rememberBox().checked).toBe(false)
    expect((screen.getByLabelText(labels('fr').password) as HTMLInputElement).value).toBe('')
  })

  it('ends the session it opened when a sign-out elsewhere withdrew Stay signed in meanwhile', async () => {
    keptBy(localStorage)
    browserPasswords({ id: MATRICULE, password: PASSWORD })
    const login = deferred<typeof identity>()
    const endSession = vi.fn(async () => undefined)
    const client = fakeClient({ login: vi.fn(() => login.promise), endSession })
    const { onSignedIn } = renderScreen({ client })

    await waitFor(() => expect(client.login).toHaveBeenCalled())
    localStorage.removeItem(REMEMBERED_MATRICULE_KEY)
    localStorage.removeItem(STAY_SIGNED_IN_KEY)
    login.resolve(identity)

    await waitFor(() => expect(endSession).toHaveBeenCalled())
    expect(onSignedIn).not.toHaveBeenCalled()
    expect(localStorage.getItem(LAST_ACTIVITY_KEY)).not.toBe('stay')
  })

  it('ignores a saved login for another matricule', async () => {
    keptBy(localStorage)
    const credentials = browserPasswords({ id: '2026999999', password: PASSWORD })
    const client = fakeClient()
    renderScreen({ client })

    await waitFor(() => expect(credentials.get).toHaveBeenCalled())
    await Promise.resolve()
    expect(client.getMfaStatus).not.toHaveBeenCalled()
    expect(state()).toBe('idle')
  })

  it('tries at most once in a few minutes, so a session that ends at once cannot loop', async () => {
    keptBy(localStorage)
    browserPasswords({ id: MATRICULE, password: PASSWORD })
    const first = fakeClient()
    const { onSignedIn } = renderScreen({ client: first })
    await waitFor(() => expect(onSignedIn).toHaveBeenCalled())
    cleanup()

    const second = fakeClient()
    renderScreen({ client: second })
    await Promise.resolve()
    await Promise.resolve()
    expect(second.getMfaStatus).not.toHaveBeenCalled()
  })

  it('does nothing without a remembered matricule', async () => {
    const credentials = browserPasswords({ id: MATRICULE, password: PASSWORD })
    const client = fakeClient()
    renderScreen({ client })
    await Promise.resolve()
    expect(credentials.get).not.toHaveBeenCalled()
    expect(client.getMfaStatus).not.toHaveBeenCalled()
  })
})
