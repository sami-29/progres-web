/** Guide Map colours for daylight and night. Bright accents keep their colour in both. */
export const guideColours = {
  light: {
    ground: '#ecf3f6',
    surface: '#ffffff',
    ink: '#22241f',
    secondary: '#4c5860',
    rule: '#d5e1e7',
    'control-border': '#7f8d95',
    action: '#22241f',
    'action-hover': '#3a3d33',
    'on-action': '#ecf3f6',
    selection: '#cfeab5',
    disabled: '#dde8ed',
    locator: '#dfeaef',
    'locator-ink': '#22241f',
    error: '#ffe2dc',
    'error-ink': '#8a2a1c',
    'error-rule': '#e69a8c',
    focus: '#22241f',
    land: '#8ed462',
    sun: '#f5e211',
    coral: '#ff705d',
    pond: '#2ba0ff',
    lilac: '#ebc1ff',
    bar: '#22241f',
    'on-bar': '#ecf3f6',
    /* Text on sun, coral, pond, lilac and the bright land: always the dark ink, in both themes. */
    'on-bright': '#22241f',
    'land-bright': '#8ed462',
  },
  dark: {
    ground: '#1c1d19',
    surface: '#272922',
    ink: '#f1efe6',
    secondary: '#bcb9ab',
    rule: '#3a3c33',
    'control-border': '#7f7d6e',
    action: '#f1efe6',
    'action-hover': '#ffffff',
    'on-action': '#1c1d19',
    selection: '#365128',
    disabled: '#2e3028',
    locator: '#2a2c25',
    'locator-ink': '#f1efe6',
    error: '#4a2520',
    'error-ink': '#ffd3ca',
    'error-rule': '#a3594b',
    focus: '#f5e211',
    /* At night a full-strength field glares on a phone screen: the land deepens so cream type
       reads on it, and the small fields (sun, coral, pond, lilac) keep their daylight colour. */
    land: '#3d6a28',
    sun: '#f5e211',
    coral: '#ff705d',
    pond: '#2ba0ff',
    lilac: '#ebc1ff',
    bar: '#121310',
    'on-bar': '#f1efe6',
    'on-bright': '#22241f',
    'land-bright': '#8ed462',
  },
} as const

/** Percentage of the accent mixed into the sheet for a status wash. */
export const guideTints = {
  current: 38,
  next: { light: 40, dark: 16 },
  fail: 32,
  /** Ink mixed into the sheet behind the administrative situation's locator. */
  locator: 9,
} as const

/**
 * The six module hues of the colour key, for a module's dot on a sheet or the ground. All six are
 * cool, so none reads as the coral of an exam or a failing mark, or the green of a pass.
 */
export const guideModules = {
  light: {
    'module-1': '#157971',
    'module-2': '#16749c',
    'module-3': '#2b65da',
    'module-4': '#6959cf',
    'module-5': '#9547c2',
    'module-6': '#ae4298',
  },
  dark: {
    'module-1': '#38a39a',
    'module-2': '#449fc5',
    'module-3': '#7694d0',
    'module-4': '#968ecd',
    'module-5': '#ae87c5',
    'module-6': '#bc80b0',
  },
} as const

/** The same six module hues, tuned for text and markers on the green field. */
export const guideFieldModules = {
  light: {
    'module-1': '#0b5751',
    'module-2': '#10536e',
    'module-3': '#2046aa',
    'module-4': '#493d99',
    'module-5': '#6c368d',
    'module-6': '#812f71',
  },
  dark: {
    'module-1': '#95f0df',
    'module-2': '#afe9ff',
    'module-3': '#c4ddff',
    'module-4': '#ddd5ff',
    'module-5': '#f2d2ff',
    'module-6': '#ffd0f1',
  },
} as const

/** Fixed sizes and the bounds of fluid sizes are numeric so each platform can apply its own units. */
export const guideType = {
  fonts: { latin: 'Bricolage Grotesque', arabic: 'Alexandria' },
  display: { size: { min: 40, vw: 5.6, max: 76 }, weight: 800, lineHeight: 0.9, tracking: -0.03 },
  countdown: { size: { min: 52, vw: 5.4, max: 76 }, weight: 800, lineHeight: 0.9, tracking: -0.04 },
  average: { size: { min: 48, vw: 4.6, max: 64 }, weight: 800, lineHeight: 0.9, tracking: -0.04 },
  blockTitle: {
    size: { min: 22, vw: 2.2, max: 28 },
    weight: 800,
    lineHeight: 1.1,
    tracking: -0.025,
  },
  wordmark: { size: 23, weight: 800, tracking: -0.03 },
  name: { size: 20, weight: 800, lineHeight: 1.2, tracking: -0.02 },
  section: { size: 19, weight: 800, tracking: -0.015 },
  time: { size: 18, weight: 800, lineHeight: 1.15, tracking: -0.01 },
  lead: { size: 17, weight: 800 },
  body: { size: 16, weight: 500, lineHeight: 1.45 },
  control: { size: 15, weight: 800 },
  label: { size: 14, weight: 800 },
  meta: { size: 13, weight: 600 },
  tab: { size: 12, weight: 700 },
  arabic: { displayLineHeight: 1.2, bodyLineHeight: 1.6, tracking: 0 },
} as const

/**
 * The printed MESRS card's own inks: a card is a printed object, so it keeps these in both themes
 * and reads no theme token. Web (`printCardCss`) and phone (`studentCard`) both read them here.
 */
export const printedCardInk = {
  ground: '#fdfcfb',
  ink: '#1c1917',
  muted: '#44403c',
} as const

export const guideRadii = {
  capsule: 999,
  sheet: 24,
  sheetPhone: 22,
  block: 30,
  blockPhone: 26,
  tuck: 10,
  row: 16,
  popover: 20,
  /** An error or status notice: a ruled box, not a control, so it is not a capsule. */
  notice: 14,
  /** A choice in the floating year list. */
  option: 12,
  /** The small label beside a year option (current, read only). */
  tag: 5,
  /** The white mount behind a QR code on a sheet. */
  qr: 16,
  /** A card-shaped object: the printed MESRS card and its placeholder. `1.1rem` on the web. */
  card: 17.6,
} as const

/**
 * Motion: one easing with no overshoot, and the durations in milliseconds. Under reduced motion
 * nothing animates. The phone has no animation yet; when it does, it reads these.
 */
export const guideMotion = {
  /** The cubic-bezier control points, `cubic-bezier(0.16, 1, 0.3, 1)`. */
  easeOut: [0.16, 1, 0.3, 1],
  /**
   * A placeholder stays invisible this long, then fades in over `placeholderFade`: a read from
   * the saved copy lands first, so a fast page goes straight from the field to its content.
   */
  placeholderDelay: 400,
  placeholderFade: 160,
  /** Accueil's progress bar filling, after `fillDelay`. */
  fill: 1100,
  fillDelay: 180,
  /** A capsule's hover fill. */
  hover: 160,
  /** An arrow or a caret turning. */
  turn: 220,
} as const

export const guideSpacing = {
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  stack: 28,
  stackPhone: 22,
  gutter: { min: 18, vw: 4, max: 48 },
} as const
