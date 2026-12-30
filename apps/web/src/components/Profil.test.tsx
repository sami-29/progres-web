/** @vitest-environment happy-dom */
import {
  SESSION_STORAGE_KEY,
  UpstreamError,
  asEnrollmentId,
  asStudentUuid,
  browserSessionStore,
  type Enrollment,
  type SessionIdentity,
  type Student,
} from '@progres/client'
import { messages, type Locale } from '@progres/i18n'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LAST_ACTIVITY_KEY } from '../session/idle'
import { LOGOUT_PATH } from '../session/webSession'
import { LOCALE_STORAGE_KEY, PROFIL_STATES, Profil, type ProfilClient, type ProfilProps } from './Profil'

const UUID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
/** Noon local time, so the banner's date is the same in every timezone. */
const NOW = new Date(2026, 9, 27, 12, 0, 0).getTime()
const TODAY = '27/10/2026'
const PHOTO = 'data:image/png;base64,aGVsbG8='

const identity: SessionIdentity = {
  uuid: asStudentUuid(UUID),
  individualId: 7,
  establishmentId: 3,
  userId: 42,
  userName: 'Amina',
  expiresAt: null,
}

const student: Student = {
  id: 7,
  uuid: asStudentUuid(UUID),
  name: { fr: 'BENTALEB', ar: 'بنت طالب' },
  firstName: { fr: 'Amina', ar: 'أمينة' },
  birth: { date: null, place: { fr: null, ar: null } },
  nationalId: null,
  termsAccepted: true,
}

const enrollment = (yearCode: string, fr: string, ar: string | null = null): Enrollment => ({
  id: asEnrollmentId(1),
  uuid: null,
  yearCode,
  level: { fr: 'Master 2', ar: 'ماستر 2' },
  offer: { id: null, levelId: null },
  program: {
    domain: { fr: null, ar: null },
    field: { fr: 'Informatique', ar: null },
    speciality: null,
  },
  institution: { fr, ar },
})

const fakeClient = (overrides: Partial<ProfilClient> = {}): ProfilClient => ({
  restore: vi.fn(async () => identity),
  getStudent: vi.fn(async () => student),
  getStudentPhoto: vi.fn(async () => PHOTO),
  getEnrollments: vi.fn(async () => [enrollment('2026-2027', 'USTHB')]),
  endSession: vi.fn(async () => undefined),
  onSessionEnded: vi.fn(() => () => undefined),
  ...overrides,
})

const labels = (locale: Locale = 'fr') => messages[locale].profil
const common = (locale: Locale = 'fr') => messages[locale].state

const renderProfil = (props: Partial<ProfilProps> = {}) => {
  const onLeave = vi.fn()
  const result = render(
    <Profil
      locale="fr"
      signIn="/fr/connexion"
      twoFactor="/fr/deux-facteurs"
      client={fakeClient()}
      isOnline={() => true}
      now={() => NOW}
      onLeave={onLeave}
      {...props}
    />,
  )
  return { ...result, onLeave }
}

const state = () => screen.getByRole('main').getAttribute('data-state')
const reached = (kind: string) => waitFor(() => expect(state()).toBe(kind))

const deferred = <T,>(): { readonly promise: Promise<T>; resolve(value: T): void } => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

const openSignOut = () => {
  fireEvent.click(screen.getByRole('button', { name: labels().signOut }))
  return screen.getByRole('alertdialog')
}

// Changing the language writes `lang`, `dir` and the title onto the document, which outlives the
// rendered screen. Every test starts from, and leaves, the untouched page.
const resetDocument = () => {
  document.documentElement.removeAttribute('lang')
  document.documentElement.removeAttribute('dir')
  document.title = ''
}

beforeEach(resetDocument)

afterEach(() => {
  cleanup()
  localStorage.clear()
  resetDocument()
  vi.unstubAllGlobals()
})

describe('Profil while the identity is read', () => {
  it('shows Loading and declares the whole state set of the contract', async () => {
    const pending = deferred<Student>()
    const client = fakeClient({ getStudent: vi.fn(() => pending.promise) })
    renderProfil({ client })

    expect(state()).toBe('loading')
    expect(screen.getByRole('status').textContent).toBe(common().loading)
    expect(screen.getByRole('main').getAttribute('aria-busy')).toBe('true')
    expect(screen.getByRole('main').getAttribute('data-states')).toBe(PROFIL_STATES.join(' '))
    // Saved copy is the mobile-only sixth state; the web screen does not declare it.
    expect(PROFIL_STATES).toEqual(['loading', 'empty', 'error', 'cached', 'ready'])

    pending.resolve(student)
    await reached('ready')
  })

  it('sends a student with no session to sign in', async () => {
    const client = fakeClient({ restore: vi.fn(async () => null) })
    const { onLeave } = renderProfil({ client })

    await waitFor(() => expect(onLeave).toHaveBeenCalledWith('/fr/connexion'))
    expect(client.getStudent).not.toHaveBeenCalled()
  })
})

