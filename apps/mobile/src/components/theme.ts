/**
 * The mobile palette, taken from the same tokens the web screens and the Saved copy banner (#48)
 * already ship: the green from `SavedCopyBanner`, the comps' page, ink, gold and alert red
 * (note 04, "Visual tokens"). No screen invents a colour of its own.
 */
export const COLORS = {
  page: '#f4f7f2',
  surface: '#ffffff',
  ink: '#12241a',
  muted: '#55645b',
  green: '#0e6b3d',
  gold: '#a8652a',
  alert: '#c8102e',
  line: '#d5ded7',
  placeholder: '#e3e9e4',
} as const

/** One tap target is at least 44 points, on the platform's own default rhythm. */
export const SPACING = {
  tight: 4,
  small: 8,
  medium: 12,
  large: 16,
  section: 24,
  tap: 44,
} as const

export const RADIUS = {
  card: 12,
  control: 8,
} as const
