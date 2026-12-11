import type { ScreenName } from '../routes'

/** Compacts inline CSS at build time while leaving the source strings readable for tests. */
export const compactCss = (css: string): string =>
  css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/:\s+/g, ':')
    .replace(/\s*([{};,])\s*/g, '$1')
    .replace(/\s+/g, ' ')
    .replace(/;}/g, '}')
    .trim()

/**
 * The one place the Progres visual tokens live, and the CSS that paints them: the Campus Reading
 * Room. A screen never hard-codes a colour, a font or the foil; it reads a token, and the token
 * follows the system's light or dark preference. The shell injects the base, the frame, the record
 * primitives and the chrome; a page injects only the block for a composition the shell does not
 * own (auth, Accueil, Cartes, fiche).
 */
export const tokens = {
  font: "'Cairo', system-ui, sans-serif",
  /** The physical student card is 1.59:1, crest top-leading, QR leading, photo trailing. */
  studentCard: { aspectRatio: '1.59 / 1' },
} as const

/**
 * The reading room by day and by night. Every text pair the app sets is AA in both, and amber
 * (`exam*`) belongs to the next exam alone. `pass` and `fail` tint a grade by the pass rule; the
 * `module-*` hues are the module colour key (`moduleColour.ts`), six cool hues, since amber,
 * green and red already mean the next exam, a pass and a fail.
 */
export const themes = {
  light: {
    ground: '#f3f5fb',
    surface: '#fff',
    ink: '#1c2745',
    secondary: '#4e5b76',
    rule: '#d7ddeb',
    'control-border': '#808da5',
    action: '#394894',
    'action-hover': '#293778',
    'on-action': '#fff',
    selection: '#e2e7fa',
    disabled: '#e9edf6',
    locator: '#e7ebfa',
    'locator-ink': '#334382',
    exam: '#f6efde',
    'exam-ink': '#66451a',
    'exam-accent': '#eee2c6',
    error: '#fbecef',
    'error-ink': '#8b2e43',
    'error-rule': '#d69aa7',
    focus: '#5266c5',
    'glass-frame': '#263253',
    'glass-light': '#8193b6',
    'glass-dark': '#3d527a',
    pass: '#1f7a3d',
    fail: '#ce2c41',
    'module-1': '#157971',
    'module-2': '#16749c',
    'module-3': '#2b65da',
    'module-4': '#6959cf',
    'module-5': '#9547c2',
    'module-6': '#ae4298',
  },
  dark: {
    ground: '#171e32',
    surface: '#202942',
    ink: '#edf0fc',
    secondary: '#bdc6df',
    rule: '#3b4766',
    'control-border': '#7584a5',
    action: '#bdc9ff',
    'action-hover': '#d1daff',
    'on-action': '#202e68',
    selection: '#39476f',
    disabled: '#313b58',
    locator: '#333f61',
    'locator-ink': '#d7e0ff',
    exam: '#3b332e',
    'exam-ink': '#f2d9a4',
    'exam-accent': '#514536',
    error: '#482c3b',
    'error-ink': '#ffd0d8',
    'error-rule': '#a36a7b',
    focus: '#b9c6ff',
    'glass-frame': '#202a46',
    'glass-light': '#63799e',
    'glass-dark': '#35476a',
    pass: '#44a765',
    fail: '#cf7d88',
    'module-1': '#38a39a',
    'module-2': '#449fc5',
    'module-3': '#7694d0',
    'module-4': '#968ecd',
    'module-5': '#ae87c5',
    'module-6': '#bc80b0',
  },
} as const

const vars = (palette: Record<string, string>): string =>
  Object.entries(palette)
    .map(([name, value]) => `--${name}: ${value};`)
    .join(' ')

/**
 * Tokens for both themes, the reset, the browser surfaces no design system should leave to the
 * UA, focus and reduced motion. Dark follows the system preference; there is no toggle.
 * `--paper` is the white a QR code or the crest needs to read in either theme.
 */
export const baseCss = `
:root {
  color-scheme: light;
  ${vars(themes.light)}
  --paper: #fff;
  --masthead-size: 76px;
  /* The Measure Rule: prose stops at 68ch, a label/value record at 48rem. */
  --measure: 68ch;
  --row-measure: 48rem;
  /* The page frame is the record measure plus its gutters, centred, so a screen's content sits
     in the same place in every language instead of hugging the reading edge of a wider frame. */
  --frame: calc(var(--row-measure) + 2 * clamp(20px, 4.3vw, 56px));
}
@media (prefers-color-scheme: dark) {
  :root { color-scheme: dark; ${vars(themes.dark)} }
}
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body {
  font-family: ${tokens.font};
  line-height: 1.5;
  background: var(--ground);
  color: var(--ink);
  font-variant-numeric: tabular-nums;
  -webkit-font-smoothing: antialiased;
}
::selection { background: var(--selection); color: var(--ink); }
a { color: inherit; text-underline-offset: 0.2em; }
/* No prose runs wider than a readable line, on any screen or in either direction. */
:where(p) { max-inline-size: var(--measure); }
:focus-visible { outline: 2px solid var(--focus); outline-offset: 3px; }
:where(input, select, textarea) { caret-color: var(--action); }
::selection { background: var(--selection); color: var(--ink); }
svg { flex: none; vertical-align: middle; }
[dir="rtl"] .direction-arrow { transform: scaleX(-1); }
:where(.masthead, .signin-layout, .home-layout) :where(h1, h2, h3, p, ul) { margin: 0; }
:where(.masthead, .signin-layout, .home-layout) :where(h1, h2, h3) { line-height: 1.2; text-wrap: balance; }
:where(.masthead, .signin-layout, .home-layout) ul { padding: 0; list-style: none; }
:where(.masthead, .signin-layout, .home-layout) :where(button, input, select) { font: inherit; }
/* A grade also says pass or fail in words for a screen reader; the tint is for the glance. */
[data-result="pass"] { color: var(--pass); }
[data-result="fail"] { color: var(--fail); }
.sr-only {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
`

/**
 * Sign-in: the glass partition beside the work column, one primary action that becomes the
 * call-in-flight strip while the request runs, and Retour as a quiet link on the second factor.
 * Logical properties only, so the Arabic page mirrors without a separate block.
 */