describe('Profil with the identity in hand', () => {
  it('shows the name, the photo, the establishment and the language', async () => {
    renderProfil()
    await reached('ready')

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(labels().title)
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('BENTALEB Amina')
    expect(screen.getByRole('img', { name: 'BENTALEB Amina' }).getAttribute('src')).toBe(PHOTO)
    expect(screen.getByText('USTHB')).toBeTruthy()
    const language = screen.getByLabelText(labels().language) as HTMLSelectElement
    expect(language.value).toBe('fr')
    expect([...language.options].map((option) => option.value)).toEqual(['ar', 'fr', 'en'])
  })

  it('shows the establishment of the newest enrollment', async () => {
    const getEnrollments = vi.fn(async () => [
      enrollment('2024-2025', 'Ancienne école'),
      enrollment('2026-2027', 'USTHB'),
    ])
    renderProfil({ client: fakeClient({ getEnrollments }) })
    await reached('ready')

    expect(screen.getByText('USTHB')).toBeTruthy()
    expect(screen.queryByText('Ancienne école')).toBeNull()
  })

  it('shows the name and the establishment in the language of the screen', async () => {
    const getEnrollments = vi.fn(async () => [
      enrollment('2026-2027', 'USTHB', 'جامعة هواري بومدين'),
    ])
    renderProfil({ locale: 'ar', client: fakeClient({ getEnrollments }) })
    await reached('ready')

    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('بنت طالب أمينة')
    expect(screen.getByText('جامعة هواري بومدين')).toBeTruthy()
  })

  it('says the establishment is not on file, without offering a retry', async () => {
    renderProfil({ client: fakeClient({ getEnrollments: vi.fn(async () => []) }) })
    await reached('ready')

    expect(screen.getByText(labels().noEstablishment)).toBeTruthy()
    expect(screen.queryByRole('button', { name: common().retry })).toBeNull()
  })

  it('holds the entry point to two-factor authentication', async () => {
    renderProfil()
    await reached('ready')

    const entry = screen.getByRole('link', { name: labels().twoFactor })
    expect(entry.getAttribute('href')).toBe('/fr/deux-facteurs')
  })

  it.each([
    [true, 'on', 'twoFactorOn'],
    [false, 'off', 'twoFactorOff'],
  ] as const)('says two-factor is %s beside its link', async (enabled, flag, key) => {
    const getMfaStatus = vi.fn(async () => enabled)
    renderProfil({ client: fakeClient({ getMfaStatus }) })
    await reached('ready')

    const status = screen.getByRole('main').querySelector('[data-two-factor]')
    expect(status?.getAttribute('data-two-factor')).toBe(flag)
    expect(status?.textContent).toBe(labels()[key])
    expect(getMfaStatus).toHaveBeenCalledWith('Amina')
  })

  it('shows no status, and keeps the screen, when the status cannot be read', async () => {
    renderProfil({
      client: fakeClient({ getMfaStatus: vi.fn(async () => Promise.reject(new Error('429'))) }),
    })
    await reached('ready')

    expect(screen.getByRole('main').querySelector('[data-two-factor]')).toBeNull()
    expect(screen.getByRole('link', { name: labels().twoFactor })).toBeTruthy()
  })
})

