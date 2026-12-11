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

/** Asks a waiting worker which version it is; it answers over the transferred port. */
export const VERSION_REQUEST = 'VERSION'

/** Where the version the student postponed is remembered, across pages and reloads. */
export const DISMISSED_KEY = 'progres.update-dismissed'

/** A worker that never answers must not keep the prompt away. */
const VERSION_TIMEOUT_MS = 1000

/** The slice of `ServiceWorker` the prompt needs, injectable in a test. */
export interface UpdatePromptWorker {
  readonly state: string
  addEventListener(type: 'statechange', listener: () => void): void
  removeEventListener(type: 'statechange', listener: () => void): void
  postMessage(message: unknown, transfer?: Transferable[]): void
}

/** The slice of `Storage` that remembers which version the student postponed. */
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

/** The waiting worker's version, or `null` when it cannot say. */
const readVersion = (worker: UpdatePromptWorker): Promise<string | null> =>
  new Promise((resolve) => {
    if (typeof MessageChannel === 'undefined') {
      resolve(null)
      return
    }
    const channel = new MessageChannel()
    let timer: ReturnType<typeof setTimeout> | undefined
    const finish = (version: string | null): void => {
      clearTimeout(timer)
      channel.port1.close()
      resolve(version)
    }
    timer = setTimeout(() => finish(null), VERSION_TIMEOUT_MS)
    channel.port1.onmessage = (event: MessageEvent) => {
      const version = (event.data as { version?: unknown } | null)?.version
      finish(typeof version === 'string' ? version : null)
    }
    try {
      worker.postMessage({ type: VERSION_REQUEST }, [channel.port2])
    } catch {
      finish(null)
    }
  })

const browserReload = (): void => {
  window.location.reload()
}

/**
 * The update prompt is a shell state, mounted once in `Shell.astro` on every prerendered screen
 * (inventory, platform differences; spec #25 "Service worker and updates"). It registers the
 * worker, notices a version that finished installing next to a live one, and offers to reload.
 *
 * It never calls `skipWaiting` itself: only the student's action posts `SKIP_WAITING`, and the
 * page reloads once the new worker takes control — never under the student on its own.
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
  const waitingVersion = useRef<string | null>(null)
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

    /** Offers a waiting worker unless the student already said "Plus tard" to this version. */
    const offer = (worker: UpdatePromptWorker): void => {
      waiting.current = worker
      void readVersion(worker).then((version) => {
        if (cancelled || waiting.current !== worker) return
        waitingVersion.current = version
        let postponed: string | null = null
        try {
          postponed = store?.getItem(DISMISSED_KEY) ?? null
        } catch {
          // Blocked storage: nothing was remembered.
        }
        if (version !== null && version === postponed) return
        setDismissed(false)
        setReady(true)
      })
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
      // The new worker only takes over after the student accepted, so this is the safe reload.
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
          offer(found.waiting)
        }
        watch(found.installing)
      })
      .catch(() => {
        // A dev server or a browser without a worker: there is simply no update to offer.
      })

    return () => {
      cancelled = true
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
    const version = waitingVersion.current
    if (version !== null) {
      try {
        store?.setItem(DISMISSED_KEY, version)
      } catch {
        // Blocked storage: the prompt only stays hidden on this page.
      }
    }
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