export const signInCss = `
/* The window and the form keep their sides in every language, like the masthead above them. */
.signin-layout {
  display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.08fr);
  min-block-size: calc(100svh - var(--masthead-size) - 1px); direction: ltr;
}
[dir="rtl"] .signin-work { direction: rtl; }
.partition {
  position: relative; display: grid; place-items: center; overflow: hidden; isolation: isolate;
  background: var(--glass-frame);
}
.partition::before {
  content: ''; position: absolute; inset-block: 9% 0; inset-inline: 10% 0;
  border-block-start: 1px solid #7186ad; border-inline-start: 1px solid #7186ad; opacity: 0.6;
}
.partition-grid {
  position: relative; align-self: stretch; justify-self: stretch; display: grid;
  grid-template-columns: 0.65fr repeat(3, 1fr) 0.84fr 1.3fr; grid-template-rows: 0.4fr 1fr 1.4fr;
  gap: 5px; margin-block: 14% 10%; margin-inline: 15% -9%;
  border: 5px solid #293756; background: #293756; box-shadow: 0 16px 44px #111a36;
}
.partition-grid::after {
  content: ''; position: absolute; inset: 0; pointer-events: none;
  background: linear-gradient(155deg, transparent 34%, #aebaff29 34% 51%, transparent 51%);
}
.partition-grid span { background: linear-gradient(var(--glass-light), var(--glass-dark)); }
.partition-grid span:nth-child(3n+1) { opacity: 0.62; }
.partition-grid span:nth-child(4n+2) { opacity: 0.8; }
.partition-grid span:nth-child(3), .partition-grid span:nth-child(14) { background: #98a8cb; }
.partition-grid span:nth-child(10), .partition-grid span:nth-child(16) { background: #4a6090; }
.signin-work {
  display: grid; align-items: start; justify-items: center;
  padding: clamp(50px, 9vh, 104px) 40px 56px; background: var(--ground);
}
.signin-content { inline-size: min(100%, 384px); }
.signin-content h1 { font-size: clamp(38px, 4.2vw, 56px); font-weight: 800; letter-spacing: -0.035em; }
.signin-content h1:lang(ar) { letter-spacing: 0; }
.account { margin-block-start: 9px; color: var(--secondary); font-size: 17px; }
.signin-content form { position: relative; display: grid; gap: 18px; margin-block-start: 36px; }
.field { display: grid; gap: 6px; }
.field label { font-size: 15px; font-weight: 700; }
.field input {
  inline-size: 100%; min-block-size: 52px; padding: 8px 14px;
  border: 1px solid var(--control-border); border-radius: 8px;
  background: var(--surface); color: var(--ink); caret-color: var(--action); text-align: start;
}
.field input[dir="ltr"] { text-align: match-parent; }
.field input::placeholder { color: var(--secondary); }
.field input:disabled { background: var(--disabled); color: var(--secondary); opacity: 1; }
.password-wrap { position: relative; display: flex; align-items: center; }
.password-wrap input { padding-inline-end: 48px; }
.password-toggle {
  position: absolute; inset-inline-end: 4px; display: grid; place-items: center;
  inline-size: 44px; block-size: 44px; padding: 0; border: 0; border-radius: 8px;
  background: transparent; color: var(--secondary); cursor: pointer;
}
.password-toggle:hover { color: var(--ink); background: var(--ground); }
.password-toggle:disabled { opacity: 0.45; cursor: not-allowed; }
.code-input { font-variant-numeric: tabular-nums; letter-spacing: 0.14em; }
.remember-option {
  display: flex; align-items: center; gap: 10px; justify-self: start;
  min-block-size: 44px; margin-block: -4px; font-size: 15px; font-weight: 700; cursor: pointer;
}
.remember-option input {
  flex: none; inline-size: 20px; block-size: 20px; margin: 0;
  accent-color: currentColor; cursor: inherit;
}
.remember-option:has(input:disabled) { color: var(--secondary); cursor: not-allowed; }
/* The consent is the gate, so it is set as the primary choice, not as fine print in a box. */
.consent-card {
  display: grid; gap: 8px; padding: 14px 16px; border: 1px solid var(--control-border);
  border-radius: 10px; background: var(--surface);
}
.consent-card[data-refused] { border-color: var(--error-ink); background: var(--error); }
.consent-option {
  display: flex; align-items: flex-start; gap: 12px; justify-self: start;
  min-block-size: 28px; font-size: 15px; font-weight: 800; line-height: 1.45; text-align: start;
  cursor: pointer;
}
.consent-option input {
  flex: none; inline-size: 22px; block-size: 22px; margin: 0;
  accent-color: var(--action); cursor: inherit;
}
.consent-option:has(input:disabled) { color: var(--secondary); cursor: not-allowed; }
.consent-required { margin: 0; color: var(--error-ink); font-size: 14px; font-weight: 800; text-align: start; }
.privacy-notice {
  margin: 0; color: var(--secondary); font-size: 12.5px; line-height: 1.5; text-align: start;
}
.hint { color: var(--secondary); font-size: 14px; }
.error-message {
  display: flex; align-items: flex-start; gap: 10px; padding: 11px 13px;
  border: 1px solid var(--error-rule); border-radius: 8px;
  background: var(--error); color: var(--error-ink); font-size: 14px; font-weight: 700;
}
.error-message svg { margin-block-start: 1px; }
.primary {
  position: relative; display: flex; align-items: center; justify-content: space-between;
  min-block-size: 52px; padding-inline: 16px; margin-block-start: 5px;
  border: 0; border-radius: 8px; background: var(--action); color: var(--on-action);
  font-weight: 800; cursor: pointer;
}
button.primary:hover { background: var(--action-hover); }
button.primary:disabled { background: var(--disabled); color: var(--secondary); cursor: not-allowed; }
.running-label { gap: 12px; background: var(--locator); color: var(--locator-ink); cursor: default; }
.activity { display: flex; align-items: center; gap: 4px; }
.activity i {
  inline-size: 4px; block-size: 13px; border-radius: 2px; background: currentColor;
  animation: call-in-flight 1.15s ease-in-out infinite;
}
.activity i:nth-child(2) { animation-delay: 0.13s; }
.activity i:nth-child(3) { animation-delay: 0.26s; }
@keyframes call-in-flight {
  0%, 75%, 100% { opacity: 0.52; transform: scaleY(0.55); }
  36% { opacity: 1; transform: scaleY(1); }
}
@media (prefers-reduced-motion: reduce) {
  .activity i { animation: none; }
}
.back-link {
  display: grid; align-items: center; justify-self: start; min-block-size: 44px;
  margin-block-start: -9px; padding: 0; border: 0; background: none;
  color: var(--locator-ink); font-size: 15px; font-weight: 700; cursor: pointer;
  text-decoration: underline; text-underline-offset: 3px;
}
.demo-divider {
  display: flex; align-items: center; gap: 12px; margin-block: 4px -4px;
  color: var(--secondary); font-size: 13px; font-weight: 700;
}
.demo-divider::before, .demo-divider::after {
  content: ''; flex: 1; block-size: 1px; background: var(--rule);
}
.demo-button {
  display: flex; align-items: center; justify-content: center;
  min-block-size: 48px; padding-inline: 16px;
  border: 1px solid var(--rule); border-radius: 8px;
  background: var(--locator); color: var(--locator-ink); font-weight: 800; cursor: pointer;
  transition: background-color 140ms ease, border-color 140ms ease;
}
.demo-button:hover { background: var(--selection); border-color: var(--control-border); }
.demo-button:disabled { background: var(--disabled); color: var(--secondary); cursor: not-allowed; }
@media (max-width: 670px) {
  /* A phone shows the whole window inside its frame: a bleed off the edges reads as a cropped photo. */
  .signin-layout { grid-template-columns: 1fr; grid-template-rows: 120px 1fr; }
  .partition::before { inset: 14px 16px; border: 1px solid #7186ad; }
  .partition-grid { margin: 24px 28px; gap: 3px; border-width: 3px; box-shadow: 0 8px 22px #111a36; }
  .signin-work { padding: 31px 22px 38px; }
  .signin-content h1 { font-size: 39px; }
  .account { font-size: 16px; }
  .signin-content form { gap: 14px; margin-block-start: 27px; }
  .back-link { margin-block-start: -6px; }
}
`

/**
 * The CGU card's own rules, with no page frame: the gate draws these classes inside any screen,
 * where the screen's class is the root. Every screen but Connexion and the CGU page inlines this
 * sheet from the shell, so it stays small and reads theme tokens only (light and dark follow).
 */
export const gateCss = `
.cgu-card {
  inline-size: 100%; max-inline-size: 32rem; margin-inline: auto; overflow: hidden;
  border: 1px solid var(--rule); border-radius: 14px; background: var(--surface);
}
.cgu-header {
  padding-block: 1.5rem 1.25rem; padding-inline: 1.625rem;
  border-block-end: 2px solid var(--action); background: var(--locator); color: var(--locator-ink);
}
.cgu-title { margin: 0; font-size: clamp(1.375rem, 5vw, 1.75rem); font-weight: 800; line-height: 1.15; }
.cgu-body { display: grid; gap: 1rem; padding-block: 1.5rem 1.625rem; padding-inline: 1.625rem; }
.cgu-form { display: grid; gap: 1rem; }
.cgu-intro { margin: 0; line-height: 1.55; }
.cgu-notice {
  margin: 0; padding: 11px 13px; border: 1px solid var(--error-rule); border-radius: 8px;
  background: var(--error); color: var(--error-ink); font-size: 0.875rem; font-weight: 700;
}
.cgu-status { margin: 0; color: var(--secondary); font-size: 0.875rem; font-weight: 700; }
.cgu-submit {
  inline-size: 100%; min-block-size: 52px; padding-inline: 1rem;
  border: 0; border-radius: 8px; background: var(--action); color: var(--on-action);
  font: inherit; font-weight: 800; cursor: pointer;
}
.cgu-submit:hover { background: var(--action-hover); }
.cgu-submit:disabled { background: var(--disabled); color: var(--secondary); cursor: not-allowed; }
`

/**
 * The year picker, the loading, empty and error views, and the region that dims while a year's
 * data loads. Every screen that reads one year ships it, so the same state looks the same on
 * each. It reads theme tokens only.
 */
export const stateCss = `
.year-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
.year-bar-label { color: var(--secondary); font-size: 13px; font-weight: 700; letter-spacing: 0.02em; }
/* The year picker: a button that opens a real list. A native select cannot rank year above
   filière or mark the current year, so the control is a button plus a listbox. */
.year-picker { position: relative; display: inline-flex; align-items: center; gap: 0.5rem; }
.year-picker-trigger {
  display: inline-flex; align-items: center; gap: 0.625rem;
  min-block-size: 44px; padding-inline: 14px 12px;
  border: 1px solid var(--control-border); border-radius: 8px;
  background: var(--surface); color: var(--ink);
  font: inherit; font-size: 15px; font-weight: 700; cursor: pointer;
}
.year-picker-trigger:hover, .year-picker-trigger[aria-expanded='true'] { background: var(--selection); }
.year-picker-value { display: inline-flex; align-items: baseline; gap: 0.5rem; }
.year-picker-filiere {
  max-inline-size: 11rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  color: var(--secondary); font-size: 0.8125rem; font-weight: 600;
}
.year-picker-caret { flex: none; transition: transform 0.15s ease; }
.year-picker-trigger[aria-expanded='true'] .year-picker-caret { transform: rotate(180deg); }
.year-picker-list {
  position: absolute; inset-block-start: calc(100% + 0.5rem); inset-inline-start: 0;
  z-index: 20; min-inline-size: 19rem; max-inline-size: min(23rem, calc(100vw - 1.5rem));
  margin: 0; padding: 0.5rem; list-style: none;
  border: 1px solid var(--rule); border-radius: 12px; background: var(--surface); color: var(--ink);
  box-shadow: 0 18px 38px -18px rgba(17, 26, 54, 0.5);
}
.year-picker-list li {
  display: grid; grid-template-columns: 5.5rem 1fr auto; align-items: center; gap: 0.75rem;
  min-block-size: 2.75rem; padding-inline: 0.75rem; border-radius: 8px; cursor: pointer;
}
.year-picker-list li[data-active='true'] { background: var(--selection); }
.year-picker-list li[aria-selected='true'] .year-picker-option-year { color: var(--locator-ink); }
.year-picker-option-year { font-weight: 800; }
.year-picker-option-meta { display: inline-flex; align-items: center; gap: 0.5rem; min-inline-size: 0; }
.year-picker-option-meta > span:first-child {
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-inline-size: 9.5rem;
  font-size: 0.8125rem; color: var(--secondary);
}
.year-picker-tag {
  flex: none; padding: 0.0625rem 0.375rem; border-radius: 5px;
  background: var(--action); color: var(--on-action); font-size: 0.6875rem; font-weight: 700;
}
.year-picker-check { flex: none; color: var(--action); }
.year-picker-label { display: inline-flex; gap: 0.5rem; align-items: baseline; font-weight: 700; }
.year-picker-label > span { font-size: 0.8125rem; }
/* A skeleton inside a screen already has the screen's gutter. */
.data-region-body .screen-loading { padding: 0; max-inline-size: none; margin-inline: 0; }
.state-view { display: grid; justify-items: start; gap: 12px; }
.state-view > p { margin: 0; }
.state-view[data-state-view="empty"] > p:first-child {
  max-inline-size: var(--row-measure, 40rem); padding-block: 18px; padding-inline: 20px;
  border: 1px solid var(--rule); border-radius: 12px; background: var(--surface);
  color: var(--ink); font-weight: 700;
}
.state-view-detail { color: var(--secondary); font-size: 14px; }
.state-view [role="alert"] {
  padding: 11px 13px; border: 1px solid var(--error-rule); border-radius: 8px;
  background: var(--error); color: var(--error-ink); font-size: 14px; font-weight: 700;
}
.state-view button {
  min-block-size: 44px; padding-inline: 16px; border: 0; border-radius: 8px;
  background: var(--action); color: var(--on-action); font: inherit; font-weight: 800; cursor: pointer;
}
.state-view button:hover { background: var(--action-hover); }
/* A year switch keeps what was on screen, dimmed and inert, until the new data lands. */
.data-region { position: relative; }
.data-region-body { display: grid; gap: 24px; align-content: start; transition: opacity 0.15s ease; }
.data-region-body[data-holding] { opacity: 0.5; pointer-events: none; }
.data-region-spinner {
  position: absolute; inset-block-start: 12px; inset-inline-end: 12px;
  inline-size: 28px; block-size: 28px; box-sizing: border-box;
  border: 3px solid var(--rule); border-top-color: var(--action); border-radius: 50%;
  background: var(--surface); box-shadow: 0 2px 8px rgba(17, 26, 54, 0.18);
  animation: data-region-spin 0.8s linear infinite;
}
@keyframes data-region-spin { to { transform: rotate(360deg); } }
`

