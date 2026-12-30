/** @vitest-environment happy-dom */
import {
  UpstreamError,
  asStudentUuid,
  type SessionIdentity,
  type Student,
} from '@progres/client'
import { LOCALES, messages } from '@progres/i18n'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CguGate, type CguClient, type CguGateProps } from './CguGate'
import { cguClasses } from './ScreenStates'
import { CguPage, type CguPageProps } from './CguPage'

const UUID = asStudentUuid('3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a')

const identity: SessionIdentity = {
  uuid: UUID,
  individualId: 1,
  establishmentId: 2,
  userId: 3,
  userName: 'Student',
  expiresAt: null,
}

const student = (termsAccepted: boolean): Student => ({
  id: 7,
  uuid: UUID,
  name: { fr: 'BENTALEB', ar: 'بن طالب' },
  firstName: { fr: 'SAMI', ar: 'سامي' },
  birth: { date: null, place: { fr: null, ar: null } },
  nationalId: null,
  termsAccepted,
})

const fakeClient = (overrides: Partial<CguClient> = {}): CguClient => ({
  restore: vi.fn(async () => identity),
  getStudent: vi.fn(async () => student(false)),
  acceptTerms: vi.fn(async () => undefined),
  ...overrides,
})

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const renderGate = (props: Partial<CguGateProps> = {}) => {
  const onAccepted = vi.fn()
  const client = (props.client ?? fakeClient()) as CguClient
  const result = render(
    <CguGate
      locale="fr"
      identity={identity}
      client={client}
      isOnline={() => true}
      onAccepted={onAccepted}
      {...props}
    />,
  )
  return { ...result, onAccepted, client }
}

/** The standalone page: the boot module restores the session, then the gate runs in its card. */
const renderPage = (props: Partial<CguPageProps> = {}) => {
  const onLeave = vi.fn()
  const client = props.client ?? fakeClient()
  const result = render(
    <CguPage
      locale="fr"
      next="/fr/"
      client={client}
      isOnline={() => true}
      onLeave={onLeave}
      channelFactory={null}
      storage={null}
      {...props}
    />,
  )
  return { ...result, onLeave, client }
}

const state = () => screen.getByRole('main').getAttribute('data-state')

const copy = (locale: (typeof LOCALES)[number]) => messages[locale].cgu

const acceptButton = () => screen.getByRole('button', { name: copy('fr').accept })

const submit = () => fireEvent.submit(screen.getByRole('main').querySelector('form')!)

afterEach(cleanup)

