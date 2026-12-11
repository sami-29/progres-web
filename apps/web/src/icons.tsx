import { h, type JSX } from 'preact'

export { Arrow } from './arrow'

/**
 * The real icons the settled comps use (Lucide, ISC licence), held as path data so a screen
 * renders them as ordinary elements. No markup string is ever injected into the page.
 */
interface RectShape {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly rx: number
}
interface CircleShape {
  readonly cx: number
  readonly cy: number
  readonly r: number
}

type Shape = { readonly path: string } | { readonly rect: RectShape } | { readonly circle: CircleShape }

const path = (d: string): Shape => ({ path: d })
const rect = (x: number, y: number, width: number, height: number, rx = 0): Shape => ({
  rect: { x, y, width, height, rx },
})
const circle = (cx: number, cy: number, r: number): Shape => ({ circle: { cx, cy, r } })

const SHAPES = {
  'calendar-days': [
    path('M8 2v3'),
    path('M16 2v3'),
    rect(3, 3, 18, 18, 2),
    path('M3 9h18'),
    path('M8 13h.01'),
    path('M12 13h.01'),
    path('M16 13h.01'),
    path('M8 17h.01'),
    path('M12 17h.01'),
    path('M16 17h.01'),
  ],
  'clipboard-list': [
    rect(8, 2, 8, 4, 1),
    path('M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2'),
    path('M12 11h4'),
    path('M12 16h4'),
    path('M8 11h.01'),
    path('M8 16h.01'),
  ],
  'notebook-pen': [
    path('M13.4 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.4'),
    path('M2 6h4'),
    path('M2 10h4'),
    path('M2 14h4'),
    path('M2 18h4'),
    path('M21.378 5.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z'),
  ],
  'file-text': [
    path('M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z'),
    path('M14 2v5a1 1 0 0 0 1 1h5'),
    path('M10 9H8'),
    path('M16 13H8'),
    path('M16 17H8'),
  ],
  'shield-check': [
    path('M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z'),
    path('m9 12 2 2 4-4'),
  ],
  receipt: [
    path('M12 17V7'),
    path('M16 8h-6a2 2 0 0 0 0 4h4a2 2 0 0 1 0 4H8'),
    path('M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z'),
  ],
  'book-open': [
    path('M12 5v16'),
    path('M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z'),
  ],
  bus: [
    path('M8 6v6'),
    path('M15 6v6'),
    path('M2 12h19.6'),
    path('M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3'),
    circle(7, 18, 2),
    path('M9 18h5'),
    circle(16, 18, 2),
  ],
  'bed-double': [
    path('M2 20v-8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8'),
    path('M4 10V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4'),
    path('M12 4v6'),
    path('M2 18h20'),
  ],
  'bell-ring': [
    path('M10.268 21a2 2 0 0 0 3.464 0'),
    path('M22 8c0-2.3-.8-4.3-2-6'),
    path('M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326'),
    path('M4 2C2.8 3.7 2 5.7 2 8'),
  ],
  'graduation-cap': [
    path('M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z'),
    path('M22 10v6'),
    path('M6 12.5V16a6 3 0 0 0 12 0v-3.5'),
  ],
  house: [
    path('M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8'),
    path('M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'),
  ],
  'user-round': [circle(12, 8, 5), path('M20 21a8 8 0 0 0-16 0')],
  'qr-code': [
    rect(3, 3, 5, 5, 1),
    rect(16, 3, 5, 5, 1),
    rect(3, 16, 5, 5, 1),
    path('M21 16h-3a2 2 0 0 0-2 2v3'),
    path('M21 21v.01'),
    path('M12 7v3a2 2 0 0 1-2 2H7'),
    path('M3 12h.01'),
    path('M12 3h.01'),
    path('M12 16v.01'),
    path('M16 12h1'),
    path('M21 12v.01'),
    path('M12 21v-1'),
  ],
} as const

export type IconName = keyof typeof SHAPES

export interface IconProps {
  readonly name: IconName
  readonly class?: string
}

const shape = (entry: Shape, index: number): JSX.Element => {
  if ('path' in entry) {
    return h('path', { key: index, d: entry.path })
  }
  if ('rect' in entry) {
    return h('rect', { key: index, ...entry.rect })
  }
  return h('circle', { key: index, ...entry.circle })
}

/** One Lucide icon as real SVG, decorative by default. */
export function Icon({ name, class: className }: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      class={`lucide lucide-${name}${className === undefined ? '' : ` ${className}`}`}
    >
      {SHAPES[name].map(shape)}
    </svg>
  )
}

/** The mark an error message opens with; the message itself carries the meaning. */
export function ErrorMark() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-linecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.25" stroke-width="1.7" />
      <path d="M12 7.5v5m0 3.5v.1" stroke-width="1.8" />
    </svg>
  )
}

/** Password visibility toggle icon (Lucide eye / eye-off, ISC licence). */
export function EyeIcon({ visible }: { readonly visible: boolean }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.7"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {visible ? (
        <>
          <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" />
          <path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" />
          <path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" />
          <path d="m2 2 20 20" />
        </>
      ) : (
        <>
          <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
          <circle cx="12" cy="12" r="3" />
        </>
      )}
    </svg>
  )
}