/**
 * Every screen that can show the gate carries `gateCss`. Connexion has none and CGU has its own.
 */
export const shipsGateCss = (screen: ScreenName): boolean => !['signIn', 'terms'].includes(screen)

/** The CGU page: the page frame around the same card the gate draws inside a screen. */
export const cguCss = `
.cgu {
  display: grid; min-block-size: 100vh; place-items: center;
  padding-block: 2rem; padding-inline: 1.25rem; color: var(--ink);
}
.cgu .screen-skeleton { padding: 0; }
${gateCss}@media (min-width: 480px) {
  .cgu { padding-block: 3rem; }
}
@media (min-width: 900px) {
  .cgu { padding-inline: 3rem; }
}
`

/**
 * The frame every screen paints before its first read. The gate and the screen use the same
 * markup, so the server's first paint already reserves the heading, the year bar, the card and
 * the rows. Placeholders are opaque (`--disabled` and `--rule`), never a tint.
 */
export const screenFrameCss = `
.screen-loading, .screen-skeleton {
  inline-size: 100%; max-inline-size: var(--frame); margin-inline: auto;
  padding-block: 34px 52px; padding-inline: clamp(20px, 4.3vw, 56px);
  display: grid; gap: 24px; align-content: start;
}
.screen-loading-title, .screen-skeleton-header, .screen-skeleton-name {
  display: block; inline-size: min(20rem, 65%); block-size: 2.5rem;
  border-radius: 0.5rem; background: var(--disabled);
}
.screen-skeleton-title {
  margin: 0; font-size: 42px; font-weight: 800;
  line-height: 1.2; letter-spacing: -0.03em; color: var(--ink);
}
.screen-skeleton-title:lang(ar) { letter-spacing: 0; }
.screen-skeleton-bar, .screen-loading[data-skeleton="list"]::before,
.screen-loading[data-skeleton="detail"]::before {
  display: block; inline-size: min(100%, 18rem); block-size: 2.75rem;
  border-radius: 8px; background: var(--disabled);
}
.screen-loading[data-skeleton="list"]::before,
.screen-loading[data-skeleton="detail"]::before { content: ""; }
.screen-loading-rows, .screen-skeleton-rows {
  display: grid; margin: 0; padding: 0; list-style: none; overflow: hidden;
  border: 1px solid var(--rule); border-radius: 12px; background: var(--surface);
}
.screen-loading-rows > li + li, .screen-skeleton-row + .screen-skeleton-row { border-block-start: 1px solid var(--rule); }
.screen-loading-rows > li, .screen-skeleton-row {
  display: block; min-block-size: 4.5rem;
  background:
    linear-gradient(var(--rule) 0 0) 1rem 1.15rem / 8rem 0.65rem no-repeat,
    linear-gradient(var(--rule) 0 0) 1rem 2.1rem / 14rem 0.9rem no-repeat;
}
.screen-skeleton-detail { display: grid; grid-template-columns: 1fr; gap: 1rem; }
.screen-skeleton-detail > span, .screen-skeleton-panel {
  display: block; min-block-size: 9rem; border-radius: 12px; background: var(--disabled);
}
@media (min-width: 640px) {
  .screen-skeleton-detail { grid-template-columns: 1fr 1fr; }
}
.screen-skeleton[data-skeleton="stack"] { max-inline-size: 40rem; }
.screen-skeleton[data-skeleton="home"] { gap: 32px; max-inline-size: none; padding: 0; }
.screen-skeleton-home { display: grid; justify-items: start; gap: 16px; }
.screen-skeleton-year { display: block; inline-size: 8rem; block-size: 2.75rem; border-radius: 8px; background: var(--disabled); }
.screen-skeleton[data-skeleton="home"] > :where(.screen-skeleton-identity, .screen-skeleton-rows) {
  max-inline-size: var(--row-measure);
}
.screen-skeleton-identity {
  display: grid; justify-items: start; gap: 10px; padding: 22px 24px;
  border-radius: 14px; background: var(--locator);
}
.screen-skeleton-name-line { display: block; inline-size: min(16rem, 70%); block-size: 2.25rem; border-radius: 8px; background: var(--disabled); }
.screen-skeleton-line { display: block; inline-size: min(12rem, 55%); block-size: 1rem; border-radius: 6px; background: var(--disabled); }
.screen-skeleton-card, .screen-loading-card {
  display: block; inline-size: 100%; aspect-ratio: ${tokens.studentCard.aspectRatio};
  border-radius: 1.1rem; background: var(--disabled);
}
@media (max-width: 670px) {
  .screen-skeleton[data-skeleton="home"] { gap: 25px; }
  .screen-skeleton-title { font-size: 34px; }
  .screen-skeleton-identity { padding: 16px; }
}
`

/** The module colour key's dot before a module's name, for one screen; the row sets its fill. */
const moduleDotCss = (scope: string): string =>
  `${scope} [data-dot] { display: inline-block; inline-size: 10px; block-size: 10px; margin: 0; margin-inline-end: 8px; border-radius: 50%; }`

/**
 * The shared layer of every record screen, in the reading room Accueil set: the page frame and
 * heading voice, a list as one ruled surface with its rows divided by the rule, a time and a room
 * on the locator strip, the year bar and its gates, the notices and states. It is one block
 * because the screens reuse the same primitives, and it ships from the shell so a screen never
 * has to remember it. Amber stays with the next exam on Accueil; no record row reads it.
 */
const recordScreens =
  ':where(.profil, .timetable, .exam-schedule, .notes, .releve, .quitus, .transport, .hebergement, .situation-administrative, .enrollments)'
/** The fiche keeps its own frame and body rules, but its chrome is the record screens' chrome. */
const recordChrome =
  ':where(.profil, .timetable, .exam-schedule, .notes, .releve, .quitus, .transport, .hebergement, .situation-administrative, .enrollments, .grade-detail)'

/** Accueil, Connexion, CGU and Cartes carry their own sheets, off the record layer. */
export const shipsAcademicCss = (screen: ScreenName): boolean =>
  !['home', 'signIn', 'terms', 'cards'].includes(screen)

