import type { Locale } from '@progres/i18n'
import { messages } from '../copy'
import { href } from '../routes'
import { browserStorage } from '../session/browserStorage'
import { clearDemoMode, isDemoMode } from '../session/demoFlag'
import { browserSessionData } from '../session/webSession'
import { useEffect, useRef, useState } from 'preact/hooks'

/** The generated worker, served from the origin root so its scope is the whole app. */
export const SW_URL = '/sw.js'

/** The one message the worker answers: the student accepted the update. */
export const UPDATE_ACTION = 'SKIP_WAITING'

/** What counts as the student starting to use the page: after it, nothing reloads by itself. */
const FIRST_USE_EVENTS = ['pointerdown', 'keydown', 'input'] as const

/** The slice of `ServiceWorker` the prompt needs, injectable in a test. */
export interface UpdatePromptWorker {
  readonly state: string
  addEventListener(type: 'statechange', listener: () => void): void
  removeEventListener(type: 'statechange', listener: () => void): void
  postMessage(message: unknown): void
}

/** The slice of `Storage` that holds the Demo mode flag. */
export interface UpdatePromptStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/** The slice of `ServiceWorkerRegistration` the prompt needs. */
export interface UpdatePromptRegistration {
  readonly installing: UpdatePromptWorker | null
  readonly waiting: UpdatePromptWorker | null
  addEventListener(type: 'updatefound', listener: () => void): void
  removeEventListener(type: 'updatefound', listener: () => void): void
}

/** The slice of `ServiceWorkerContainer` the prompt needs. */
export interface UpdatePromptContainer {
  readonly controller: unknown
  register(scriptUrl: string): Promise<UpdatePromptRegistration>
  addEventListener(type: 'controllerchange', listener: () => void): void
  removeEventListener(type: 'controllerchange', listener: () => void): void
}

export interface UpdatePromptProps {
  locale: Locale
  /** `navigator.serviceWorker` by default; `null` renders nothing. Injected in tests. */
  container?: UpdatePromptContainer | null
  /** `localStorage` by default; `null` remembers nothing. Injected in tests. */
  storage?: UpdatePromptStorage | null
  /** `window.location.reload` by default. Injected in tests. */
  reload?: () => void
}

const browserContainer = (): UpdatePromptContainer | null => {
  if (typeof navigator === 'undefined') return null
  return (navigator as Navigator & { serviceWorker?: UpdatePromptContainer }).serviceWorker ?? null
}

const browserReload = (): void => {
  window.location.reload()
}

/**
 * The update prompt is a shell state, mounted once in `Shell.astro` on every prerendered screen
 * (inventory, platform differences; spec #25 "Service worker and updates"). It registers the
 * worker and moves the page to a newer version without ever changing a screen in use:
 *
 * - a version already waiting when a page opens is applied at once, before the student has
 *   pointed, typed or tapped: the page reloads into it a moment after it first painted;
 * - a version that finishes installing while the student is using the page is offered instead,
 *   and "Plus tard" hides the offer on this page only. The next page they open applies it.
 *
 * Either way the page posts `SKIP_WAITING` and reloads once the new worker takes control.
 */
