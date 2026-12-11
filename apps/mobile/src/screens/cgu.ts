import {
  RequestTimeoutError,
  UpstreamError,
  type SessionIdentity,
  type Student,
  type StudentUuid,
} from '@progres/client'
import { messages, type Locale } from '@progres/i18n'
import type { ShellStatus } from '../cache/mobileShell'

/**
 * The gate's states, the same set the web screen declares: Loading, Error, Offline, Idle,
 * Submitting, Sent (the 2xx) and Unconfirmed, plus Accepted, which releases the destinations.
 */
export type CguStage =
  | 'loading'
  | 'error'
  | 'offline'
  | 'idle'
  | 'submitting'
  | 'sent'
  | 'unconfirmed'
  | 'accepted'

/** The three client calls the gate needs; `ProgresClient` satisfies it. */
export interface CguClient {
  /** Local only: the identity of a session already signed in, or `null`. */
  restore(): Promise<SessionIdentity | null>
  getStudent(uuid: StudentUuid): Promise<Student>
  acceptTerms(uuid: StudentUuid): Promise<void>
}

export interface CguDeps {
  readonly client: CguClient
  readonly locale: Locale
  /** React Native ships no connectivity API: offline is a request that never left the phone. */
  readonly online?: () => boolean
  /** Called once the terms are accepted, so the shell can render the destinations in place. */
  readonly onAccepted?: () => void
}

export interface CguModel {
  readonly stage: CguStage
  readonly title: string
  readonly intro: string
  readonly accept: string
  readonly submitting: string
  readonly unconfirmed: string
  readonly offline: string
  readonly upstreamError: string
  readonly retry: string
  readonly loading: string
  readonly busy: boolean
  readonly canAccept: boolean
}

export interface CguController {
  model(): CguModel
  subscribe(listener: (model: CguModel) => void): () => void
  /** The gate decision: an accepted account is released; an unaccepted one stays blocked. */
  load(): Promise<void>
  /** One write. A duplicate tap sends nothing; a failure is Unconfirmed, never retried. */
  accept(): Promise<void>
  dispose(): void
}

/**
 * Story 16 on the phone: nothing is shown until the terms are accepted, and there is no way to
 * skip. Offline blocks the screen but is not a dead end: the decision is read again when the
 * connection returns; the write is never re-sent.
 */
export function createCguController(deps: CguDeps): CguController {
  const copy = messages[deps.locale].cgu
  const common = messages[deps.locale].state
  const online = deps.online ?? (() => true)

  let stage: CguStage = 'loading'
  let uuid: StudentUuid | null = null
  let sending = false
  let disposed = false
  const listeners = new Set<(model: CguModel) => void>()

  const model = (): CguModel => ({
    stage,
    title: copy.title,
    intro: copy.intro,
    accept: copy.accept,
    submitting: copy.submitting,
    unconfirmed: copy.unconfirmed,
    offline: copy.offline,
    upstreamError: copy.upstreamError,
    retry: common.retry,
    loading: common.loading,
    busy: stage === 'loading' || stage === 'submitting',
    canAccept: stage === 'idle',
  })

  const set = (next: CguStage): void => {
    stage = next
    const shown = model()
    for (const listener of [...listeners]) listener(shown)
  }

  const readProblem = (error: unknown): CguStage => {
    if (error instanceof RequestTimeoutError) return 'error'
    if (error instanceof UpstreamError) return error.status === null ? 'offline' : 'error'
    return online() ? 'error' : 'offline'
  }

  const load = async (): Promise<void> => {
    if (disposed) return
    set('loading')
    if (!online()) {
      set('offline')
      return
    }
    try {
      const identity = await deps.client.restore()
      if (identity === null) {
        // The shell only mounts the gate under a live session; a store that cannot answer is
        // the screen's Error, never a silent pass-through.
        set('error')
        return
      }
      const student = await deps.client.getStudent(identity.uuid)
      if (disposed) return
      if (student.termsAccepted) {
        set('accepted')
        deps.onAccepted?.()
        return
      }
      uuid = identity.uuid
      set('idle')
    } catch (error) {
      if (!disposed) set(readProblem(error))
    }
  }

  const accept = async (): Promise<void> => {
    if (sending || stage !== 'idle' || uuid === null) return
    if (!online()) {
      set('offline')
      return
    }
    sending = true
    set('submitting')
    try {
      await deps.client.acceptTerms(uuid)
      if (disposed) return
      set('sent')
      set('accepted')
      deps.onAccepted?.()
    } catch {
      if (!disposed) set(online() ? 'unconfirmed' : 'offline')
    } finally {
      sending = false
    }
  }

  return {
    model,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    load,
    accept,
    dispose: () => {
      disposed = true
      listeners.clear()
    },
  }
}

export type DestinationGate = 'sign-in' | 'gate' | 'destinations'

/**
 * What the app may render: the gate while a live session has not accepted, the destinations
 * once it has, the Saved copy's cached data after a session end (ADR 0004), else sign-in.
 * Because the whole navigator is replaced, no destination can render past an unaccepted gate.
 */
export function destinationGate(status: ShellStatus, accepted: boolean): DestinationGate {
  if (status === 'saved') return 'destinations'
  if (status === 'signedIn') return accepted ? 'destinations' : 'gate'
  return 'sign-in'
}