export const academicCss = `
${recordScreens} {
  display: grid; gap: 24px; align-content: start;
  max-inline-size: var(--frame); margin-inline: auto;
  padding-block: 34px 52px; padding-inline: clamp(20px, 4.3vw, 56px);
  color: var(--ink); font-variant-numeric: tabular-nums;
}
${recordChrome} > h1 {
  margin: 0; font-size: 42px; font-weight: 800; line-height: 1.2;
  letter-spacing: -0.03em; text-wrap: balance;
}
${recordChrome} > h1:lang(ar) { letter-spacing: 0; }
/* One content width for every list screen: the year bar and the data share the measure. */
${recordChrome} > .data-region { max-inline-size: var(--row-measure); }
${recordScreens} section { display: grid; gap: 12px; }
${recordScreens} h2 { margin: 0; font-size: 25px; font-weight: 800; line-height: 1.2; }
${recordScreens} h3 { margin: 0; font-size: 18px; font-weight: 800; line-height: 1.25; }
${recordScreens} p { margin: 0; }
${recordScreens} a { color: var(--action); font-weight: 800; }
${recordScreens} :is(ul, ol) {
  display: grid; margin: 0; padding: 0; list-style: none; overflow: hidden;
  border: 1px solid var(--rule); border-radius: 12px; background: var(--surface);
}
${recordScreens} :is(ul, ol) > li { min-inline-size: 0; padding: 14px 18px; }
${recordScreens} :is(ul, ol) > li + li { border-block-start: 1px solid var(--rule); }
/* A list inside a row is more rows of the same surface, never a card in a card. */
${recordScreens} li :is(ul, ol) {
  margin-block-start: 10px; border: 0; border-block-start: 1px solid var(--rule);
  border-radius: 0; background: none;
}
${recordScreens} li li { padding-block: 10px; padding-inline: 16px 0; }
${recordScreens} dl {
  /* Each pair's cells share one top edge, so the rule between pairs runs unbroken. */
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); margin: 0;
  /* A record is a document: its label/value rows stop at a readable line. */
  max-inline-size: var(--row-measure);
}
${recordScreens} :is(dt, dd) { padding-block: 6px; }
${recordScreens} dt:not(:first-of-type), ${recordScreens} dt:not(:first-of-type) + dd {
  border-block-start: 1px solid var(--rule);
}
${recordScreens} dt { color: var(--secondary); font-size: 14px; font-weight: 700; }
${recordScreens} dd { margin: 0; min-inline-size: 0; padding-inline-start: 16px; font-weight: 800; text-align: end; overflow-wrap: anywhere; }
${recordScreens} label { margin-inline-end: 8px; font-size: 14px; font-weight: 800; }
${recordChrome} select {
  justify-self: start; min-inline-size: 12rem; max-inline-size: 100%; min-block-size: 44px; padding-inline: 14px;
  border: 1px solid var(--control-border); border-radius: 8px; background: var(--surface);
  color: var(--ink); font: inherit; font-size: 15px; font-weight: 700; cursor: pointer;
}
/* A year or period picker: the native select, its arrow replaced by the year picker's chevron. */
.picker { position: relative; display: inline-flex; justify-self: start; min-inline-size: 0; max-inline-size: 100%; }
.picker > select {
  appearance: none; min-inline-size: min(12rem, 100%); padding-inline: 14px 40px; text-overflow: ellipsis;
}
.picker > select:hover { background: var(--selection); }
.picker > svg {
  position: absolute; inset-inline-end: 14px; inset-block-start: calc(50% - 4px);
  color: var(--ink); pointer-events: none;
}
${recordScreens} button {
  justify-self: start; min-block-size: 44px; padding-inline: 16px;
  border: 0; border-radius: 8px; background: var(--action); color: var(--on-action);
  font: inherit; font-weight: 800; cursor: pointer;
}
${recordScreens} button:hover { background: var(--action-hover); }
${recordScreens} button:disabled { background: var(--disabled); color: var(--secondary); cursor: not-allowed; }
/* One filled primary per screen; any other action is a secondary button with its own edge. */
${recordScreens} button[data-secondary] {
  background: var(--surface); color: var(--locator-ink); box-shadow: inset 0 0 0 1px var(--control-border);
}
${recordScreens} button[data-secondary]:hover { background: var(--selection); }
/* A view toggle is a segmented control: one frame, the pressed segment filled, never a row of buttons. */
${recordScreens} [role="group"] {
  display: inline-flex; justify-self: start; gap: 2px; padding: 3px;
  border: 1px solid var(--rule); border-radius: 12px; background: var(--surface);
}
${recordScreens} [role="group"] button {
  min-block-size: 44px; padding-inline: 18px; border-radius: 8px;
  background: none; color: var(--locator-ink);
}
${recordScreens} [role="group"] button:hover { background: var(--selection); }
${recordScreens} [role="group"] button[aria-pressed="true"] { background: var(--action); color: var(--on-action); }
.toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
/* The cached copy is a fact about the page, set on the locator like a room. */
${recordChrome} > [role="status"] {
  justify-self: start; padding-block: 4px; padding-inline: 10px; border-radius: 5px;
  background: var(--locator); color: var(--locator-ink); font-size: 14px; font-weight: 700;
}
${recordChrome} [role="alert"] {
  margin: 0; padding: 11px 13px; border: 1px solid var(--error-rule); border-radius: 8px;
  background: var(--error); color: var(--error-ink); font-size: 14px; font-weight: 700;
}
${recordChrome}[data-state="empty"] > p:not([role]), ${recordChrome} :is(section, p)[data-gate] {
  max-inline-size: var(--row-measure); padding-block: 18px; padding-inline: 20px;
  border: 1px solid var(--rule); border-radius: 12px; background: var(--surface); font-weight: 700;
}
${recordChrome} :is(section, p)[data-gate] a { color: var(--action); font-weight: 800; }
${recordChrome} :is(section, p)[data-gate] button { margin-block-start: 8px; }
${recordChrome} [data-fixed-period] {
  display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px;
  color: var(--secondary); font-size: 14px; font-weight: 700;
}
${recordChrome} [data-fixed-period] bdi { color: var(--ink); font-size: 16px; font-weight: 800; }
/* The frame already carries the gutter: a skeleton inside it must not add a second one. */
${recordChrome} > .screen-loading,
${recordChrome} > .screen-skeleton { padding: 0; }
${recordChrome} > [role="alert"] + button {
  justify-self: start; min-block-size: 44px; padding-inline: 16px;
  border: 0; border-radius: 8px; background: var(--action); color: var(--on-action);
  font: inherit; font-weight: 800; cursor: pointer;
}
${recordChrome} > [role="alert"] + button:hover { background: var(--action-hover); }
/* One row per module: the name, the module's own average at the far edge, the two marks under it. */
.notes ul > li { padding: 0; }
.notes li > a {
  display: grid; grid-template-columns: minmax(0, 1fr) max-content 20px; align-items: center; gap: 4px 12px;
  padding-block: 10px; padding-inline: 16px 12px; color: var(--ink); text-decoration: none; outline-offset: -3px;
}
.notes li > a:hover [data-name] { text-decoration: underline; }
.notes li svg.direction-arrow { grid-column: 3; grid-row: 1 / span 2; color: var(--action); }
.notes [data-name] { grid-column: 1; font-size: 15px; font-weight: 800; line-height: 1.35; }
.notes [data-average] { grid-column: 2; grid-row: 1; justify-self: end; text-align: end; }
.notes [data-average] [data-result] { font-size: 25px; font-weight: 800; line-height: 1.1; font-variant-numeric: tabular-nums; }
${moduleDotCss('.notes')}
.notes [data-marks] { grid-column: 1 / span 2; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.notes [data-mark] { display: flex; flex-wrap: wrap; align-content: start; align-items: baseline; column-gap: 10px; }
/* The "Examen" and "Contrôle continu" names sit once above the list, on the columns they head,
   and stay there while the list scrolls. */
.notes li.notes-columns {
  position: sticky; inset-block-start: 0; z-index: 1;
  display: grid; grid-template-columns: minmax(0, 1fr) max-content 20px; gap: 4px 12px;
  padding-block: 8px; padding-inline: 16px 12px; background: var(--ground);
}
.notes-columns [data-marks] { grid-column: 1; }
.notes-columns [data-marks] > span { color: var(--secondary); font-size: 12px; font-weight: 700; line-height: 1.4; }
.notes-average { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; color: var(--secondary); font-size: 14px; font-weight: 700; }
/* The answer the screen exists for, at display size, not a caption. */
.notes-average [data-result] { color: var(--ink); font-size: clamp(2rem, 6vw, 2.625rem); font-weight: 800; line-height: 1; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; transition: color 200ms ease-out; }
.notes [data-mark] bdi { font-size: 18px; font-weight: 800; line-height: 1.4; }
.notes [data-quiet] { color: var(--secondary); font-size: 14px; font-weight: 600; line-height: 1.8; }
/* A time and a room share one row, as on the Accueil strip: the time on its band at the
   reading edge, the subject beside it, the room on its chip at the far edge. */
.exam-schedule li {
  display: grid; grid-template-columns: 6.5rem minmax(0, 1fr) max-content;
  align-items: center; column-gap: 16px; padding-block: 12px; padding-inline: 0 14px;
}
.exam-schedule li > * { grid-column: 2; color: var(--secondary); font-size: 14px; }
.exam-schedule li > span:first-child { color: var(--ink); font-size: 16px; font-weight: 800; }
.exam-schedule li > span:has(> bdi[dir]) {
  grid-column: 1; grid-row: 1 / span 3; align-self: stretch; display: flex; align-items: center;
  margin-block: -12px; padding-inline: 14px 6px;
  background: var(--locator); color: var(--locator-ink); font-size: 16px; font-weight: 800;
}
.exam-schedule li > span:has(> bdi:not([dir])) {
  grid-column: 3; grid-row: 1 / span 3; padding-block: 5px; padding-inline: 10px; border-radius: 5px;
  background: var(--locator); color: var(--locator-ink); font-size: 15px; font-weight: 800;
}
.exam-schedule h2 { font-size: 20px; }
.exam-schedule [data-view="dates"] { display: grid; gap: 24px; }
${moduleDotCss('.exam-schedule')}
.exam-schedule [data-exam-period] h3 { color: var(--secondary); font-size: 14px; }
.quitus [data-print="discharge"] { display: grid; gap: 24px; max-inline-size: var(--row-measure); }
.quitus li { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 4px 16px; }
.quitus li > p:first-child { font-weight: 700; }
/* Only a level that is not cleared says its status, as a word on a chip, never colour alone. */
.quitus [data-chip] {
  padding-block: 2px; padding-inline: 10px; border-radius: 5px;
  background: var(--disabled); color: var(--secondary); font-size: 14px; font-weight: 800;
}
.quitus li[data-status="blocked"] [data-chip] { background: var(--error); color: var(--error-ink); }
.quitus [data-reason] { grid-column: 1 / -1; color: var(--secondary); font-size: 14px; }
.quitus [data-reason] bdi { color: var(--error-ink); font-weight: 700; }
.transport > div { display: grid; gap: 16px; }
.transport section, .profil > section {
  max-inline-size: var(--row-measure); padding: 20px;
  border: 1px solid var(--rule); border-radius: 12px; background: var(--surface);
}
.transport h2 { font-size: 18px; }
.transport figure { display: grid; gap: 8px; margin: 0; }
.transport figcaption { color: var(--secondary); font-size: 14px; font-weight: 700; }
.transport figure > bdi { font-size: 12px; font-weight: 600; overflow-wrap: anywhere; }
.transport figure > img { display: block; inline-size: 7rem; block-size: auto; padding: 0.5rem; border-radius: 4px; background: var(--paper); }
.hebergement ul, .situation-administrative ul, .enrollments ol { max-inline-size: var(--row-measure); }
.hebergement li dd:first-of-type { color: var(--locator-ink); }
.situation-administrative ul > li { padding: 0; }
/* #61: each section is a row that opens, its caret at the inline end in either direction. */
.situation-administrative li > button {
  display: flex; justify-content: space-between; align-items: center; gap: 12px;
  inline-size: 100%; min-block-size: 56px; padding-inline: 18px; border-radius: 0;
  background: none; color: var(--ink); text-align: start; outline-offset: -3px;
}
.situation-administrative li > button:hover { background: var(--selection); }
.situation-administrative li > button[aria-expanded="true"] { background: var(--locator); color: var(--locator-ink); }
.situation-caret { transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1); }
[aria-expanded="true"] .situation-caret { transform: rotate(180deg); }
.situation-administrative [data-segment] { display: grid; gap: 8px; padding-block: 14px 18px; padding-inline: 18px; }
.enrollments ol > li { display: grid; gap: 4px; }
.enrollments ol > li[aria-current="true"] { background: var(--selection); }
.enrollments li > p:first-child { font-size: 18px; font-weight: 800; }
.enrollments li > p + p { color: var(--secondary); font-size: 14px; }
.profil > section h2 { margin-block-end: 8px; }
/* Two-factor is a row of its own: the way in at the start, whether it is on at the far edge. */
.profil .profil-twofactor {
  display: flex; align-items: center; justify-content: space-between; gap: 12px; min-block-size: 56px;
  max-inline-size: var(--row-measure); padding-inline: 18px;
  border: 1px solid var(--rule); border-radius: 12px; background: var(--surface);
}
.profil-twofactor a { display: inline-flex; align-items: center; min-block-size: 44px; }
.profil-twofactor [data-two-factor] {
  flex: none; padding-block: 2px; padding-inline: 10px; border-radius: 5px;
  background: var(--disabled); color: var(--secondary); font-size: 14px; font-weight: 800;
}
.profil-twofactor [data-two-factor="on"] { background: var(--locator); color: var(--locator-ink); }
.profil [data-initials] {
  display: grid; inline-size: 5rem; block-size: 5rem; place-items: center;
  border-radius: 50%; background: var(--locator); color: var(--locator-ink);
  font-size: 25px; font-weight: 800;
}
.profil section img { inline-size: 5rem; block-size: 5rem; border-radius: 50%; object-fit: cover; }
.profil [role="alertdialog"] button:nth-of-type(2) {
  padding-inline: 8px; background: transparent; color: var(--action); text-decoration: underline;
}
@media (min-width: 480px) {
  .profil > section {
    grid-template-columns: 5rem minmax(0, 1fr); column-gap: 20px; align-items: start;
  }
  .profil > section h2 { grid-column: 1 / -1; }
  .profil > section [data-initials],
  .profil > section img { grid-column: 1; grid-row: 2 / span 3; }
  .profil > section p,
  .profil > section dl { grid-column: 2; }
}
@media (min-width: 640px) {
  .notes li > a, .notes li.notes-columns { grid-template-columns: minmax(0, 1fr) 20rem 20px; column-gap: 20px; }
  .notes-columns [data-marks] { grid-column: 2; }
  .notes [data-marks] { grid-column: 2; }
  .notes li svg { grid-column: 3; grid-row: 1; }
  .enrollments ol > li { grid-template-columns: minmax(0, 1fr) auto; column-gap: 16px; }
  .enrollments ol > li > p { grid-column: 1; }
  .enrollments ol > li > button { grid-column: 2; grid-row: 1 / span 3; align-self: center; }
}
@media (max-width: 670px) {
  ${recordChrome} > h1 { font-size: 34px; }
  ${recordScreens} h2 { font-size: 23px; }
  .exam-schedule li { grid-template-columns: 5.25rem minmax(0, 1fr) max-content; column-gap: 10px; padding-inline-end: 8px; }
  .exam-schedule li > span:has(> bdi[dir]) { padding-inline: 10px 4px; font-size: 15px; }
}
`
/** Relevé's own sheet: the summary and the period tables. The Relevé page alone injects it. */
export const releveCss = `
.releve [data-print] { display: grid; gap: 24px; max-inline-size: var(--row-measure); }
/* The answer first, on one ruled sheet: two figures to a row, an odd one out takes the row. */
.releve [data-summary] dl {
  display: flex; flex-wrap: wrap; gap: 1px; overflow: hidden;
  border: 1px solid var(--rule); border-radius: 12px; background: var(--rule);
}
.releve [data-summary] dl > div {
  flex: 1 1 40%; min-inline-size: 0; padding-block: 10px; padding-inline: 14px; background: var(--surface);
}
.releve [data-summary] :is(dt, dd) { padding: 0; border: 0; text-align: start; }
.releve [data-summary] [data-figure] { font-size: 16px; }
.releve [data-summary] [data-figure] [data-result] { font-size: 34px; line-height: 1.25; }
.releve [data-summary] [data-annual] [data-result] { font-size: 44px; }
.releve [data-summary] [data-decision] dd { font-size: 25px; line-height: 1.3; }
.releve [data-summary] [data-credits] { color: var(--secondary); font-size: 13px; font-weight: 600; }
.releve [data-period] { display: grid; gap: 8px; }
.releve h3 { color: var(--locator-ink); font-size: 18px; }
.releve h3 > span { color: var(--secondary); font-size: 14px; font-weight: 700; }
.releve table {
  inline-size: 100%; border-collapse: separate; border-spacing: 0; overflow: hidden;
  border: 1px solid var(--rule); border-radius: 12px; background: var(--surface);
  font-size: 14px; line-height: 1.35;
}
.releve :is(th, td) { padding-block: 7px; padding-inline: 5px; text-align: end; vertical-align: baseline; }
.releve tr > :first-child { padding-inline-start: 12px; text-align: start; }
.releve tr > :last-child { padding-inline-end: 12px; }
.releve thead th { color: var(--secondary); font-size: 12px; font-weight: 700; white-space: nowrap; }
/* The figure columns shrink to their headers and figures; the module name takes the rest, so the
   columns line up from one period's table to the next. */
.releve thead th + th { inline-size: 1%; }
.releve abbr { text-decoration: none; }
.releve tbody tr > * { border-block-start: 1px solid var(--rule); }
.releve tbody th { font-weight: 600; overflow-wrap: anywhere; }
.releve td { font-weight: 800; white-space: nowrap; }
/* The UE's own line, a shade back from its modules; pass and fail stay AA on the ground. */
.releve [data-subtotal] > * { background: var(--ground); color: var(--locator-ink); font-weight: 800; }
.releve [data-subtotal] th > span { color: var(--secondary); font-weight: 600; }
.releve-actions { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-block-start: 1.25rem; }
.releve-simulator {
  margin-block-start: 1.5rem; padding: 1.25rem; border: 1px solid var(--rule);
  border-radius: 12px; background: var(--surface); display: grid; gap: 1rem;
}
.releve-simulator-header { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.75rem; align-items: flex-start; }
.releve-simulator-header h2 { margin: 0; font-size: 1.125rem; }
.releve-simulator-header p { margin: 0.25rem 0 0; font-size: 0.875rem; color: var(--secondary); }
.releve-simulator-actions { display: flex; gap: 0.5rem; }
.releve-simulator-actions button {
  min-block-size: 40px; padding: 0.35rem 0.85rem; border: 1px solid var(--rule); border-radius: 8px;
  background: var(--ground); color: var(--ink); font: inherit; font-weight: 700; cursor: pointer;
}
.releve-simulator-actions button:disabled { opacity: 0.5; cursor: not-allowed; }
.releve-simulator-summary { display: flex; flex-wrap: wrap; gap: 1rem; margin: 0; }
.releve-simulator-summary > div { padding: 0.75rem 1rem; border: 1px solid var(--rule); border-radius: 8px; background: var(--ground); }
.releve-simulator-summary dt { font-size: 0.875rem; color: var(--secondary); font-weight: 700; }
.releve-simulator-summary dd { margin: 0.25rem 0 0; }
.releve-simulator-unit { border-block-start: 1px solid var(--rule); padding-block-start: 0.75rem; display: grid; gap: 0.5rem; }
.releve-simulator-unit-head { display: flex; justify-content: space-between; gap: 0.75rem; font-size: 0.9375rem; }
.releve-simulator-unit ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.5rem; }
.releve-simulator-unit li { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; }
.releve-simulator-unit input {
  inline-size: 5.5rem; min-block-size: 40px; padding: 0.25rem 0.5rem;
  border: 1px solid var(--control-border); border-radius: 6px;
  background: var(--ground); color: var(--ink); font: inherit; font-variant-numeric: tabular-nums;
}
/* Paper is white whatever the system theme, so the printout reads the light palette. A long
   transcript breaks between rows, and a table carried over repeats its column headers. */
@media print {
  :root:root { color-scheme: light; ${vars(themes.light)} }
  .releve [data-periods] { break-inside: auto; page-break-inside: auto; }
  .releve h3 { break-after: avoid; page-break-after: avoid; }
  .releve table { overflow: visible; }
  .releve tr { break-inside: avoid; page-break-inside: avoid; }
}
`

