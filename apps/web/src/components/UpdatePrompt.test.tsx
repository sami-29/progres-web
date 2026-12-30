/** @vitest-environment happy-dom */
import { LOCALES, messages } from '@progres/i18n'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  UpdatePrompt,
  type UpdatePromptContainer,
  type UpdatePromptRegistration,
  type UpdatePromptWorker,
  UPDATE_ACTION,
} from './UpdatePrompt'

type WorkerListener = () => void

class FakeWorker implements UpdatePromptWorker {
  state = 'installing'
  readonly posted: unknown[] = []
  private readonly listeners = new Set<WorkerListener>()

  addEventListener(type: 'statechange', listener: WorkerListener) {
    if (type === 'statechange') this.listeners.add(listener)
  }

  removeEventListener(type: 'statechange', listener: WorkerListener) {
    if (type === 'statechange') this.listeners.delete(listener)
  }

  postMessage(message: unknown) {
    this.posted.push(message)
  }

  setState(state: string) {
    this.state = state
    for (const listener of this.listeners) listener()
  }
}

class FakeRegistration implements UpdatePromptRegistration {
  installing: FakeWorker | null = null
  waiting: FakeWorker | null = null
  private readonly listeners = new Set<WorkerListener>()

  addEventListener(type: 'updatefound', listener: WorkerListener) {
    if (type === 'updatefound') this.listeners.add(listener)
  }

  removeEventListener(type: 'updatefound', listener: WorkerListener) {
    if (type === 'updatefound') this.listeners.delete(listener)
  }

  /** The browser found a new worker and started installing it. */
  found(worker: FakeWorker) {
    this.installing = worker
    for (const listener of this.listeners) listener()
  }
}

class FakeContainer implements UpdatePromptContainer {
  controller: unknown = { active: true }
  readonly registration = new FakeRegistration()
  readonly register = vi.fn(async () => this.registration)
  private readonly listeners = new Set<WorkerListener>()

  addEventListener(type: 'controllerchange', listener: WorkerListener) {
    if (type === 'controllerchange') this.listeners.add(listener)
  }

  removeEventListener(type: 'controllerchange', listener: WorkerListener) {
    if (type === 'controllerchange') this.listeners.delete(listener)
  }

  /** A new worker took over the page. */
  controlled() {
    for (const listener of this.listeners) listener()
  }
}

const renderPrompt = (options: { container?: UpdatePromptContainer | null } = {}) => {
  const container = options.container === undefined ? new FakeContainer() : options.container
  const reload = vi.fn()
  const result = render(
    <UpdatePrompt locale="fr" container={container} reload={reload} storage={null} />,
  )
  return { ...result, container, reload }
}

