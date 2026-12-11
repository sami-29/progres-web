import type { ComponentChildren } from 'preact'
import { useRef } from 'preact/hooks'
import { type Locale } from '@progres/i18n'
import { messages } from '../copy'

export interface DataRegionProps {
  readonly locale: Locale
  /** A read for the selected year is in flight. */
  readonly busy: boolean
  /** What the region shows when it is busy and has nothing earlier to hold (the first read). */
  readonly placeholder: ComponentChildren
  /** What the region shows once the read has landed: data, or the empty and error views. */
  readonly children: ComponentChildren
}

/**
 * The part of a year-dependent screen that changes when the student picks another year. While the
 * new year's read is in flight the region keeps showing what it last showed, dimmed and inert,
 * with a small spinner, and says it is busy to assistive technology; the first read, which has
 * nothing to hold, shows the placeholder rows instead. The held content is never interactive, so
 * a stale link or button cannot be used against the year the picker now names.
 */
export function DataRegion({ locale, busy, placeholder, children }: DataRegionProps) {
  const held = useRef<ComponentChildren>(null)
  if (!busy) held.current = children
  const holding = busy && held.current !== null && held.current !== undefined
  const label = messages[locale].state.loading
  return (
    <div
      class="data-region"
      data-busy={busy ? 'true' : undefined}
      aria-busy={busy ? 'true' : 'false'}
    >
      <div
        class="data-region-body"
        data-holding={holding ? 'true' : undefined}
        // `inert` takes the held content out of the tab order and the accessibility tree's actions.
        {...(holding ? { inert: true } : {})}
      >
        {busy ? (holding ? held.current : placeholder) : children}
      </div>
      {holding ? (
        <span class="data-region-spinner" role="presentation" aria-hidden="true" />
      ) : null}
      {holding ? <span class="sr-only">{label}</span> : null}
    </div>
  )
}