describe('CguGate', () => {
  it('sends an account that has accepted straight into the shell, never showing the gate', async () => {
    const client = fakeClient({ getStudent: vi.fn(async () => student(true)) })
    const { onLeave } = renderPage({ client })

    await waitFor(() => expect(onLeave).toHaveBeenCalledWith('/fr/'))
    expect(screen.queryByRole('button', { name: copy('fr').accept })).toBeNull()
    // The Loading frame keeps the real heading; the gate's form never appears.
    expect(state()).toBe('loading')
    expect(screen.getByRole('main').querySelector('form')).toBeNull()
    expect(client.acceptTerms).not.toHaveBeenCalled()
  })

  it('releases a guarded screen in place when the account has already accepted', async () => {
    const client = fakeClient({ getStudent: vi.fn(async () => student(true)) })
    const { onAccepted } = renderGate({ client })

    await waitFor(() => expect(onAccepted).toHaveBeenCalledTimes(1))
    expect(onAccepted).toHaveBeenCalledWith(student(true))
    expect(client.acceptTerms).not.toHaveBeenCalled()
  })

  it('releases a guarded screen after a 2xx, handing over the accepted profile', async () => {
    const { onAccepted } = renderGate()

    await waitFor(() => expect(state()).toBe('idle'))
    fireEvent.click(acceptButton())

    await waitFor(() => expect(onAccepted).toHaveBeenCalledTimes(1))
    expect(onAccepted).toHaveBeenCalledWith(student(true))
  })

  it('blocks an account that has not accepted, with the terms and one accept action', async () => {
    const { onAccepted } = renderGate()

    await waitFor(() => expect(state()).toBe('idle'))
    expect(screen.getByRole('heading', { name: copy('fr').title })).toBeTruthy()
    expect(screen.getByText(copy('fr').intro)).toBeTruthy()
    expect(acceptButton()).toBeTruthy()
    expect(onAccepted).not.toHaveBeenCalled()
  })

  it('offers no dismiss or skip control of any kind', async () => {
    const { container } = renderGate()
    await waitFor(() => expect(state()).toBe('idle'))

    expect(container.querySelector('a')).toBeNull()
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(1)
    expect(buttons[0]).toBe(acceptButton())
    expect(container.textContent).not.toMatch(/fermer|passer|ignorer|skip|dismiss|close|later/i)
  })

  it('carries the guarded screen class and skeleton instead of the CGU card while it checks', () => {
    const pending = deferred<Student>()
    const { container } = renderGate({
      client: fakeClient({ getStudent: vi.fn(() => pending.promise) }),
      frame: { className: 'notes', skeleton: 'list' },
    })

    const main = screen.getByRole('main')
    expect(main.getAttribute('class')).toBe('notes')
    expect(main.getAttribute('data-state')).toBe('loading')
    expect(main.getAttribute('aria-busy')).toBe('true')
    expect(screen.getByRole('status').textContent).toBe(messages.fr.state.loading)
    expect(container.querySelector(`.${cguClasses.card}`)).toBeNull()
    expect(container.querySelector('[data-skeleton="list"]')).toBeTruthy()
  })

  it('drops the busy flag and paints the gate card once the decision is in', async () => {
    const { container } = renderGate()

    await waitFor(() => expect(state()).toBe('idle'))
    expect(screen.getByRole('main').getAttribute('aria-busy')).toBe('false')
    expect(container.querySelector(`.${cguClasses.card}`)).toBeTruthy()
    expect(container.querySelector('[data-skeleton]')).toBeNull()
  })

  it('shows Loading while the gate decision is read', () => {
    const pending = deferred<Student>()
    renderGate({ client: fakeClient({ getStudent: vi.fn(() => pending.promise) }) })

    expect(state()).toBe('loading')
    expect(screen.getByRole('status').textContent).toBe(messages.fr.state.loading)
    expect(screen.queryByRole('button', { name: copy('fr').accept })).toBeNull()
  })

  it('names a plain cause and offers Réessayer when the record cannot be read', async () => {
    const getStudent = vi
      .fn<CguClient['getStudent']>()
      .mockRejectedValueOnce(new UpstreamError(503))
      .mockResolvedValueOnce(student(false))
    renderGate({ client: fakeClient({ getStudent }) })

    await waitFor(() => expect(state()).toBe('error'))
    expect(screen.getByRole('alert').textContent).toBe(copy('fr').upstreamError)
    expect(screen.queryByText(/503|MESRS/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: messages.fr.state.retry }))

    await waitFor(() => expect(state()).toBe('idle'))
    expect(getStudent).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('button', { name: copy('fr').accept })).toBeTruthy()
  })

  it('asks for a connection and stays blocked when the screen opens offline', async () => {
    const client = fakeClient()
    renderGate({ client, isOnline: () => false })

    await waitFor(() => expect(state()).toBe('offline'))
    expect(screen.getByRole('alert').textContent).toBe(copy('fr').offline)
    expect(screen.queryByRole('button', { name: copy('fr').accept })).toBeNull()
    expect(client.getStudent).not.toHaveBeenCalled()
    expect(client.acceptTerms).not.toHaveBeenCalled()
  })

  it('releases the screen offline when the saved copy shows the terms were accepted', async () => {
    const client = fakeClient()
    const saved = student(true)
    const cachedStudent = vi.fn(async () => saved)
    const { onAccepted } = renderGate({ client, isOnline: () => false, cachedStudent })

    await waitFor(() => expect(onAccepted).toHaveBeenCalledWith(saved))
    expect(cachedStudent).toHaveBeenCalledWith(UUID)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(client.getStudent).not.toHaveBeenCalled()
    expect(client.acceptTerms).not.toHaveBeenCalled()
  })

  it('stays blocked offline when the saved copy has no acceptance or cannot be read', async () => {
    for (const cachedStudent of [
      vi.fn(async () => null),
      vi.fn(async () => student(false)),
      vi.fn(async () => {
        throw new Error('store unreadable')
      }),
    ]) {
      const { onAccepted, unmount } = renderGate({ isOnline: () => false, cachedStudent })
      await waitFor(() => expect(state()).toBe('offline'))
      expect(screen.getByRole('alert').textContent).toBe(copy('fr').offline)
      expect(onAccepted).not.toHaveBeenCalled()
      unmount()
    }
  })

  it('releases the screen from the saved copy when the read fails for lack of a network', async () => {
    const client = fakeClient({
      getStudent: vi.fn(async () => {
        throw new UpstreamError(null)
      }),
    })
    const saved = student(true)
    const { onAccepted } = renderGate({ client, cachedStudent: async () => saved })

    await waitFor(() => expect(onAccepted).toHaveBeenCalledWith(saved))
  })

  it('does not send the acceptance while offline', async () => {
    let online = true
    const client = fakeClient()
    renderGate({ client, isOnline: () => online })

    await waitFor(() => expect(state()).toBe('idle'))
    online = false
    fireEvent.click(acceptButton())

    await waitFor(() => expect(state()).toBe('offline'))
    expect(screen.getByRole('alert').textContent).toBe(copy('fr').offline)
    expect(client.acceptTerms).not.toHaveBeenCalled()
  })

  it('retries the decision when the connection comes back, never the write', async () => {
    let online = false
    const client = fakeClient()
    renderGate({ client, isOnline: () => online })

    await waitFor(() => expect(state()).toBe('offline'))

    online = true
    fireEvent(window, new Event('online'))

    await waitFor(() => expect(state()).toBe('idle'))
    expect(client.getStudent).toHaveBeenCalledTimes(1)
    expect(client.acceptTerms).not.toHaveBeenCalled()
  })

  it('sends the acceptance once, however often the form is submitted', async () => {
    const pending = deferred<void>()
    const client = fakeClient({ acceptTerms: vi.fn(() => pending.promise) })
    renderGate({ client })

    await waitFor(() => expect(state()).toBe('idle'))
    submit()
    submit()

    expect(state()).toBe('submitting')
    expect(screen.getByRole('status').textContent).toBe(copy('fr').submitting)
    expect(client.acceptTerms).toHaveBeenCalledTimes(1)
    expect(client.acceptTerms).toHaveBeenCalledWith(UUID)
    expect(acceptButton().hasAttribute('disabled')).toBe(true)

    pending.resolve()
    await waitFor(() => expect(state()).toBe('sent'))
  })

  it('enters the shell after a 2xx', async () => {
    const { onLeave } = renderPage({ client: fakeClient() })

    await waitFor(() => expect(state()).toBe('idle'))
    fireEvent.click(acceptButton())

    await waitFor(() => expect(onLeave).toHaveBeenCalledWith('/fr/'))
  })

  it('shows Unconfirmed for anything but a 2xx, with no retry of its own', async () => {
    const client = fakeClient({
      acceptTerms: vi.fn(async () => {
        throw new UpstreamError(500)
      }),
    })
    renderGate({ client })

    await waitFor(() => expect(state()).toBe('idle'))
    fireEvent.click(acceptButton())

    await waitFor(() => expect(state()).toBe('unconfirmed'))
    expect(screen.getByRole('alert').textContent).toBe(copy('fr').unconfirmed)
    expect(screen.queryByRole('button')).toBeNull()
    expect(client.acceptTerms).toHaveBeenCalledTimes(1)
  })

  it('treats a write that never reached MESRS as unconfirmed when the browser claims a connection', async () => {
    const client = fakeClient({
      acceptTerms: vi.fn(async () => {
        throw new UpstreamError(null)
      }),
    })
    renderGate({ client })

    await waitFor(() => expect(state()).toBe('idle'))
    fireEvent.click(acceptButton())

    await waitFor(() => expect(state()).toBe('unconfirmed'))
    expect(screen.getByRole('alert').textContent).toBe(copy('fr').unconfirmed)
  })

  it('sends a student without a session to sign in instead of showing the gate', async () => {
    const { onLeave } = renderPage({ client: fakeClient({ restore: vi.fn(async () => null) }) })

    await waitFor(() => expect(onLeave).toHaveBeenCalledWith('/fr/connexion'))
    expect(screen.queryByRole('button', { name: copy('fr').accept })).toBeNull()
    expect(state()).toBe('loading')
    expect(screen.getByRole('main').querySelector('form')).toBeNull()
  })

  it('renders its wording in Arabic, French and English', async () => {
    for (const locale of LOCALES) {
      renderGate({ locale })
      await waitFor(() => expect(screen.getByRole('main').getAttribute('data-state')).toBe('idle'))
      expect(screen.getByRole('heading', { name: copy(locale).title })).toBeTruthy()
      expect(screen.getByRole('button', { name: copy(locale).accept })).toBeTruthy()
      expect(screen.getByText(copy(locale).intro)).toBeTruthy()
      cleanup()
    }
  })
})
