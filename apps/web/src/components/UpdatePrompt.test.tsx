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
  /** The version this worker reports when the page asks. */
  version = 'v1'
  private readonly listeners = new Set<WorkerListener>()

  addEventListener(type: 'statechange', listener: WorkerListener) {
    if (type === 'statechange') this.listeners.add(listener)
  }

  removeEventListener(type: 'statechange', listener: WorkerListener) {
    if (type === 'statechange') this.listeners.delete(listener)
  }

  postMessage(message: unknown, transfer?: Transferable[]) {
    const type = (message as { type?: string }).type
    if (type === 'VERSION') {
      ;(transfer?.[0] as MessagePort | undefined)?.postMessage({ version: this.version })
      return
    }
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

class FakeStorage {
  readonly values = new Map<string, string>()
  getItem(key: string) {
    return this.values.get(key) ?? null
  }
  setItem(key: string, value: string) {
    this.values.set(key, value)
  }
}

const renderPrompt = (
  options: { container?: UpdatePromptContainer | null; storage?: FakeStorage } = {},
) => {
  const container = options.container === undefined ? new FakeContainer() : options.container
  const reload = vi.fn()
  const result = render(
    <UpdatePrompt locale="fr" container={container} reload={reload} storage={options.storage} />,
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

  it('shows a prompt for a waiting worker when a previous version is already in control', async () => {
    const container = new FakeContainer()
    container.controller = { active: true }
    container.registration.waiting = new FakeWorker()

    renderPrompt({ container })
    await waitFor(() => expect(prompt()).not.toBeNull())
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

  it('stays hidden for the same waiting version on the next page, after Plus tard', async () => {
    const storage = new FakeStorage()
    const first = renderPrompt({ storage })
    const fake = first.container as FakeContainer
    await waitFor(() => expect(fake.register).toHaveBeenCalled())
    const next = new FakeWorker()
    next.version = 'v2'
    fake.registration.found(next)
    next.setState('installed')
    await waitFor(() => expect(prompt()).not.toBeNull())
    fireEvent.click(screen.getByRole('button', { name: messages.fr.update.later }))
    first.unmount()

    // A navigation or reload: a fresh page, the same worker still waiting.
    const second = new FakeContainer()
    second.registration.waiting = next
    next.setState('installed')
    renderPrompt({ container: second, storage })
    await waitFor(() => expect(second.register).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(prompt()).toBeNull()
  })

  it('prompts again when a later version is waiting', async () => {
    const storage = new FakeStorage()
    const first = renderPrompt({ storage })
    const fake = first.container as FakeContainer
    await waitFor(() => expect(fake.register).toHaveBeenCalled())
    const v2 = new FakeWorker()
    v2.version = 'v2'
    fake.registration.found(v2)
    v2.setState('installed')
    await waitFor(() => expect(prompt()).not.toBeNull())
    fireEvent.click(screen.getByRole('button', { name: messages.fr.update.later }))
    first.unmount()

    const second = new FakeContainer()
    const v3 = new FakeWorker()
    v3.version = 'v3'
    second.registration.waiting = v3
    v3.setState('installed')
    renderPrompt({ container: second, storage })

    await waitFor(() => expect(prompt()).not.toBeNull())
  })

  it('prompts again for a later version found while the page stays open', async () => {
    const storage = new FakeStorage()
    const { container } = renderPrompt({ storage })
    const fake = container as FakeContainer
    await waitFor(() => expect(fake.register).toHaveBeenCalled())
    const v2 = new FakeWorker()
    v2.version = 'v2'
    fake.registration.found(v2)
    v2.setState('installed')
    await waitFor(() => expect(prompt()).not.toBeNull())
    fireEvent.click(screen.getByRole('button', { name: messages.fr.update.later }))
    expect(prompt()).toBeNull()

    const v3 = new FakeWorker()
    v3.version = 'v3'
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