/**
 * A timetable row (`SessionLine`): the time on one line on the locator band, the module by its
 * colour dot, the room on its chip. It carries its whole layout, so any screen that lists classes
 * ships this block with the row.
 */
export const sessionRowCss = `
.session-row {
  display: grid; grid-template-columns: 7.25rem minmax(0, 1fr) max-content;
  align-items: center; column-gap: 16px; padding-block: 12px; padding-inline: 0 14px;
}
/* The class in progress: its row takes the locator tint and its time band the enamel. */
.session-row[aria-current="time"] { background: var(--locator); }
.session-time {
  grid-column: 1; grid-row: 1; align-self: stretch;
  display: grid; grid-auto-flow: column; justify-content: center; align-content: center; align-items: baseline;
  margin-block: -12px; padding-block: 12px; padding-inline: 6px;
  background: var(--locator); color: var(--locator-ink); font-size: 16px; overflow-wrap: anywhere;
}
.session-time[data-clock] { white-space: nowrap; }
.session-row[aria-current="time"] .session-time { background: var(--action); color: var(--on-action); }
.session-time strong { font-weight: 800; }
.session-time span { font-size: 14px; font-weight: 400; }
.session-info { grid-column: 2; grid-row: 1; display: grid; justify-items: start; gap: 2px; min-inline-size: 0; }
.session-module { color: var(--ink); font-size: 16px; font-weight: 800; overflow-wrap: anywhere; }
${moduleDotCss('.session-module')}
.session-kind { color: var(--secondary); font-size: 14px; }
.session-day { color: var(--locator-ink); font-size: 14px; font-weight: 800; }
.session-day::first-letter { text-transform: uppercase; }
.session-status {
  padding-inline: 8px; border-radius: 5px; background: var(--locator); color: var(--locator-ink);
  font-size: 12px; font-weight: 800;
}
.session-status[data-status="now"] { background: var(--action); color: var(--on-action); }
.session-room {
  grid-column: 3; grid-row: 1; padding-block: 5px; padding-inline: 10px; border-radius: 5px;
  background: var(--locator); color: var(--locator-ink); font-size: 15px; font-weight: 800;
}
/* A bare code takes the room's word ahead of it: one space between the word and the code. */
.session-room span + bdi { margin-inline-start: 0.35em; }
.session-row[aria-current="time"] .session-room { background: var(--surface); }
/* A phone keeps the room's chip on the module's line, at the far edge, and gives the weekday,
   the status and the kind the whole width: the info's lines become the row's own grid rows. */
@media (max-width: 670px) {
  .session-row { grid-template-columns: 7rem minmax(0, 1fr) max-content; gap: 2px 10px; padding-inline-end: 8px; }
  .session-time { grid-row: 1 / span 4; padding-inline: 4px; }
  .session-info { display: contents; }
  .session-info > * { grid-column: 2 / span 2; justify-self: start; }
  .session-day { grid-row: 1; }
  .session-status { grid-row: 2; }
  .session-info > .session-module { grid-column: 2; grid-row: 3; }
  .session-kind { grid-row: 4; }
  .session-room { grid-column: 3; grid-row: 3; padding-inline: 8px; }
}
`