const prompt = () => screen.queryByRole('status')
const title = (locale: (typeof LOCALES)[number]) => messages[locale].update.title

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('the update prompt', () => {
  it('stays hidden while the running version is the current one', async () => {
    const { container } = renderPrompt()
    await waitFor(() => expect((container as FakeContainer).register).toHaveBeenCalledWith('/sw.js'))

    expect(prompt()).toBeNull()
  })

  it('shows a prompt when a new version is installed over a controlled page', async () => {
    const { container } = renderPrompt()
    const fake = container as FakeContainer
    await waitFor(() => expect(fake.register).toHaveBeenCalled())

    const next = new FakeWorker()
    fake.registration.found(next)
    next.setState('installed')

    await waitFor(() => expect(prompt()).not.toBeNull())
    expect(prompt()?.textContent).toContain(title('fr'))
    expect(next.posted).toEqual([]) // nothing is skipped until the student acts
  })

  it('applies a version already waiting when a page opens, before the student touches it', async () => {
    const container = new FakeContainer()
    const waiting = new FakeWorker()
    waiting.state = 'installed'
    container.registration.waiting = waiting

    const { reload } = renderPrompt({ container })
    await waitFor(() => expect(waiting.posted).toEqual([{ type: UPDATE_ACTION }]))
    expect(prompt()).toBeNull()
    expect(reload).not.toHaveBeenCalled() // the worker must take over first

    container.controlled()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('offers a waiting version instead once the student has started using the page', async () => {
    const container = new FakeContainer()
    const waiting = new FakeWorker()
    waiting.state = 'installed'
    container.registration.waiting = waiting
    let resolve: (registration: FakeRegistration) => void = () => {}
    container.register.mockImplementation(() => new Promise((done) => (resolve = done)))

    const { reload } = renderPrompt({ container })
    fireEvent.keyDown(document.body, { key: 'a' })
    resolve(container.registration)

    await waitFor(() => expect(prompt()).not.toBeNull())
    expect(waiting.posted).toEqual([])
    expect(reload).not.toHaveBeenCalled()
  })

  it('does not prompt for a waiting worker on a first visit, with no controller yet', async () => {
    const container = new FakeContainer()
    container.controller = null
    container.registration.waiting = new FakeWorker()

    renderPrompt({ container })
    await waitFor(() => expect(container.register).toHaveBeenCalled())

    expect(prompt()).toBeNull()
  })

  it('does not prompt on a first install, when no worker is controlling the page', async () => {
    const container = new FakeContainer()
    container.controller = null
    renderPrompt({ container })
    const fake = container as FakeContainer
    await waitFor(() => expect(fake.register).toHaveBeenCalled())

    const first = new FakeWorker()
    fake.registration.found(first)
    first.setState('installed')

    expect(prompt()).toBeNull()
  })

  it('sends the update action to the waiting worker and reloads only afterwards', async () => {
    const { container, reload } = renderPrompt()
    const fake = container as FakeContainer
    await waitFor(() => expect(fake.register).toHaveBeenCalled())

    const next = new FakeWorker()
    fake.registration.found(next)
    next.setState('installed')
    await waitFor(() => expect(prompt()).not.toBeNull())

    fireEvent.click(screen.getByRole('button', { name: messages.fr.update.reload }))

    expect(next.posted).toEqual([{ type: UPDATE_ACTION }])
    expect(reload).not.toHaveBeenCalled() // the worker must take over first

    fake.controlled()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('lets the student dismiss the prompt without reloading', async () => {
    const { container, reload } = renderPrompt()
    const fake = container as FakeContainer
    await waitFor(() => expect(fake.register).toHaveBeenCalled())
    const next = new FakeWorker()
    fake.registration.found(next)
    next.setState('installed')
    await waitFor(() => expect(prompt()).not.toBeNull())

    fireEvent.click(screen.getByRole('button', { name: messages.fr.update.later }))

    expect(prompt()).toBeNull()
    expect(next.posted).toEqual([])
    expect(reload).not.toHaveBeenCalled()
  })

  it('applies the version the student put off on the next page they open', async () => {
    const first = renderPrompt()
    const fake = first.container as FakeContainer
    await waitFor(() => expect(fake.register).toHaveBeenCalled())
    const next = new FakeWorker()
    fake.registration.found(next)
    next.setState('installed')
    await waitFor(() => expect(prompt()).not.toBeNull())
    fireEvent.click(screen.getByRole('button', { name: messages.fr.update.later }))
    expect(next.posted).toEqual([])
    first.unmount()

    // A navigation or reload: a fresh page, the same worker still waiting.
    const second = new FakeContainer()
    second.registration.waiting = next
    renderPrompt({ container: second })

    await waitFor(() => expect(next.posted).toEqual([{ type: UPDATE_ACTION }]))
    expect(prompt()).toBeNull()
  })

  it('prompts again for a later version found while the page stays open', async () => {
    const { container } = renderPrompt()
    const fake = container as FakeContainer
    await waitFor(() => expect(fake.register).toHaveBeenCalled())
    const v2 = new FakeWorker()
    fake.registration.found(v2)
    v2.setState('installed')
    await waitFor(() => expect(prompt()).not.toBeNull())
    fireEvent.click(screen.getByRole('button', { name: messages.fr.update.later }))
    expect(prompt()).toBeNull()

    const v3 = new FakeWorker()
    fake.registration.found(v3)
    v3.setState('installed')

    await waitFor(() => expect(prompt()).not.toBeNull())
  })

  it('words the prompt in Arabic, French and English', async () => {
    for (const locale of LOCALES) {
      const container = new FakeContainer()
      const { unmount } = render(
        <UpdatePrompt locale={locale} container={container} reload={vi.fn()} />,
      )
      await waitFor(() => expect(container.register).toHaveBeenCalled())

      const next = new FakeWorker()
      container.registration.found(next)
      next.setState('installed')

      await waitFor(() => expect(prompt()).not.toBeNull())
      expect(prompt()?.textContent).toContain(messages[locale].update.title)
      expect(prompt()?.textContent).toContain(messages[locale].update.reload)
      unmount()
    }
  })

  it('renders nothing when the browser has no service worker', () => {
    expect(() => renderPrompt({ container: null })).not.toThrow()
    expect(prompt()).toBeNull()
  })
})
