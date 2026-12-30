/** @vitest-environment happy-dom */
import { InvalidCredentialsError, asStudentUuid } from '@progres/client'
import { LOCALES, messages } from '@progres/i18n'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEMO_LATEST_PERIOD } from '../demo/demoFacts'
import { SignIn, type SignInProps } from './SignIn'

const identity = {
  uuid: asStudentUuid('3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a'),
  individualId: 1,
  establishmentId: 2,
  userId: 3,
  userName: 'Student',
  expiresAt: null,
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

const renderScreen = (props: Partial<SignInProps> = {}) =>
  render(
    <SignIn
      locale="fr"
      next="/fr/"
      client={{ getMfaStatus: vi.fn(async () => false), login: vi.fn(async () => identity) }}
      isOnline={() => true}
      onSignedIn={vi.fn()}
      {...props}
    />,
  )

const labels = messages.fr.signIn
const state = () => screen.getByRole('main').getAttribute('data-state')
const type = (label: string, value: string) => {
  fireEvent.input(screen.getByLabelText(label), { target: { value } })
}
const submit = () => {
  fireEvent.submit(screen.getByRole('main').querySelector('form')!)
}
const fill = () => {
  type(labels.matricule, '2026123456')
  type(labels.password, 'correct horse battery staple')
  const consent = screen.getByLabelText(labels.consent) as HTMLInputElement
  if (!consent.checked) fireEvent.click(consent)
}

/** The running indicator: three bars, hidden from assistive tech, inside the status. */
const expectRunning = (text: string) => {
  const status = screen.getByRole('status')
  expect(status.classList.contains('running-label')).toBe(true)
  expect(status.textContent).toBe(text)
  const activity = status.querySelector('.activity')
  expect(activity?.getAttribute('aria-hidden')).toBe('true')
  expect(activity?.querySelectorAll('i')).toHaveLength(3)
  expect(screen.queryByRole('button', { name: labels.submit })).toBeNull()
}

afterEach(cleanup)

describe('the sign-in screen in the Guide Map world', () => {
  it('opens with the masthead, then the task as display type on the field and the account line', () => {
    const { container } = renderScreen()
    const masthead = container.querySelector('header.masthead')
    expect(masthead).toBeTruthy()
    const product = masthead?.querySelector('.product')
    expect(product?.textContent).toBe(messages.fr.appName)
    expect(product?.getAttribute('lang')).toBe('fr')
    expect(product?.getAttribute('dir')).toBe('ltr')
    // The site is independent of the ministry, so its masthead names the product alone.
    expect(masthead?.querySelector('.ministry')).toBeNull()
    expect(masthead?.querySelector('img')?.getAttribute('alt')).toBe('')

    // The task is the screen's display type, as the class in progress is on Accueil; the masthead
    // alone names the product.
    const lead = container.querySelector('.signin-lead')
    const title = lead?.querySelector('h1.guide-display')
    expect(title?.textContent).toBe(labels.title)
    expect(screen.getByRole('region', { name: labels.title })).toBeTruthy()
    expect(container.querySelector('.signin-mark')).toBeNull()
    expect(container.querySelector('.partition')).toBeNull()

    const account = lead?.querySelector('p.account')?.textContent ?? ''
    expect(account).toBe((labels as unknown as Record<string, string>).account)
    expect(account.length).toBeGreaterThan(0)
  })

  it('offers the demo on its own ink block, with the average its made-up student will see', () => {
    renderScreen()
    const block = screen.getByRole('region', { name: labels.demoTitle })
    expect(block.classList.contains('signin-demo')).toBe(true)
    expect(block.textContent).toContain(labels.demoBody)
    // Her latest average, as Accueil will show it once the demo opens: figure, verdict, period.
    expect(block.getAttribute('data-result')).toBe('pass')
    const figure = block.querySelector('.signin-demo-figure')
    expect(figure?.textContent).toContain('11,78')
    expect(figure?.textContent).toContain(messages.fr.grades.pass)
    expect(figure?.textContent).toContain(DEMO_LATEST_PERIOD.fr)
    // Outside the form: the other way in is never part of the sign-in submission.
    const demo = screen.getByRole('button', { name: labels.demo })
    expect(block.contains(demo)).toBe(true)
    expect(demo.closest('form')).toBeNull()
  })

  it('shows no running indicator while idle', () => {
    const { container } = renderScreen()
    expect(state()).toBe('idle')
    expect(container.querySelector('.activity')).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
    const button = screen.getByRole('button', { name: labels.submit })
    expect(button.classList.contains('primary')).toBe(true)
    // The arrow is a picture: the button's name stays the label alone.
    expect(button.textContent).toBe(labels.submit)
    expect(button.querySelector('svg.direction-arrow')?.getAttribute('aria-hidden')).toBe('true')
  })

  it('swaps the button for the call-in-flight status through checking and submitting', async () => {
    const status = deferred<boolean>()
    const pending = deferred<typeof identity>()
    renderScreen({
      client: { getMfaStatus: vi.fn(() => status.promise), login: vi.fn(() => pending.promise) },
    })
    fill()
    submit()

    expect(state()).toBe('checking')
    expectRunning(labels.checking)

    status.resolve(false)
    await waitFor(() => expect(state()).toBe('submitting'))
    expectRunning(labels.submitting)
  })

  it('removes the indicator when the call ends in an error, with a silent icon', async () => {
    const { container } = renderScreen({
      client: {
        getMfaStatus: vi.fn(async () => false),
        login: vi.fn(async () => {
          throw new InvalidCredentialsError()
        }),
      },
    })
    fill()
    submit()
    await waitFor(() => expect(state()).toBe('invalid-credentials'))

    expect(container.querySelector('.activity')).toBeNull()
    const alert = screen.getByRole('alert')
    expect(alert.classList.contains('error-message')).toBe(true)
    expect(alert.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
    expect(alert.textContent).toBe(labels.invalidCredentials)
  })

  it('styles the second factor: a tabular code input and a quiet way back', async () => {
    renderScreen({
      client: { getMfaStatus: vi.fn(async () => true), login: vi.fn(async () => identity) },
    })
    fill()
    submit()
    await waitFor(() => expect(state()).toBe('second-factor'))

    expect(screen.getByLabelText(labels.code).classList.contains('code-input')).toBe(true)
    expect(screen.getByRole('button', { name: labels.back }).classList.contains('back-link')).toBe(
      true,
    )
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('writes the account line and the ministry in every language', () => {
    for (const locale of LOCALES) {
      const catalog = messages[locale] as unknown as Record<string, unknown>
      expect(typeof catalog.ministry, locale).toBe('string')
      expect(typeof (catalog.signIn as Record<string, unknown>).account, locale).toBe('string')
    }
  })
})