/** Emploi du temps: its day tabs, its day panel and its rows. */
export const timetableCss = `${sessionRowCss}
.timetable [data-view="day"] { display: grid; gap: 16px; }
.timetable :is([data-view="day"], [data-view="list"]) { max-inline-size: var(--row-measure); }
.timetable [role="tablist"] {
  display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 2px; padding: 3px;
  border: 1px solid var(--rule); border-radius: 12px; background: var(--surface);
}
.timetable [role="tab"] {
  justify-self: stretch; min-inline-size: 0; min-block-size: 48px; padding: 0;
  background: none; color: var(--ink); font-size: 14px; font-weight: 800; text-transform: capitalize;
}
.timetable [role="tab"]:hover { background: var(--selection); }
.timetable [role="tab"][data-empty] { color: var(--secondary); font-weight: 600; }
.timetable [role="tab"][aria-selected="true"] { background: var(--action); color: var(--on-action); }
/* Today stays underlined while another day is open. */
.timetable [role="tab"][aria-current="date"] {
  text-decoration: underline; text-decoration-thickness: 3px; text-underline-offset: 7px;
}
.timetable [role="tabpanel"] { display: grid; gap: 12px; }
.timetable h2 { font-size: 20px; }
.timetable h2::first-letter { text-transform: uppercase; }
.timetable [role="tabpanel"] > p {
  padding-block: 18px; padding-inline: 20px; border: 1px solid var(--rule); border-radius: 12px;
  background: var(--surface); color: var(--secondary); font-weight: 700;
}
@media (max-width: 670px) {
  /* Seven 44px tabs fit a 360px screen only with no gap between them. */
  .timetable [role="tablist"] { gap: 0; padding: 2px; }
  .timetable [role="tab"] { font-size: 13px; }
  /* Arabic names a weekday in full, so seven of them need the smaller, lighter setting. */
  .timetable [role="tab"]:lang(ar) { font-size: 12px; font-weight: 700; }
  .timetable [role="tab"]:lang(ar)[data-empty] { font-weight: 400; }
}
`

/**
 * The printed MESRS cards, the Student card and the Transport card. A card is a printed object,
 * so it keeps its own colours in both themes and reads no theme token. Every size is a share of
 * the card's own width, with a 9px floor under any text.
 */
export const printCardCss = `
.print-card {
  color-scheme: light;
  --ink: #1c1917;
  --muted: #44403c;
  position: relative;
  display: block;
  width: 100%;
  aspect-ratio: ${tokens.studentCard.aspectRatio};
  margin: 0;
  overflow: hidden;
  border-radius: 1.1rem;
  background: #fdfcfb url('/card-ground.svg') 0 0 / 100% 100% no-repeat;
  box-shadow: 0 24px 44px -18px rgba(7, 63, 37, 0.55), 0 0 0 1px rgba(0, 0, 0, 0.1);
  container-type: inline-size;
  color: var(--ink);
  font-family: 'Cairo', system-ui, sans-serif;
  line-height: 1.3;
}
.print-card-head {
  position: absolute;
  inset-block-start: 3.4%;
  inset-inline: 20%;
  text-align: center;
  font-size: max(9px, 2.5cqw);
  font-weight: 600;
  color: var(--muted);
}
.print-card-head p { margin: 0; }
.print-card-logo {
  position: absolute;
  inset-block-start: 3%;
  inset-inline-start: 3.5%;
  width: 16%;
  aspect-ratio: 1;
  object-fit: contain;
}
.print-card-title {
  position: absolute;
  inset-block-start: 15.5%;
  inset-inline: 20%;
  margin: 0;
  text-align: center;
  font-size: max(15px, 5.1cqw);
  font-weight: 800;
  line-height: 1.2;
}
.print-card-photo {
  position: absolute;
  inset-block-start: 30%;
  inset-inline-start: 3.5%;
  width: 20%;
  aspect-ratio: 3 / 4;
  overflow: hidden;
  border-radius: 0.375rem;
  background: #e7e5e4;
  box-shadow: 0 4px 6px rgba(0, 0, 0, 0.15), 0 0 0 1px rgba(0, 0, 0, 0.1);
}
.print-card-photo img { display: block; width: 100%; height: 100%; object-fit: cover; }
.print-card-no-photo { display: grid; place-items: center; }
.print-card-qr {
  position: absolute;
  inset-block-start: 30%;
  inset-inline-end: 4.5%;
  width: 16.5%;
  padding: 0.8%;
  border-radius: 0.125rem;
  background: #fff;
}
.print-card-qr svg, .print-card-qr img { display: block; width: 100%; height: auto; }
.print-card-qr-pending { aspect-ratio: 1; }
.print-card-no-qr {
  position: absolute;
  inset-block-start: 30%;
  inset-inline-end: 4.5%;
  width: 16.5%;
  margin: 0;
  font-size: max(9px, 2.5cqw);
  color: var(--muted);
}
.print-card-fields {
  position: absolute;
  inset-block-start: 30%;
  inset-inline-start: 26%;
  inset-inline-end: 24%;
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  column-gap: 2.2cqw;
  row-gap: 1.6cqw;
  margin: 0;
  font-size: max(9px, 2.6cqw);
}
.print-card-row { display: contents; }
.print-card-row dt { font-weight: 600; color: var(--muted); white-space: nowrap; }
.print-card-row dd {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  column-gap: 1.2cqw;
  margin: 0;
  min-inline-size: 0;
  font-weight: 800;
}
.print-card-latin { text-transform: uppercase; letter-spacing: 0.02em; }
.print-card-foot {
  position: absolute;
  inset-block-end: 3.2%;
  inset-inline: 4%;
  display: flex;
  align-items: baseline;
  gap: 4cqw;
  margin: 0;
  font-size: max(9.5px, 2.9cqw);
  font-weight: 800;
}
.print-card-year { display: inline-flex; align-items: baseline; gap: 1.2cqw; }
.print-card-number { letter-spacing: 0.08em; }
`

/** The grouped rows of screens Accueil lists after its own sections: a locator band over ruled links. */
const serviceGroupsCss = `
.service-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(18rem, 1fr)); align-items: start; gap: 18px; }
.service-group ul { margin: 0; padding: 0; list-style: none; }
.service-group { min-inline-size: 0; border-block-start: 2px solid var(--action); }
/* A group of one row carries no heading, so it stands as its own block rather than reading as
   another row of the group above it. */
.service-group[data-single] { border-block-start: 0; margin-block-start: 20px; }
.service-group[data-single] a { border: 1px solid var(--rule); border-radius: 10px; background: var(--surface); }
.service-group :is(h2, h3) { padding: 11px 13px; background: var(--locator); color: var(--locator-ink); font-size: 16px; }
.service-group a {
  display: flex; align-items: center; gap: 9px; min-block-size: 48px; padding: 7px 10px;
  border-block-end: 1px solid var(--rule); color: var(--ink);
  font-size: 15px; font-weight: 700; text-decoration: none;
}
.service-group a:hover { background: var(--surface); }
.service-group svg { inline-size: 19px; block-size: 19px; color: var(--locator-ink); }
.service-group .direction-arrow { margin-inline-start: auto; }
`

/**
 * Accueil: the heading and the year, then today as one sheet — the frank line with who this is,
 * today's classes as time-and-room locator strips with the class in progress named, the next exam
 * (the only amber on the app) — then the announcements and the service directory.
 */