export function UpdatePrompt({ locale, container, reload, storage }: UpdatePromptProps) {
  const catalog = messages[locale]
  const copy = catalog.update
  const demoCopy = catalog.demo
  const active = container === undefined ? browserContainer() : container
  const [ready, setReady] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const [demo, setDemo] = useState(false)
  const store = storage === undefined ? browserStorage() : storage
  /** The worker waiting for the student's answer, and whether they have given it. */
  const waiting = useRef<UpdatePromptWorker | null>(null)
  const accepted = useRef(false)

  useEffect(() => {
    setDemo(isDemoMode(store as Parameters<typeof isDemoMode>[0]))
  }, [store])

  useEffect(() => {
    if (active === null) return
    let cancelled = false
    let registration: UpdatePromptRegistration | null = null
    let watched: UpdatePromptWorker | null = null
    let onStateChange: (() => void) | null = null

    /** Until the student acts, a waiting version may replace this page without being asked. */
    let untouched = true
    const touched = (): void => {
      untouched = false
    }
    const target = typeof window === 'undefined' ? null : window
    for (const type of FIRST_USE_EVENTS) target?.addEventListener(type, touched, { capture: true, once: true })

    const take = (worker: UpdatePromptWorker): void => {
      accepted.current = true
      worker.postMessage({ type: UPDATE_ACTION })
    }

    const offer = (worker: UpdatePromptWorker): void => {
      waiting.current = worker
      setDismissed(false)
      setReady(true)
    }

    const watch = (worker: UpdatePromptWorker | null): void => {
      if (worker === null || worker === watched) return
      watched = worker
      onStateChange = () => {
        // A first install also reaches `installed`; without a controller it is not an update.
        if (worker.state !== 'installed' || !active.controller) return
        offer(worker)
      }
      worker.addEventListener('statechange', onStateChange)
      onStateChange()
    }

    const onUpdateFound = (): void => {
      watch(registration?.installing ?? null)
    }

    const onControllerChange = (): void => {
      // The new worker only takes over after the page asked for it, so this is the safe reload.
      if (accepted.current) (reload ?? browserReload)()
    }

    active.addEventListener('controllerchange', onControllerChange)
    void active
      .register(SW_URL)
      .then((found) => {
        if (cancelled) return
        registration = found
        found.addEventListener('updatefound', onUpdateFound)
        if (found.waiting !== null && active.controller) {
          if (untouched) take(found.waiting)
          else offer(found.waiting)
        }
        watch(found.installing)
      })
      .catch(() => {
        // A dev server or a browser without a worker: there is simply no update to offer.
      })

    return () => {
      cancelled = true
      for (const type of FIRST_USE_EVENTS) target?.removeEventListener(type, touched, { capture: true })
      active.removeEventListener('controllerchange', onControllerChange)
      registration?.removeEventListener('updatefound', onUpdateFound)
      if (watched !== null && onStateChange !== null) {
        watched.removeEventListener('statechange', onStateChange)
      }
    }
  }, [active, reload, store])

  const exitDemo = async (): Promise<void> => {
    const webStore = storage === undefined ? browserStorage() : (storage as Parameters<typeof isDemoMode>[0])
    clearDemoMode(webStore)
    const { clearWebQueryCache } = await import('../session/queryCache')
    const wipe = browserSessionData(clearWebQueryCache, undefined, webStore)
    await Promise.allSettled([wipe.clearCache(), wipe.clearIdentity()])
    wipe.clearSelection?.()
    setDemo(false)
    window.location.assign(href(locale, 'signIn'))
  }

  const showUpdate = ready && !dismissed
  if (!showUpdate && !demo) return null

  const postpone = (): void => {
    setDismissed(true)
  }

  const apply = (): void => {
    accepted.current = true
    const worker = waiting.current
    if (worker === null) {
      ;(reload ?? browserReload)()
      return
    }
    worker.postMessage({ type: UPDATE_ACTION })
  }

  return (
    <>
      {demo && (
        <div class="demo-banner" role="status" data-demo-banner>
          <span>{demoCopy.banner}</span>
          <button
            type="button"
            data-action="exit-demo"
            aria-label={demoCopy.exit}
            title={demoCopy.exit}
            onClick={() => void exitDemo()}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}
      {showUpdate && (
        <div class="update-prompt" role="status" aria-live="polite" data-state="update-ready">
          <div class="update-prompt-text">
            <h2 class="update-prompt-title">{copy.title}</h2>
            <p class="update-prompt-body">{copy.body}</p>
          </div>
          <div class="update-prompt-actions">
            <button type="button" data-action="later" onClick={postpone}>
              {copy.later}
            </button>
            <button type="button" data-action="reload" onClick={apply}>
              {copy.reload}
            </button>
          </div>
        </div>
      )}
    </>
  )
}
