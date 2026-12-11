import { canWriteInState, type ScreenState } from '@progres/hooks'
import { messages, type Locale } from '@progres/i18n'

/**
 * The write's one-shot machine (ADR 0005): only a 2xx is Sent; anything else is Unconfirmed,
 * which says the appeal may or may not have reached MESRS. Nothing is queued, and nothing
 * retries by itself — a second attempt happens only when the student asks for one.
 */
export type AppealStage = 'idle' | 'submitting' | 'sent' | 'unconfirmed'

export interface AppealWriteOptions {
  /** One bodyless POST. It rejects on a non-2xx, a timeout or a dead connection alike. */
  readonly send: () => Promise<void>
  readonly onChange?: (stage: AppealStage) => void
}

export interface AppealWrite {
  stage(): AppealStage
  /** One attempt per call: a duplicate press while submitting is refused. */
  submit(): Promise<void>
  /** The student's explicit choice after Unconfirmed: back to confirm, sending nothing. */
  retry(): void
}

export function createAppealWrite(options: AppealWriteOptions): AppealWrite {
  let stage: AppealStage = 'idle'
  /** Guards the write against a second submit in the same tick; the stage alone is too late. */
  let sending = false

  const set = (next: AppealStage): void => {
    stage = next
    options.onChange?.(next)
  }

  return {
    stage: () => stage,
    submit: async () => {
      if (sending || stage !== 'idle') return
      sending = true
      set('submitting')
      try {
        await options.send()
        set('sent')
      } catch {
        // The upstream body is never read: the screen words Unconfirmed itself.
        set('unconfirmed')
      } finally {
        sending = false
      }
    },
    retry: () => {
      if (stage === 'unconfirmed') set('idle')
    },
  }
}

export interface AppealBlockInput {
  /** The resolved screen state: only a live, fresh, ready screen may write. */
  readonly state: ScreenState<unknown>
  readonly online: boolean
  /** A CC-only module has no exam row to take its module id from, so its write is blocked. */
  readonly hasModule: boolean
  readonly locale: Locale
}

/**
 * Why the appeal action is disabled, in the student's words, or `null` when it may be pressed.
 * A disabled control without a reason is not allowed (inventory, "Gates").
 */
export function appealBlockedReason(input: AppealBlockInput): string | null {
  const copy = messages[input.locale].appealWrite
  // The connection comes first: with no network nothing can be sent, whatever the data's age.
  if (!input.online) return copy.offline
  if (!canWriteInState(input.state)) return copy.notLive
  return input.hasModule ? null : copy.noModule
}
