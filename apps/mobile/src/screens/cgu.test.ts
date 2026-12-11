import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { RequestTimeoutError, UpstreamError, type Student } from '@progres/client'
import { LOCALES, messages } from '@progres/i18n'
import { describe, expect, it, vi } from 'vitest'
import { identity, student, UUID } from '../test/fixtures'
import {
  createCguController,
  destinationGate,
  type CguClient,
  type CguStage,
} from './cgu'

const unaccepted: Student = { ...student, termsAccepted: false }

const gateClient = (overrides: Partial<CguClient> = {}): CguClient => ({
  restore: vi.fn(async () => identity()),
  getStudent: vi.fn(async () => unaccepted),
  acceptTerms: vi.fn(async () => undefined),
  ...overrides,
})

const controllerFor = (options: {
  client?: CguClient
  online?: () => boolean
  onAccepted?: () => void
} = {}) =>
  createCguController({
    client: options.client ?? gateClient(),
    locale: 'fr',
    online: options.online ?? (() => true),
    ...(options.onAccepted === undefined ? {} : { onAccepted: options.onAccepted }),
  })

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const stage = (controller: ReturnType<typeof controllerFor>): CguStage =>
  controller.model().stage

describe('the mobile CGU gate', () => {
  it('starts Loading, then blocks an unaccepted account with the terms and one action', async () => {
    const controller = controllerFor()
    expect(stage(controller)).toBe('loading')

    await controller.load()

    const model = controller.model()
    expect(model.stage).toBe('idle')
    expect(model.title).toBe(messages.fr.cgu.title)
    expect(model.intro).toBe(messages.fr.cgu.intro)
    expect(model.accept).toBe(messages.fr.cgu.accept)
    expect(model.canAccept).toBe(true)
    expect(model.busy).toBe(false)
  })

  it('releases an account that has already accepted, without writing again', async () => {
    const client = gateClient({ getStudent: vi.fn(async () => student) })
    const onAccepted = vi.fn()
    const controller = controllerFor({ client, onAccepted })

    await controller.load()

    expect(stage(controller)).toBe('accepted')
    expect(onAccepted).toHaveBeenCalledTimes(1)
    expect(client.acceptTerms).not.toHaveBeenCalled()
  })

  it('accepts once, then releases the destinations in place', async () => {
    const client = gateClient()
    const onAccepted = vi.fn()
    const controller = controllerFor({ client, onAccepted })
    await controller.load()

    await controller.accept()

    expect(stage(controller)).toBe('accepted')
    expect(client.acceptTerms).toHaveBeenCalledTimes(1)
    expect(client.acceptTerms).toHaveBeenCalledWith(UUID)
    expect(onAccepted).toHaveBeenCalledTimes(1)
  })

  it('refuses a duplicate tap while the write is in flight', async () => {
    const pending = deferred<void>()
    const client = gateClient({ acceptTerms: vi.fn(() => pending.promise) })
    const controller = controllerFor({ client })
    await controller.load()

    void controller.accept()
    void controller.accept()

    expect(stage(controller)).toBe('submitting')
    expect(controller.model().busy).toBe(true)
    expect(client.acceptTerms).toHaveBeenCalledTimes(1)

    pending.resolve()
    await pending.promise
  })

  it('is blocked offline and sends nothing', async () => {
    const client = gateClient()
    const controller = controllerFor({ client, online: () => false })

    await controller.load()

    expect(stage(controller)).toBe('offline')
    expect(client.getStudent).not.toHaveBeenCalled()
    expect(client.acceptTerms).not.toHaveBeenCalled()
  })

  it('does not send the acceptance while offline', async () => {
    let online = true
    const client = gateClient()
    const controller = controllerFor({ client, online: () => online })
    await controller.load()

    online = false
    await controller.accept()

    expect(stage(controller)).toBe('offline')
    expect(client.acceptTerms).not.toHaveBeenCalled()
  })

  it('reads the decision again after a plain failure, never the write', async () => {
    const getStudent = vi
      .fn<CguClient['getStudent']>()
      .mockRejectedValueOnce(new UpstreamError(503))
      .mockResolvedValueOnce(unaccepted)
    const client = gateClient({ getStudent })
    const controller = controllerFor({ client })

    await controller.load()
    expect(stage(controller)).toBe('error')
    expect(controller.model().upstreamError).toBe(messages.fr.cgu.upstreamError)

    await controller.load()
    expect(stage(controller)).toBe('idle')
    expect(getStudent).toHaveBeenCalledTimes(2)
    expect(client.acceptTerms).not.toHaveBeenCalled()
  })

  it('treats a hung read as an error and a request that never left as offline', async () => {
    const timedOut = controllerFor({
      client: gateClient({
        getStudent: vi.fn(async () => {
          throw new RequestTimeoutError()
        }),
      }),
    })
    await timedOut.load()
    expect(stage(timedOut)).toBe('error')

    const unreachable = controllerFor({
      client: gateClient({
        getStudent: vi.fn(async () => {
          throw new UpstreamError(null)
        }),
      }),
    })
    await unreachable.load()
    expect(stage(unreachable)).toBe('offline')
  })

  it('shows Unconfirmed for anything but a 2xx, with no retry of its own', async () => {
    const client = gateClient({
      acceptTerms: vi.fn(async () => {
        throw new UpstreamError(500)
      }),
    })
    const controller = controllerFor({ client })
    await controller.load()

    await controller.accept()

    expect(stage(controller)).toBe('unconfirmed')
    expect(controller.model().unconfirmed).toBe(messages.fr.cgu.unconfirmed)
    expect(client.acceptTerms).toHaveBeenCalledTimes(1)
  })

  it('words the gate in Arabic, French and English', () => {
    for (const locale of LOCALES) {
      const controller = createCguController({
        client: gateClient(),
        locale,
      })
      const model = controller.model()
      expect(model.title, locale).toBe(messages[locale].cgu.title)
      expect(model.intro, locale).toBe(messages[locale].cgu.intro)
      expect(model.accept, locale).toBe(messages[locale].cgu.accept)
    }
  })
})

describe('what the mobile shell may render', () => {
  it('keeps every destination behind the gate until the live session accepts', () => {
    expect(destinationGate('signedIn', false)).toBe('gate')
    expect(destinationGate('signedIn', true)).toBe('destinations')
    expect(destinationGate('saved', false)).toBe('destinations')
    expect(destinationGate('saved', true)).toBe('destinations')
    expect(destinationGate('signedOut', false)).toBe('sign-in')
    expect(destinationGate('restoring', false)).toBe('sign-in')
  })
})

describe('the app mounts the gate in front of the destinations', () => {
  const app = readFileSync(fileURLToPath(new URL('../App.tsx', import.meta.url)), 'utf8')

  it('renders the gate instead of the navigator while the terms are unaccepted', () => {
    expect(app).toContain('destinationGate(status, termsAccepted)')
    expect(app).toContain("gate === 'gate' ?")
    expect(app).toContain('<CguScreen')
    // The whole navigator — every tab and every pushed screen — is the gate's other branch.
    expect(app.indexOf('<CguScreen')).toBeLessThan(app.indexOf('<NavigationContainer>'))
  })

  it('asks again for each new live session', () => {
    expect(app).toMatch(/status !== 'signedIn'[^\n]*setTermsAccepted\(false\)/)
  })
})
