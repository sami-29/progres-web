import { type Locale } from '@progres/i18n'
import { Fragment, type ComponentChildren } from 'preact'
import { useErrorBoundary, useState } from 'preact/hooks'
import { messages } from '../copy'
import { ScreenSkeleton, type ScreenFrame } from './ScreenFrame'

/**
 * Every class the standalone auth card renders (the CGU page). `cguCss` styles each one and the
 * auth-page test walks this map, so dropping a class from either side fails the suite instead of
 * shipping bare HTML again.
 */
export const cguClasses = {
  root: 'cgu',
  card: 'cgu-card',
  header: 'cgu-header',
  title: 'cgu-title',
  body: 'cgu-body',
  form: 'cgu-form',
  intro: 'cgu-intro',
  notice: 'cgu-notice',
  status: 'cgu-status',
  submit: 'cgu-submit',
} as const

/** A screen's own root class, or the auth card's when the page has no screen frame. */
export const rootClass = (frame: ScreenFrame | undefined): string =>
  frame?.className ?? cguClasses.root

interface ScreenStateProps {
  readonly locale: Locale
  /** The screen's frame; absent on a page the auth card frames (the standalone CGU page). */
  readonly frame?: ScreenFrame | undefined
  /** The auth card's heading, used only when there is no frame. */
  readonly cardTitle?: string | undefined
}

/**
 * The first paint, while the session and then any gate decision are read. A screen paints its own
 * class and skeleton; a page with no frame paints the auth card around a skeleton.
 */
export function ScreenLoading({ locale, frame, cardTitle }: ScreenStateProps) {
  const loading = messages[locale].state.loading
  return (
    <main
      class={rootClass(frame)}
      data-state="loading"
      data-states={frame?.states?.join(' ')}
      aria-busy={true}
    >
      {frame === undefined ? (
        // The skeleton reserves the terms as they finish, so nothing drops into an empty card.
        <section class={cguClasses.card}>
          <header class={cguClasses.header}>
            <h1 class={cguClasses.title}>{cardTitle}</h1>
          </header>
          <div class={cguClasses.body}>
            <p class="sr-only" role="status">
              {loading}
            </p>
            <div class="screen-skeleton" data-skeleton="terms" aria-hidden="true">
              <span data-placeholder="" />
              <span data-placeholder="" />
              <span data-placeholder="" />
            </div>
          </div>
        </section>
      ) : (
        // The skeleton alone reserves the layout; the status stays for assistive technology.
        <>
          <p class="sr-only" role="status">
            {loading}
          </p>
          <ScreenSkeleton
            kind={frame.skeleton}
            {...(frame.title === undefined ? {} : { title: frame.title })}
          />
        </>
      )}
    </main>
  )
}

/**
 * The one loading, empty and error view every screen uses, so the same state looks the same on
 * Notes, Relevé, Transport and the rest. Loading is placeholder rows; Empty is MESRS having
 * answered nothing, with no retry; Error names its cause and offers exactly one retry.
 */
export type StateViewProps =
  | {
      readonly kind: 'loading'
      /** The shape the rows reserve; `detail` is one fiche rather than a list. */
      readonly skeleton?: 'list' | 'detail'
      readonly rows?: number
    }
  | {
      readonly kind: 'empty'
      readonly message: string
      /** One quieter line under the message. */
      readonly detail?: string | undefined
    }
  | {
      readonly kind: 'error'
      readonly message: string
      readonly retryLabel: string
      readonly onRetry: () => void
    }

export function StateView(props: StateViewProps) {
  if (props.kind === 'loading') {
    const rows = props.rows ?? 3
    return (
      <div class="screen-loading" data-skeleton={props.skeleton ?? 'list'}>
        <ul class="screen-loading-rows" aria-busy="true">
          {Array.from({ length: rows }, (_, row) => (
            <li key={row} data-placeholder="true" />
          ))}
        </ul>
      </div>
    )
  }
  if (props.kind === 'empty') {
    return (
      <div class="state-view" data-state-view="empty">
        <p>{props.message}</p>
        {props.detail === undefined ? null : <p class="state-view-detail">{props.detail}</p>}
      </div>
    )
  }
  return (
    <div class="state-view" data-state-view="error">
      <p role="alert">{props.message}</p>
      <button type="button" onClick={props.onRetry}>
        {props.retryLabel}
      </button>
    </div>
  )
}

/**
 * Catches a render error in a screen's body and shows the error state with a retry, so a thrown
 * error never leaves the shell's skeleton on screen for good. Retrying mounts the body afresh,
 * which reads again from the start.
 */
export function ScreenBoundary({
  locale,
  frame,
  children,
}: {
  readonly locale: Locale
  readonly frame?: ScreenFrame | undefined
  readonly children: ComponentChildren
}) {
  const [error, reset] = useErrorBoundary()
  const [attempt, setAttempt] = useState(0)
  if (error !== undefined && error !== null) {
    return (
      <ScreenError
        locale={locale}
        frame={frame}
        onRetry={() => {
          setAttempt((count) => count + 1)
          reset()
        }}
      />
    )
  }
  return <Fragment key={attempt}>{children}</Fragment>
}

/**
 * A start that failed for a reason that is not a missing session (blocked storage), or a screen
 * that threw while drawing: a plain message and a retry, never a redirect. The words are the
 * generic state copy, so no screen's own wording is borrowed.
 */
export function ScreenError({
  locale,
  frame,
  cardTitle,
  onRetry,
}: ScreenStateProps & { readonly onRetry: () => void }) {
  const copy = messages[locale].state
  if (frame === undefined) {
    return (
      <main class={rootClass(frame)} data-state="error" aria-busy={false}>
        <section class={cguClasses.card}>
          <header class={cguClasses.header}>
            <h1 class={cguClasses.title}>{cardTitle}</h1>
          </header>
          <div class={cguClasses.body}>
            <p class={cguClasses.notice} role="alert">
              {copy.error}
            </p>
            <button class={cguClasses.submit} type="button" onClick={onRetry}>
              {copy.retry}
            </button>
          </div>
        </section>
      </main>
    )
  }
  return (
    <main class={frame.className} data-state="error" aria-busy={false}>
      {frame.title !== undefined && <h1>{frame.title}</h1>}
      <StateView kind="error" message={copy.error} retryLabel={copy.retry} onRetry={onRetry} />
    </main>
  )
}
