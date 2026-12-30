import {
  RequestTimeoutError,
  UpstreamError,
  type SessionIdentity,
  type Student,
  type StudentUuid,
} from '@progres/client'
import { type Locale } from '@progres/i18n'
import { messages } from '../copy'
import { useEffect, useRef, useState } from 'preact/hooks'
import type { ScreenFrame } from './ScreenFrame'
import type { CachedStudentReader } from '../session/cachedTerms'
import { ScreenLoading, cguClasses, rootClass } from './ScreenStates'

/** The three client calls the gate needs; `ProgresClient` satisfies it. */
export interface CguClient {
  /** Local only: the identity of a session already signed in, or `null`. */
  restore(): Promise<SessionIdentity | null>
  getStudent(uuid: StudentUuid): Promise<Student>
  acceptTerms(uuid: StudentUuid): Promise<void>
}

export interface CguGateProps {
  readonly locale: Locale
  /** The session the boot module restored; the gate never reads the store itself. */
  readonly identity: SessionIdentity
  readonly client: Pick<CguClient, 'getStudent' | 'acceptTerms'>
  /**
   * Called once the account has accepted, now or after the write, with the profile the gate
   * read. The boot module releases the screen in place, so the gate cannot be skipped by a
   * reload and the screen need not read the profile again.
   */
  readonly onAccepted: (student: Student) => void
  /**
   * The screen the gate stands in front of: its root class, the skeleton that reserves the final
   * layout while the gate checks, and the screen's real heading. Absent on the standalone page.
   */
  readonly frame?: ScreenFrame
  /** Injected in tests; `navigator.onLine` in the browser. */
  readonly isOnline?: () => boolean
  /**
   * The student's saved profile. When MESRS cannot be asked, a profile that shows the terms were
   * accepted releases the screen to its own saved state; no saved answer keeps the offline notice.
   */
  readonly cachedStudent?: CachedStudentReader
}

/** The screen's declared states. `sent` is the 2xx, which enters the shell. */
type Stage = 'loading' | 'error' | 'offline' | 'idle' | 'submitting' | 'sent' | 'unconfirmed'

export function CguGate({ locale, identity, client, onAccepted, frame, isOnline, cachedStudent }: CguGateProps) {
  const copy = messages[locale].cgu
  const online = isOnline ?? (() => navigator.onLine)

  const [stage, setStage] = useState<Stage>('loading')
  const [student, setStudent] = useState<Student | null>(null)
  /** Guards the write against a second submit in the same tick; the state alone is too late. */
  const sending = useRef(false)

  const readProblem = (error: unknown): Stage => {
    if (error instanceof RequestTimeoutError) return 'error'
    if (error instanceof UpstreamError) return error.status === null ? 'offline' : 'error'
    return online() ? 'error' : 'offline'
  }

  /** The gate cannot ask MESRS: a saved acceptance opens the screen, otherwise the notice stays. */
  const unreachable = async (): Promise<void> => {
    if (cachedStudent !== undefined) {
      try {
        const saved = await cachedStudent(identity.uuid)
        if (saved !== null && saved.termsAccepted) {
          onAccepted(saved)
          return
        }
      } catch {
        // An unreadable copy is no copy: the notice below stays.
      }
    }
    setStage('offline')
  }

  /** The gate decision itself: an account that has accepted never sees this screen. */
  const load = async (): Promise<void> => {
    setStage('loading')
    if (!online()) return unreachable()
    try {
      const read = await client.getStudent(identity.uuid)
      if (read.termsAccepted) {
        onAccepted(read)
        return
      }
      setStudent(read)
      setStage('idle')
    } catch (error) {
      const problem = readProblem(error)
      if (problem === 'offline') return unreachable()
      setStage(problem)
    }
  }

  /**
   * One write. A duplicate submit is refused, an offline tap sends nothing, and anything but a
   * 2xx is Unconfirmed: the request may have arrived, so only the student can decide to look again.
   */
  const accept = async (): Promise<void> => {
    if (sending.current || stage !== 'idle' || student === null) return
    if (!online()) {
      setStage('offline')
      return
    }
    sending.current = true
    setStage('submitting')
    try {
      await client.acceptTerms(identity.uuid)
      setStage('sent')
      onAccepted({ ...student, termsAccepted: true })
    } catch {
      setStage(online() ? 'unconfirmed' : 'offline')
    } finally {
      sending.current = false
    }
  }

  useEffect(() => {
    void load()
  }, [])

  // Being offline blocks the screen but is not a dead end: the decision is read again when the
  // connection returns. The write is never re-sent.
  useEffect(() => {
    if (stage !== 'offline') return
    const retry = () => void load()
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [stage])

  if (stage === 'loading') return <ScreenLoading locale={locale} frame={frame} cardTitle={copy.title} />

  return (
    <main class={rootClass(frame)} data-state={stage} aria-busy={stage === 'submitting'}>
      {stage !== 'sent' && (
        <section class={cguClasses.card}>
          <header class={cguClasses.header}>
            <h1 class={cguClasses.title}>{copy.title}</h1>
          </header>
          <div class={cguClasses.body}>
            {stage === 'error' && (
              <>
                <p class={cguClasses.notice} role="alert">
                  {copy.upstreamError}
                </p>
                <button class={cguClasses.submit} type="button" onClick={() => void load()}>
                  {messages[locale].state.retry}
                </button>
              </>
            )}

            {stage === 'offline' && (
              <p class={cguClasses.notice} role="alert">
                {copy.offline}
              </p>
            )}

            {(stage === 'idle' || stage === 'submitting') && (
              <form
                class={cguClasses.form}
                onSubmit={(event) => {
                  event.preventDefault()
                  void accept()
                }}
              >
                <p class={cguClasses.intro}>{copy.intro}</p>
                <button
                  class={cguClasses.submit}
                  type="submit"
                  disabled={stage === 'submitting'}
                >
                  {copy.accept}
                </button>
              </form>
            )}

            {stage === 'submitting' && (
              <p class={cguClasses.status} role="status">
                {copy.submitting}
              </p>
            )}

            {stage === 'unconfirmed' && (
              <p class={cguClasses.notice} role="alert">
                {copy.unconfirmed}
              </p>
            )}
          </div>
        </section>
      )}
    </main>
  )
}