describe('Profil in the Guide Map', () => {
  const main = () => screen.getByRole('main')

  it('sets the name on the field in display type, inside the same identity region', async () => {
    renderProfil()
    await reached('ready')

    const region = screen.getByRole('region', { name: 'BENTALEB Amina' })
    const who = region.querySelector('.profil-who.guide-field-content')
    expect(who?.querySelector('h2.guide-display')?.textContent).toBe('BENTALEB Amina')
    expect(who?.querySelector('img')?.getAttribute('src')).toBe(PHOTO)
  })

  it('lays the details and the settings on sheets as ruled rows', async () => {
    renderProfil()
    await reached('ready')

    const details = main().querySelector('dl.guide-sheet')
    expect(details?.querySelectorAll(':scope > div > dt')).toHaveLength(1)
    const rows = main().querySelectorAll('.profil-settings.guide-sheet.guide-ruled > p')
    expect(rows).toHaveLength(2)
    expect(rows[0]?.querySelector('a')?.getAttribute('href')).toBe('/fr/deux-facteurs')
    expect(rows[1]?.querySelector('select')?.getAttribute('id')).toBe('profil-language')
  })

  it('reserves the field and both sheets while it loads', async () => {
    const pending = deferred<Student>()
    renderProfil({ client: fakeClient({ getStudent: vi.fn(() => pending.promise) }) })
    await waitFor(() => expect(main().querySelector('.guide-skeleton-field')).not.toBeNull())

    const sheets = main().querySelectorAll('.screen-loading-rows')
    expect([...sheets].map((sheet) => sheet.children.length)).toEqual([1, 2])
    expect(screen.getAllByRole('status')).toHaveLength(1)
  })

  it('shows Error and Cached through the shared Guide Map views', async () => {
    const failing = renderProfil({
      client: fakeClient({
        getStudent: vi.fn(async () => Promise.reject(new UpstreamError(500))),
      }),
    })
    await reached('error')
    expect(screen.getByRole('alert').closest('.state-view')).not.toBeNull()
    failing.unmount()

    renderProfil()
    await reached('ready')
    fireEvent(window, new Event('offline'))
    await reached('cached')
    expect(screen.getByRole('status').classList.contains('guide-cached')).toBe(true)
  })

  it('asks to sign out on a sheet', async () => {
    renderProfil()
    await reached('ready')

    expect(openSignOut().classList.contains('guide-sheet')).toBe(true)
  })
})

describe('Profil without a photo', () => {
  it('shows the initials in its place and names the missing photo', async () => {
    renderProfil({ client: fakeClient({ getStudentPhoto: vi.fn(async () => null) }) })
    await reached('empty')

    expect(screen.getByText('BA')).toBeTruthy()
    // The monogram stands in for the photo: no image element at all.
    expect(document.querySelector('img')).toBeNull()
    expect(screen.getByRole('img', { name: 'BENTALEB Amina' }).textContent).toBe('BA')
    expect(screen.getByText(labels().noPhoto)).toBeTruthy()
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('BENTALEB Amina')
    expect(screen.queryByRole('button', { name: common().retry })).toBeNull()
  })

  it('draws the initials whenever the photo could not be read either', async () => {
    const getStudentPhoto = vi.fn(async () => {
      throw new UpstreamError(500)
    })
    renderProfil({ client: fakeClient({ getStudentPhoto }) })
    await reached('empty')

    expect(screen.getByText('BA')).toBeTruthy()
  })
})

describe('Profil name parts', () => {
  const withNames = (name: Student['name'], firstName: Student['firstName']) =>
    fakeClient({ getStudent: vi.fn(async () => ({ ...student, name, firstName })) })

  it('shows the family name then the first name in the heading, the photo alt and the initials', async () => {
    renderProfil({ client: fakeClient({ getStudentPhoto: vi.fn(async () => null) }) })
    await reached('empty')

    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('BENTALEB Amina')
    expect(screen.getByRole('img', { name: 'BENTALEB Amina' }).textContent).toBe('BA')
  })

  it('keeps the card order in Arabic', async () => {
    renderProfil({ locale: 'ar' })
    await reached('ready')

    expect(screen.getByRole('img', { name: 'بنت طالب أمينة' }).getAttribute('src')).toBe(PHOTO)
  })

  it('shows the family name alone when no first name is known', async () => {
    renderProfil({ client: withNames({ fr: 'BENTALEB', ar: null }, { fr: null, ar: null }) })
    await reached('ready')

    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('BENTALEB')
  })

  it('shows the first name alone when no family name is known', async () => {
    renderProfil({ client: withNames({ fr: null, ar: null }, { fr: 'Amina', ar: null }) })
    await reached('ready')

    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Amina')
  })

  it('shows the no-name copy when neither part is known', async () => {
    renderProfil({ client: withNames({ fr: null, ar: null }, { fr: null, ar: null }) })
    await reached('empty')

    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(labels().noName)
  })
})