export const accueilCss = `${sessionRowCss}
.home-layout {
  display: grid; gap: 32px; max-inline-size: var(--frame); margin-inline: auto;
  padding: 34px clamp(20px, 4.3vw, 56px) 52px;
}
.home-layout.home-services { padding-block-start: 0; }
.home-layout:not(.home-services):has(+ .home-services) { padding-block-end: 32px; }
.home-heading { display: grid; justify-items: start; gap: 14px; }
.home-heading h1 { font-size: 42px; font-weight: 800; letter-spacing: -0.03em; }
.home-heading h1:lang(ar) { letter-spacing: 0; }
${serviceGroupsCss}
.accueil-year-placeholder { display: inline-block; inline-size: 8rem; block-size: 44px; border-radius: 8px; background: var(--disabled); }
/* Today is one sheet: who this is, the classes on the clock, then the next exam, ruled together. */
.home-layout > .today {
  max-inline-size: var(--row-measure); inline-size: 100%;
  border: 1px solid var(--rule); border-radius: 14px; background: var(--surface); overflow: hidden;
}
${moduleDotCss('.home-layout')}
.today-who {
  display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 14px;
  padding: 18px 22px; border-block-end: 1px solid var(--rule);
}
.today-name { margin: 0; font-size: 25px; font-weight: 800; letter-spacing: -0.02em; }
.today-name:lang(ar) { letter-spacing: 0; }
.today-where { display: flex; flex-wrap: wrap; gap: 2px 12px; color: var(--secondary); font-size: 14px; font-weight: 600; }
.today-cards {
  display: inline-flex; align-items: center; gap: 7px; min-block-size: 44px; margin-inline-start: auto;
  color: var(--action); font-size: 15px; font-weight: 800; text-decoration: none; white-space: nowrap;
}
.today-cards:hover span { text-decoration: underline; }
.today > .classes, .today > .exam { padding: 16px 22px 18px; }
.today > .exam { border-block-start: 1px solid var(--rule); background: var(--exam); }
.today > .exam h2 { margin-block-end: 10px; color: var(--exam-ink); }
.today .class-list { margin: 0 -22px -18px; border: 0; border-radius: 0; background: transparent; }
.today .class-list .session-row { padding-inline: 22px 22px; padding-block: 11px; }
.today .session-row + .session-row { border-block-start: 1px solid var(--rule); }
.today .session-row .session-time { margin-block: -11px; padding-block: 11px; }
.identity-placeholder { display: block; block-size: 11.25rem; border-radius: 14px; background: var(--disabled); }
.section-heading {
  display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between;
  gap: 5px 14px; margin-block-end: 12px;
}
.section-heading h2 { margin: 0; font-size: 15px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; }
.section-heading h2:lang(ar) { letter-spacing: 0; }
.section-heading p { display: flex; align-items: center; gap: 8px; margin: 0; color: var(--secondary); font-size: 14px; }
.section-heading svg { inline-size: 17px; block-size: 17px; }
.home-layout > section:not(.today) h2 { font-size: 25px; font-weight: 800; }
.class-list { display: grid; }
.exam h2 { margin-block-end: 12px; }
.exam-panel { display: grid; gap: 14px; }
.exam-info { display: grid; gap: 3px; }
.exam-info strong { color: var(--ink); font-size: 18px; font-weight: 800; }
.exam-info p { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 14px; }
.exam-info svg { inline-size: 17px; block-size: 17px; }
.countdown { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; font-size: 14px; font-weight: 700; }
.countdown-units { display: flex; gap: 5px; }
.countdown-units > div {
  display: grid; justify-items: center; min-inline-size: 60px; padding: 5px 8px; border-radius: 5px;
  background: var(--exam-accent); font-size: 12px; line-height: 1.2;
}
.countdown-units bdi { font-size: clamp(23px, 4vw, 30px); font-weight: 800; font-variant-numeric: tabular-nums; line-height: 1.1; }
.accueil-gate, .accueil-announcements {
  padding: 1rem 1.25rem; border: 1px solid var(--rule); border-radius: 12px; background: var(--surface);
}
.accueil-gate p { margin-block-end: 0.5rem; font-weight: 700; }
.accueil-gate a { color: var(--action); font-weight: 800; }
.home-layout > .accueil-announcements h2 { margin-block-end: 0.5rem; font-size: 25px; font-weight: 800; }
.accueil-announcements ul { display: grid; gap: 0.75rem; }
.accueil-announcements li { display: grid; gap: 2px; }
.accueil-announcements li strong { font-weight: 800; }
.accueil-announcements li span { color: var(--secondary); font-size: 15px; }
/* Motion, one authored moment: today's sheet settles once as it is laid down, in reading order,
   and the class in progress arrives already enamel. Nothing loops, nothing waits. */
@keyframes today-rise { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: none; } }
.today .session-row { animation: today-rise 280ms cubic-bezier(0.16, 1, 0.3, 1) both; }
.today .session-row:nth-child(2) { animation-delay: 45ms; }
.today .session-row:nth-child(3) { animation-delay: 90ms; }
.today .session-row:nth-child(n + 4) { animation-delay: 130ms; }
.today > .exam { animation: today-rise 300ms cubic-bezier(0.16, 1, 0.3, 1) 150ms both; }
.today .session-time { transition: background-color 200ms ease-out, color 200ms ease-out; }
/* Feedback: the row stays put and its arrow is what moves, so the pointer never loses its target. */
.service-group .direction-arrow { transition: transform 140ms ease-out; }
@media (hover: hover) {
  .service-group a:hover .direction-arrow { transform: translateX(3px); }
  [dir="rtl"] .service-group a:hover .direction-arrow { transform: scaleX(-1) translateX(3px); }
}
.accueil-announcements [role="alert"], .accueil-error p {
  padding: 11px 13px; border: 1px solid var(--error-rule); border-radius: 8px;
  background: var(--error); color: var(--error-ink); font-size: 14px; font-weight: 700;
}
.accueil-announcements button, .accueil-error button {
  margin-block-start: 0.5rem; min-block-size: 44px; padding: 0.375rem 1rem; border: 0; border-radius: 8px;
  background: var(--action); color: var(--on-action); font-weight: 800; cursor: pointer;
}
.accueil-announcement-placeholder { block-size: 2.5rem; border-radius: 8px; background: var(--disabled); }
/* The cached copy is a fact about the page: a locator chip under the title, never a panel. */
.accueil-offline {
  justify-self: start; padding: 4px 10px; border-radius: 5px;
  background: var(--locator); color: var(--locator-ink); font-size: 14px; font-weight: 700;
}
@media (max-width: 670px) {
  .home-layout { gap: 25px; padding-block-start: 24px; }
  .home-heading h1 { font-size: 34px; }
  .home-layout > section:not(.today) h2 { font-size: 23px; }
  .today-who { padding: 15px 16px; }
  .today-name { font-size: 23px; }
  .today > .classes, .today > .exam { padding: 14px 16px 16px; }
  .today .class-list { margin: 0 -16px -16px; }
  .today .class-list .session-row { padding-inline: 16px; }
  /* The phone gives the module the width the name needs: a narrower band, a tighter gap. */
  .today .session-row { grid-template-columns: 6.25rem minmax(0, 1fr) max-content; gap: 2px 8px; }
  .today .session-module { font-size: 15px; line-height: 1.3; }
  .exam-panel { gap: 12px; }
  .home-layout:not(.home-services):has(+ .home-services) { padding-block-end: 25px; }
  .service-grid { grid-template-columns: 1fr; gap: 16px; }
}
`

/** Cartes: stacked cards, the student card carrying the enrolment code. */
export const cartesCss = `
.cartes { min-block-size: 100vh; padding: 1.5rem 1.25rem 6rem; color: var(--ink); }
.cartes-inner { max-width: 40rem; margin-inline: auto; }
.cartes-title { margin: 0; font-size: 42px; line-height: 1.2; font-weight: 800; letter-spacing: -0.03em; }
.cartes-title:lang(ar) { letter-spacing: 0; }
@media (max-width: 670px) { .cartes-title { font-size: 34px; } }
.cartes-inner > .year-bar { margin-block-start: 24px; }
.cartes-stack { display: grid; gap: 1.5rem; margin-block-start: 2rem; }
.cartes .screen-loading, .cartes .screen-skeleton { padding: 1.5rem 0 0; }
.cartes-card { display: grid; gap: 0.75rem; }
.cartes-card h2 { margin: 0; font-size: 18px; line-height: 1.25; font-weight: 800; }
.cartes-panel { display: flex; align-items: center; gap: 1.25rem; padding: 1.25rem; border-radius: 14px; }
.cartes-panel[data-card="accommodation"] { background: var(--action); color: var(--on-action); }
.cartes-panel[data-card="setram"] { background: var(--locator); color: var(--locator-ink); }
.cartes-panel-qr { inline-size: 7rem; flex: none; padding: 0.5rem; border-radius: 4px; background: var(--paper); }
.cartes-panel-qr img { display: block; inline-size: 100%; block-size: auto; }
.cartes-panel-pending { display: block; aspect-ratio: 1; border-radius: 2px; background: var(--disabled); }
.cartes-panel-none {
  display: grid; min-block-size: 6rem; margin: 0; place-items: center; padding: 0.5rem;
  border: 1px dashed var(--control-border); border-radius: 4px; background: var(--locator); color: var(--locator-ink);
  font-size: 0.75rem; font-weight: 700; text-align: center;
}
.cartes-panel-body { min-inline-size: 0; }
.cartes-panel-body h2 { margin: 0; font-size: 18px; line-height: 1.25; font-weight: 800; }
.cartes-panel-detail { margin: 0.25rem 0 0; font-size: 0.875rem; font-weight: 600; color: inherit; }
.cartes-gate { margin-block-start: 2rem; padding: 1.25rem; border: 1px solid var(--rule); border-radius: 12px; background: var(--surface); }
.cartes-gate p { margin: 0 0 0.5rem; font-weight: 700; }
.cartes-gate a { color: var(--action); font-weight: 800; }
@media (min-width: 900px) {
  .cartes { padding: 2.5rem 3rem 7rem; }
}
`

/**
 * Grade detail (the Fiche): the ruled fiche, the two large score columns and the coefficient
 * row, then the shared appeal card: the action colour when allowed, error-ruled on a gate.
 */
