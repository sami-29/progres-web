import type { ComponentChildren } from 'preact'

/**
 * Frames a native `<select>` with the year picker's drawn chevron. The select keeps its own
 * semantics and keyboard behaviour; the chevron is decoration that lets clicks through.
 */
export function PickerFrame({ children }: { readonly children: ComponentChildren }) {
  return (
    <span class="picker">
      {children}
      <svg width="12" height="8" viewBox="0 0 12 8" aria-hidden="true" focusable="false">
        <path d="M1 1.5 6 6.5 11 1.5" fill="none" stroke="currentColor" stroke-width="2" />
      </svg>
    </span>
  )
}