describe('Profil when the read fails', () => {
  it('names a plain cause and offers Réessayer', async () => {
    const getStudent = vi.fn<ProfilClient['getStudent']>(async () => {
      throw new UpstreamError(500)
    })
    renderProfil({ client: fakeClient({ getStudent }) })
    await reached('error')

    expect(screen.getByRole('alert').textContent).toBe(labels().errorDetail)
    getStudent.mockImplementation(async () => student)

    fireEvent.click(screen.getByRole('button', { name: common().retry }))

    await reached('ready')
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('BENTALEB Amina')
  })

  it('says the student is offline when the request never left the page', async () => {
    const getStudent = vi.fn<ProfilClient['getStudent']>(async () => {
      throw new UpstreamError(null)
    })
    renderProfil({ client: fakeClient({ getStudent }), isOnline: () => false })
    await reached('error')

    expect(screen.getByRole('alert').textContent).toBe(labels().offlineDetail)
  })

  it('keeps the identity and never renders Error when a refetch fails', async () => {
    const getStudent = vi.fn<ProfilClient['getStudent']>(async () => student)
    renderProfil({ client: fakeClient({ getStudent }) })
    await reached('ready')

    getStudent.mockImplementation(async () => {
      throw new UpstreamError(500)
    })
    fireEvent(window, new Event('focus'))

    await reached('cached')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByText(`Données du ${TODAY}`)).toBeTruthy()
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('BENTALEB Amina')
  })

  it('keeps the identity under the offline banner when the connection drops', async () => {
    renderProfil()
    await reached('ready')

    fireEvent(window, new Event('offline'))

    await reached('cached')
    expect(screen.getByText(`Hors ligne — données du ${TODAY}`)).toBeTruthy()
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('BENTALEB Amina')
  })
})

describe('the language of the screen', () => {
  it('applies at once, flips the document direction and is remembered', async () => {
    const { onLeave } = renderProfil()
    await reached('ready')
    expect(document.documentElement.getAttribute('dir')).not.toBe('rtl')

    fireEvent.change(screen.getByLabelText(labels().language), { target: { value: 'ar' } })

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(messages.ar.profil.title)
    expect(screen.getByLabelText(messages.ar.profil.language)).toBeTruthy()
    expect(document.documentElement.getAttribute('lang')).toBe('ar')
    expect(document.documentElement.getAttribute('dir')).toBe('rtl')
    expect(document.title).toBe(`${messages.ar.profil.title} — ${messages.ar.appName}`)
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('ar')
    expect(onLeave).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText(messages.ar.profil.language), { target: { value: 'en' } })

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(messages.en.profil.title)
    expect(document.documentElement.getAttribute('dir')).toBe('ltr')
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en')
  })

  it('keeps the language selectable while the identity failed to load', async () => {
    const getStudent = vi.fn<ProfilClient['getStudent']>(async () => {
      throw new UpstreamError(500)
    })
    renderProfil({ client: fakeClient({ getStudent }) })
    await reached('error')

    fireEvent.change(screen.getByLabelText(labels().language), { target: { value: 'ar' } })

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(messages.ar.profil.title)
  })
})

describe('signing out', () => {
  it('asks before signing out and clears nothing until the student confirms', async () => {
    const signOut = vi.fn(async () => undefined)
    renderProfil({ signOut })
    await reached('ready')

    const dialog = openSignOut()
    expect(within(dialog).getByText(labels().signOutQuestion)).toBeTruthy()
    expect(within(dialog).getByText(labels().signOutDetail)).toBeTruthy()
    expect(signOut).not.toHaveBeenCalled()

    fireEvent.click(within(dialog).getByRole('button', { name: labels().cancel }))

    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(signOut).not.toHaveBeenCalled()
    expect(state()).toBe('ready')
  })

  it('signs out once when the student confirms', async () => {
    let finish = (): void => undefined
    const signOut = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
    renderProfil({ signOut })
    await reached('ready')

    const dialog = openSignOut()
    const confirm = within(dialog).getByRole('button', { name: labels().signOut })
    fireEvent.click(confirm)

    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1))
    expect(within(dialog).getByRole('status').textContent).toBe(labels().signingOut)
    expect(confirm.hasAttribute('disabled')).toBe(true)

    fireEvent.click(confirm)
    finish()
    await waitFor(() => expect(confirm.hasAttribute('disabled')).toBe(true))
    expect(signOut).toHaveBeenCalledTimes(1)
  })

  it('goes through the web session path when the page does not inject one', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetch)
    const client = fakeClient()
    await browserSessionStore().save(identity)
    localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()))
    const { onLeave } = renderProfil({ client })
    await reached('ready')

    const dialog = openSignOut()
    fireEvent.click(within(dialog).getByRole('button', { name: labels().signOut }))

    await waitFor(() => expect(client.endSession).toHaveBeenCalledTimes(1))
    // The wipe loads the query-cache module before the logout is posted, so wait for the post.
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(LOGOUT_PATH, {
        method: 'POST',
        credentials: 'same-origin',
      }),
    )
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull()
    await waitFor(() => expect(onLeave).toHaveBeenCalledWith('/fr/connexion'))
  })
})