export const gradeDetailCss = `
.grade-detail { max-width: 48rem; margin-inline: auto; padding-block: 34px 52px; padding-inline: clamp(20px, 4.3vw, 56px); color: var(--ink); }
.grade-detail > h1 { margin-block-end: 16px; }
.grade-back { display: inline-flex; align-items: center; gap: 0.375rem; min-block-size: 44px; margin-block-start: 6px; color: var(--action); font-weight: 800; text-decoration: none; }
[dir="rtl"] .grade-back span { transform: scaleX(-1); }
.grade-fiche { margin-block-start: 1.25rem; padding: 0.375rem; border: 1px solid var(--rule); border-radius: 12px; background: var(--surface); }
.grade-fiche > * { margin-inline: 1.25rem; }
.grade-code { margin-block: 0 1.5rem; color: var(--secondary); font-size: 0.875rem; font-weight: 700; }
.grade-title { margin-block: 1rem 0.375rem; font-size: clamp(1.75rem, 7vw, 3.5rem); font-weight: 800; line-height: 1.05; }
.grade-scores { display: grid; border-block: 1px solid var(--rule); padding-block: 1.25rem; }
.grade-score { padding-block: 0.75rem; }
.grade-score + .grade-score { border-block-start: 1px solid var(--rule); }
.grade-score-label { margin: 0; font-weight: 800; }
.grade-score-value { margin: 0.375rem 0 0; color: var(--action); font-size: clamp(3rem, 12vw, 5.5rem); font-weight: 800; line-height: 0.95; font-variant-numeric: tabular-nums; }
/* The score is a left-to-right number; in Arabic it still sits at the reading edge. */
[dir="rtl"] :is(.grade-score-value, .grade-out-of) { text-align: end; }
.grade-out-of { margin: 0.25rem 0 0; color: var(--secondary); font-weight: 800; }
.grade-coefficient { display: flex; align-items: baseline; justify-content: space-between; margin-block: 1.25rem 1.5rem; }
.grade-coefficient dt { font-weight: 800; }
.grade-coefficient dd { margin: 0; font-size: 1.875rem; font-weight: 800; font-variant-numeric: tabular-nums; }
.grade-appeal { margin-block-start: 1.5rem; padding: 1.5rem; border-radius: 12px; }
.grade-appeal h2 { margin: 0 0 0.5rem; font-size: 1.25rem; }
.grade-appeal p { margin: 0 0 0.5rem; }
/* Light controls on either panel, so an unchecked radio never reads as a filled disc. */
.grade-appeal--allowed, .grade-appeal--sent { background: var(--action); color: var(--on-action); color-scheme: light; }
/* Appeals not open, closed or already filed are facts, not faults: only a send we could not confirm is an error. */
.grade-appeal--not-allowed, .grade-appeal--closed, .grade-appeal--filed { border: 1px solid var(--rule); background: var(--surface); color: var(--ink); }
.grade-appeal--not-allowed p, .grade-appeal--closed p, .grade-appeal--filed p { color: var(--secondary); font-weight: 700; }
.grade-appeal--unconfirmed { border: 1px solid var(--error-rule); background: var(--error); color: var(--error-ink); }
.grade-appeal-window { font-weight: 700; }
.grade-appeal-reasons, .grade-appeal-targets { margin: 1rem 0 0; padding: 0; border: 0; display: grid; gap: 0.5rem; }
.grade-appeal-reasons legend, .grade-appeal-targets legend { margin-block-end: 0.5rem; font-weight: 800; }
.grade-appeal-reasons label, .grade-appeal-targets label { display: flex; align-items: center; gap: 0.5rem; font-weight: 700; cursor: pointer; }
.grade-appeal-reasons input, .grade-appeal-targets input { inline-size: 1.15rem; block-size: 1.15rem; accent-color: currentColor; }
.grade-appeal-action { inline-size: 100%; margin-block-start: 1rem; padding: 0.875rem 1rem; border: 0; border-radius: 8px; background: var(--action); color: var(--on-action); font: inherit; font-weight: 800; cursor: pointer; }
.grade-appeal--allowed .grade-appeal-action, .grade-appeal--sent .grade-appeal-action { background: var(--surface); color: var(--action); }
.grade-appeal-action:disabled { cursor: not-allowed; opacity: 0.65; }
.grade-appeal-unavailable, .grade-appeal-hint { font-size: 0.875rem; font-weight: 700; }
.grade-appeal-cancel { margin-block-start: 0.5rem; border: 0; background: transparent; color: inherit; font: inherit; font-weight: 800; text-decoration: underline; cursor: pointer; }
@media (min-width: 640px) {
  .grade-scores { grid-template-columns: 1fr 1fr; }
  .grade-score { padding-block: 0.25rem; padding-inline: 1rem; }
  .grade-score:first-child { padding-inline-start: 0; }
  .grade-score + .grade-score { border-block-start: 0; border-inline-start: 1px solid var(--rule); }
}
`

/** The service-worker update prompt: a shell state, so it is fixed and sits above any screen. */
export const updatePromptCss = `
.update-prompt {
  position: fixed; inset-inline: 1rem; inset-block-end: 1rem; z-index: 50;
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
  gap: 0.75rem; max-inline-size: 36rem; margin-inline: auto; padding: 1rem 1.25rem;
  border: 1px solid var(--rule); border-radius: 12px; background: var(--surface); color: var(--ink);
  box-shadow: 0 12px 30px rgba(17, 26, 54, 0.25);
}
.update-prompt-title { margin: 0; font-size: 1rem; }
.update-prompt-body { margin: 0.25rem 0 0; font-size: 0.875rem; color: var(--secondary); }
.update-prompt-actions { display: flex; gap: 0.5rem; margin-inline-start: auto; }
.update-prompt button {
  min-block-size: 44px; padding: 0.5rem 0.875rem; border: 0; border-radius: 8px;
  font: inherit; font-weight: 800; cursor: pointer;
}
.update-prompt [data-action="reload"] { background: var(--action); color: var(--on-action); }
.update-prompt [data-action="later"] { background: transparent; color: var(--action); box-shadow: inset 0 0 0 1px var(--rule); }
/* Demo mode is a small pill, not a bar: the name of the mode and a 44px way out. */
.demo-banner {
  position: fixed; inset-inline: 0; inset-block-end: 1rem; z-index: 45;
  display: flex; align-items: center; gap: 2px; inline-size: fit-content;
  max-inline-size: calc(100% - 1.5rem); margin-inline: auto; padding-block: 0; padding-inline: 16px 3px;
  border: 1px solid var(--rule); border-radius: 999px; background: var(--locator); color: var(--locator-ink);
  box-shadow: 0 6px 18px -8px rgba(17, 26, 54, 0.4); font-size: 13px; font-weight: 700;
}
.demo-banner button {
  display: grid; place-items: center; inline-size: 44px; block-size: 44px; padding: 0; border: 0; border-radius: 50%;
  background: none; color: var(--locator-ink); cursor: pointer;
}
.demo-banner button:hover { background: var(--surface); }
/* The pill floats over the page, so the page keeps room for it below its last row. */
body:has([data-demo-banner]) { padding-block-end: 4rem; }
@media (max-width: 860px) {
  .demo-banner { inset-block-end: calc(var(--tabbar-size) + 0.75rem); }
  body:has(.masthead nav):has([data-demo-banner]) { padding-block-end: calc(var(--tabbar-size) + 4rem); }
}
`

/**
 * The masthead every page but sign-in opens with: the crest and the wordmark on one line, and
 * the five destinations (ADR 0006), the current one marked by a bar and aria-current, never by
 * colour alone. On a wide screen the destinations sit in the header; on a phone the same
 * navigation is fixed to the bottom edge, each name under its icon. Sign-in draws the same
 * masthead without the destinations.
 */
export const shellNavCss = `
:root { --tabbar-size: 64px; }
.masthead { background: var(--surface); border-block-end: 1px solid var(--rule); }
/* The bar keeps one layout in every language: the crest stays left and the language switch stays
   right, under the pointer that just pressed it. Only the destinations read in the page's order. */
.masthead-inner {
  display: flex; align-items: stretch; justify-content: space-between; gap: 20px;
  min-block-size: var(--masthead-size); max-inline-size: 1360px; margin-inline: auto;
  padding-inline: clamp(20px, 4.3vw, 56px); direction: ltr;
}
[dir="rtl"] .masthead nav { direction: rtl; }
.wordmark { display: flex; align-items: center; gap: 13px; }
.wordmark img {
  inline-size: 45px; block-size: 45px; padding: 3px; object-fit: contain;
  border-radius: 8px; background: var(--paper);
}
.wordmark span { display: block; }
.product { inline-size: fit-content; font-size: 22px; line-height: 1.18; font-weight: 800; letter-spacing: -0.02em; }
.ministry { margin-block-start: 3px; color: var(--secondary); font-size: 12px; line-height: 1.4; }
.masthead nav { display: flex; align-items: stretch; justify-content: flex-start; gap: 6px; }
.masthead a {
  display: grid; place-items: center; min-block-size: 44px; padding-inline: 20px;
  border-block-end: 3px solid transparent; color: var(--secondary);
  font-weight: 700; text-decoration: none; white-space: nowrap;
}
.masthead a:hover { background: var(--ground); }
.masthead a[aria-current] { color: var(--locator-ink); border-color: var(--action); }
.masthead a svg { display: none; }
.nav-short { display: none; }
.lang-switch {
  display: flex; align-items: center; gap: 3px; align-self: center; flex-shrink: 0;
  padding: 3px; border: 1px solid var(--rule); border-radius: 8px; background: var(--ground);
}
.masthead .lang-switch a {
  min-block-size: 44px; min-inline-size: 44px; padding-inline: 9px; border: 0; border-radius: 5px;
  font-size: 14px; font-weight: 700; color: var(--secondary);
}
.masthead .lang-switch a:hover { color: var(--ink); }
.masthead .lang-switch a[aria-current="true"] {
  background: var(--surface); color: var(--ink);
}
@media (max-width: 860px) {
  .masthead-inner { gap: 12px; }
  .masthead nav { gap: 0; }
  .masthead a { padding-inline: 10px; font-size: 15px; }
}
@media (max-width: 670px) {
  :root { --masthead-size: 69px; }
  html:has(.masthead nav) { scroll-padding-block-end: var(--tabbar-size); }
  body:has(.masthead nav) { padding-block-end: var(--tabbar-size); }
  body:has(.masthead nav) .update-prompt { inset-block-end: calc(var(--tabbar-size) + 0.5rem); }
  .wordmark { min-block-size: var(--masthead-size); }
  .wordmark img { inline-size: 40px; block-size: 40px; }
  .product { font-size: 21px; }
  .masthead nav {
    position: fixed; inset-inline: 0; inset-block-end: 0; z-index: 30;
    display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));
    min-block-size: var(--tabbar-size);
    border-block-start: 1px solid var(--rule); background: var(--surface);
  }
  .masthead a {
    align-content: center; gap: 3px; padding: 4px 2px; text-align: center;
    border-block-end: 0; border-block-start: 3px solid transparent;
    font-size: 11.5px; line-height: 1.15; white-space: normal;
  }
  .masthead a svg { display: block; inline-size: 21px; block-size: 21px; }
  /* A name too long for the bar gives way to its short form, and stays whole for a screen reader. */
  .nav-short { display: inline; }
  .nav-long {
    position: absolute; inline-size: 1px; block-size: 1px; margin: -1px; padding: 0;
    overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap;
  }
}
`
