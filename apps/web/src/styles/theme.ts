import {
  guideColours,
  guideFieldModules,
  guideMotion,
  guideModules,
  guideRadii,
  guideSpacing,
  guideTints,
  guideType,
  printedCardInk,
} from '@progres/guide-map'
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
 * The one place the Progres visual tokens live, and the CSS that paints them: the Guide Map. A
 * screen never hard-codes a colour, a font or a radius; it reads a token from `@progres/guide-map`,
 * and the token follows the system's light or dark preference. The shell injects the base, the
 * frame, the Guide Map surfaces and the chrome; a page injects only the block for a composition
 * the shell does not own (sign-in, Accueil, Cartes, the fiche).
 */

/** The physical student card is 1.59:1, crest top-leading, QR leading, photo trailing. */
const STUDENT_CARD_RATIO = '1.59 / 1'

const vars = (palette: Record<string, string>): string =>
  Object.entries(palette)
    .map(([name, value]) => `--${name}: ${value};`)
    .join(' ')

const fluidPx = ({ min, vw, max }: { min: number; vw: number; max: number }): string =>
  `clamp(${min}px, ${vw}vw, ${max}px)`

/** The type: Bricolage Grotesque for Latin and the figures, Alexandria for Arabic, self-hosted. */
const guideFonts = `
@font-face { font-family: 'Bricolage Grotesque'; font-style: normal; font-weight: 400 800; font-stretch: 100%; font-display: swap; src: url(/fonts/bricolage-latin.woff2) format('woff2'); unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; }
@font-face { font-family: 'Bricolage Grotesque'; font-style: normal; font-weight: 400 800; font-stretch: 100%; font-display: swap; src: url(/fonts/bricolage-latin-ext.woff2) format('woff2'); unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF; }
@font-face { font-family: 'Alexandria'; font-style: normal; font-weight: 400 800; font-display: swap; src: url(/fonts/alexandria-arabic.woff2) format('woff2'); unicode-range: U+0600-06FF, U+0750-077F, U+0870-0891, U+0897-08E1, U+08E3-08FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FE74, U+FE76-FEFC; }
`

/**
 * The fonts, the tokens for both themes, the reset, the browser surfaces no design system should
 * leave to the UA, focus and reduced motion. Dark follows the system preference; there is no
 * toggle. `--paper` is the white a QR code or the crest needs to read in either theme.
 */
export const baseCss = `${guideFonts}
:root {
  color-scheme: light;
  ${vars(guideColours.light)}
  ${vars(guideModules.light)}
  --tint-next: ${guideTints.next.light}%;
  --paper: #fff;
  --masthead-size: 76px;
  --tabbar-size: 64px;
  /* The Measure Rule: prose stops at 68ch, a label/value record at 48rem. */
  --measure: 68ch;
  --row-measure: 48rem;
  --frame: 76rem;
  --gutter: ${fluidPx(guideSpacing.gutter)};
  --capsule-radius: ${guideRadii.capsule}px;
  --popover-radius: ${guideRadii.popover}px;
  --sheet-radius: ${guideRadii.sheet}px;
  --coast-height: 700px;
  --display: '${guideType.fonts.latin}', '${guideType.fonts.arabic}', system-ui, sans-serif;
  --ease-out: cubic-bezier(${guideMotion.easeOut.join(", ")});
  scrollbar-color: var(--secondary) var(--ground);
}
.guide-field-content { ${vars(guideFieldModules.light)} }
@media (prefers-color-scheme: dark) {
  /* A dark row takes a lighter wash of lilac, so its grey second line still reads at AA. */
  :root { color-scheme: dark; ${vars(guideColours.dark)} ${vars(guideModules.dark)} --tint-next: ${guideTints.next.dark}%; }
  .guide-field-content { ${vars(guideFieldModules.dark)} }
}
@media (max-width: 670px) {
  :root { --masthead-size: 69px; --tabbar-size: 88px; --sheet-radius: ${guideRadii.sheetPhone}px; --coast-height: 620px; }
}
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; overflow-x: clip; }
body {
  position: relative;
  font-family: var(--display); font-weight: ${guideType.body.weight}; font-size: ${guideType.body.size}px; line-height: ${guideType.body.lineHeight};
  font-optical-sizing: auto;
  background: var(--ground);
  color: var(--ink);
  font-variant-numeric: tabular-nums;
  -webkit-font-smoothing: antialiased;
}
html[lang="ar"] body { line-height: ${guideType.arabic.bodyLineHeight}; }
::selection { background: var(--land); color: var(--ink); }
a { color: inherit; text-underline-offset: 0.2em; }
/* No prose runs wider than a readable line, on any screen or in either direction. */
:where(p) { max-inline-size: var(--measure); }
:focus-visible { outline: 2px solid var(--focus); outline-offset: 3px; }
:where(input, select, textarea) { caret-color: var(--action); }
svg { flex: none; vertical-align: middle; }
[dir="rtl"] .direction-arrow { transform: scaleX(-1); }
:where(.masthead, .signin-layout, .home-layout) :where(h1, h2, h3, p, ul) { margin: 0; }
:where(.masthead, .signin-layout, .home-layout) :where(h1, h2, h3) { line-height: 1.2; text-wrap: balance; }
:where(.masthead, .signin-layout, .home-layout) ul { padding: 0; list-style: none; }
:where(.masthead, .signin-layout, .home-layout) :where(button, input, select) { font: inherit; }
.sr-only {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
`

/**
 * The CGU page names the ministry under the product, on the field, where only ink reads. On a
 * phone the name would take five lines in French, so the phone masthead is the product alone, one
 * line like every other page's.
 */
const ministryCss = `.masthead .ministry { color: var(--ink); }
@media (max-width: 670px) {
  .masthead .ministry { display: none; }
}`

/**
 * Guide Map · Connexion, on Accueil's vocabulary: the task set as display type on the field, the
 * form on a sheet, and the demo on the ink block with the demo student's average as Accueil shows
 * it. One primary action becomes the call-in-flight strip while the request runs, and Retour is a
 * quiet link on the second factor. The frame holds its side in Arabic; the text inside it mirrors.
 */
export const signInCss = `
.signin-layout {
  position: relative; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 28rem);
  grid-template-areas: "lead work" "demo work"; grid-template-rows: auto 1fr;
  gap: 32px 64px; align-items: start; max-inline-size: var(--frame); margin-inline: auto;
  padding: 18px var(--gutter) 64px;
}
/* The frame stays put in every language (PRODUCT.md): the field, the split and the blocks keep
   their side, and only the text inside them runs right to left in Arabic. */
.signin-layout { direction: ltr; }
[dir="rtl"] .signin-layout > * { direction: rtl; }
[dir="rtl"]:has(.signin-layout) .coast { direction: ltr; transform-origin: 0 0; }
[dir="rtl"]:has(.signin-layout) .coast svg { transform: none; }
.signin-lead { grid-area: lead; display: grid; gap: 14px; padding-block-start: 48px; }
.signin-lead .guide-display { max-inline-size: none; }
.signin-lead .account { max-inline-size: 30ch; margin: 0; color: var(--ink); font-size: 19px; font-weight: 700; line-height: 1.35; }
.signin-demo {
  grid-area: demo; display: grid; justify-items: start; gap: 8px; max-inline-size: 26rem;
  padding: ${guideSpacing.lg}px ${guideSpacing.xl}px ${guideSpacing.xl}px;
  border-radius: ${guideRadii.block}px; border-start-end-radius: ${guideRadii.tuck}px;
  background: var(--bar); color: var(--on-bar);
}
.signin-demo :is(h2, p) { margin: 0; }
.signin-demo h2 { font-size: 22px; font-weight: 800; line-height: 1.15; letter-spacing: -0.02em; }
.signin-demo h2:lang(ar) { letter-spacing: 0; line-height: 1.4; }
.signin-demo > p:not(.signin-demo-figure) { max-inline-size: 34ch; font-size: 15px; line-height: 1.45; opacity: 0.86; }
[dir="rtl"] .signin-demo { justify-self: end; }
.signin-demo-figure { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; margin-block-start: 10px; }
.signin-demo-term { flex-basis: 100%; font-size: 13px; font-weight: 700; opacity: 0.78; }
.signin-demo-figure [data-result] {
  font-size: ${fluidPx(guideType.average.size)}; font-weight: ${guideType.average.weight}; line-height: ${guideType.average.lineHeight};
  letter-spacing: ${guideType.average.tracking}em; font-variant-numeric: tabular-nums;
}
.signin-demo[data-result="pass"] .signin-demo-figure [data-result] { color: var(--land-bright); }
.signin-demo[data-result="fail"] .signin-demo-figure [data-result] { color: var(--coral); }
.signin-demo-figure .guide-capsule { padding: 5px 12px; }
@media (prefers-color-scheme: dark) {
  .signin-demo { box-shadow: inset 0 0 0 1px var(--rule); }
}
.signin-work { padding: 32px; border-radius: var(--sheet-radius); background: var(--surface); }
.signin-content { min-inline-size: 0; }
.signin-work { grid-area: work; }
.signin-content form { position: relative; display: grid; gap: 18px; }
.field { display: grid; gap: 6px; }
.field label { font-size: 14px; font-weight: 800; }
.field input {
  inline-size: 100%; min-block-size: 52px; padding: 8px 20px;
  border: 1px solid var(--control-border); border-radius: var(--capsule-radius);
  background: var(--surface); color: var(--ink); caret-color: var(--action); text-align: start;
}
.field input[dir="ltr"] { text-align: match-parent; }
.field input::placeholder { color: var(--secondary); }
.field input:disabled { background: var(--disabled); color: var(--secondary); opacity: 1; }
.password-wrap { position: relative; display: flex; align-items: center; }
.password-wrap input { padding-inline-end: 56px; }
.password-toggle {
  position: absolute; inset-inline-end: 4px; display: grid; place-items: center;
  inline-size: 44px; block-size: 44px; padding: 0; border: 0; border-radius: var(--capsule-radius);
  background: transparent; color: var(--secondary); cursor: pointer;
}
.password-toggle:hover { color: var(--ink); background: var(--ground); }
.password-toggle:disabled { opacity: 0.45; cursor: not-allowed; }
.code-input { font-variant-numeric: tabular-nums; letter-spacing: 0.14em; }
.remember-option {
  display: flex; align-items: center; gap: 10px; justify-self: start;
  min-block-size: 44px; margin-block: -4px; font-size: 15px; font-weight: 700; cursor: pointer;
}
/* Both boxes are drawn from the palette: an ink rim, an ink fill with a cream tick when checked. */
:is(.remember-option, .consent-option) input {
  appearance: none; flex: none; display: grid; place-content: center;
  inline-size: 24px; block-size: 24px; margin: 0;
  border: 2px solid var(--ink); border-radius: 8px; background: var(--surface); cursor: inherit;
  transition: background-color ${guideMotion.hover}ms var(--ease-out);
}
:is(.remember-option, .consent-option) input::after {
  content: ""; inline-size: 11px; block-size: 6px; margin-block-start: -3px;
  border: solid var(--ground); border-width: 0 0 2.5px 2.5px; transform: rotate(-45deg) scale(0);
}
:is(.remember-option, .consent-option) input:checked { border-color: var(--ink); background: var(--ink); }
:is(.remember-option, .consent-option) input:checked::after { transform: rotate(-45deg); }
:is(.remember-option, .consent-option) input:disabled { border-color: var(--secondary); background: var(--disabled); }
.remember-option:has(input:disabled) { color: var(--secondary); cursor: not-allowed; }
/* The consent is the gate, so its line carries the weight and the notice sits under it as fine
   print. A refused press is the only time it gets a ground. */
.consent-card { display: grid; gap: 8px; padding-block: 4px; }
.consent-card[data-refused] { margin-inline: -14px; padding: 12px 14px; border-radius: ${guideRadii.notice}px; background: var(--error); }
.consent-card[data-refused] .consent-option input:not(:checked) { border-color: var(--error-ink); }
.consent-option {
  display: flex; align-items: flex-start; gap: 12px; justify-self: start;
  min-block-size: 28px; font-size: 15px; font-weight: 800; line-height: 1.45; text-align: start;
  cursor: pointer;
}
.consent-option:has(input:disabled) { color: var(--secondary); cursor: not-allowed; }
.consent-required { margin: 0; padding-inline-start: 36px; color: var(--error-ink); font-size: 14px; font-weight: 800; text-align: start; }
.privacy-notice {
  margin: 0; padding-inline-start: 36px; color: var(--secondary); font-size: 13px; line-height: 1.5; text-align: start;
}
.hint { color: var(--secondary); font-size: 14px; }
.error-message {
  display: flex; align-items: flex-start; gap: 10px; padding: 11px 13px;
  border: 1px solid var(--error-rule); border-radius: ${guideRadii.notice}px;
  background: var(--error); color: var(--error-ink); font-size: 14px; font-weight: 700;
}
.error-message svg { margin-block-start: 1px; }
.primary {
  position: relative; display: flex; align-items: center; justify-content: space-between;
  min-block-size: 52px; padding: 8px 22px; margin-block-start: 5px; line-height: 1.35;
  border: 0; border-radius: var(--capsule-radius); background: var(--action); color: var(--on-action);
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
  color: var(--ink); font-size: 15px; font-weight: 800; cursor: pointer;
  text-decoration: underline; text-underline-offset: 3px;
}
.demo-button {
  display: inline-flex; align-items: center; gap: 10px; min-block-size: 48px; margin-block-start: 10px;
  padding-inline: 18px 14px; border: 0; border-radius: var(--capsule-radius); background: var(--surface); color: var(--ink);
  font-size: ${guideType.control.size}px; font-weight: ${guideType.control.weight}; line-height: 1.3; text-align: start; cursor: pointer;
  transition: background-color ${guideMotion.hover}ms var(--ease-out);
}
.demo-button:hover { background: var(--selection); }
.demo-button:focus-visible { outline-color: var(--on-bar); }
.demo-button svg { flex: none; inline-size: 18px; block-size: 18px; }
@media (prefers-color-scheme: dark) {
  .demo-button { box-shadow: inset 0 0 0 1px var(--control-border); }
}
.demo-button:disabled { background: var(--disabled); color: var(--secondary); cursor: not-allowed; }
.source-link {
  display: grid; place-items: center; min-block-size: 44px; margin-block-start: -6px;
  color: var(--secondary); font-size: 14px; font-weight: 700;
  text-decoration: underline; text-underline-offset: 3px;
}
.source-link + .source-link { margin-block-start: -${guideSpacing.sm}px; }
.source-link:hover { color: var(--ink); }
/* Too narrow for two columns: the task, the form, then the demo, in reading order. */
@media (max-width: 900px) {
  html:has(.signin-layout) { --coast-height: 330px; }
  .signin-layout { grid-template-columns: minmax(0, 30rem); grid-template-areas: "lead" "work" "demo"; grid-template-rows: none; justify-content: center; gap: 24px; }
  .signin-lead { padding-block-start: 20px; }
  .signin-demo { max-inline-size: none; justify-self: stretch; }
}
@media (max-width: 670px) {
  html:has(.signin-layout) { --coast-height: 290px; }
  .signin-layout { grid-template-columns: minmax(0, 1fr); padding-block: 8px 32px; gap: 20px; }
  .signin-lead { gap: 10px; padding-block-start: 12px; }
  .signin-lead .account { font-size: 17px; }
  .signin-work { padding: 26px 22px 30px; }
  .demo-button { inline-size: 100%; justify-content: space-between; }
  .signin-demo { padding: 18px 20px 20px; border-radius: ${guideRadii.blockPhone}px; border-start-end-radius: ${guideRadii.tuck}px; }
  .signin-content form { gap: 14px; }
  .back-link { margin-block-start: -6px; }
}
`

/**
 * The CGU card's own rules, with no page frame: the gate draws these classes inside any screen,
 * where the screen's class is the root. Every screen but Connexion and the CGU page inlines this
 * sheet from the shell, so it stays small and reads Guide Map tokens only (light and dark follow).
 */
export const gateCss = `
.cgu-card {
  inline-size: 100%; max-inline-size: 32rem; overflow: hidden;
  border-radius: var(--sheet-radius); background: var(--surface);
}
.cgu-header { padding: 1.5rem 1.625rem 1.25rem; border-block-end: 1px solid var(--rule); }
.cgu-title { margin: 0; font-size: clamp(22px, 2.2vw, 28px); font-weight: 800; line-height: 1.15; }
.cgu-body { display: grid; gap: 1rem; padding: 1.5rem 1.625rem 1.625rem; }
.cgu-form { display: grid; gap: 1rem; }
.cgu-intro { margin: 0; line-height: 1.55; }
.cgu-notice {
  margin: 0; padding: 11px 13px; border: 1px solid var(--error-rule); border-radius: ${guideRadii.notice}px;
  background: var(--error); color: var(--error-ink); font-size: 14px; font-weight: 700;
}
.cgu-status { margin: 0; color: var(--secondary); font-size: 14px; font-weight: 700; }
.cgu-submit {
  inline-size: 100%; min-block-size: 52px; padding-inline: 1rem;
  border: 0; border-radius: var(--capsule-radius); background: var(--action); color: var(--on-action);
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
.year-bar-label { color: var(--ink); font-size: 13px; font-weight: 700; letter-spacing: 0.02em; }
/* The year picker: a button that opens a real list. A native select cannot rank year above
   filière or mark the current year, so the control is a button plus a listbox. */
.year-picker { position: relative; display: inline-flex; align-items: center; gap: 0.5rem; }
.year-picker-trigger {
  display: inline-flex; align-items: center; gap: 0.625rem;
  min-block-size: 44px; padding-inline: 18px 14px;
  border: 0; border-radius: var(--capsule-radius);
  background: var(--surface); color: var(--ink);
  font: inherit; font-size: 15px; font-weight: 800; cursor: pointer;
}
.year-picker-trigger:hover, .year-picker-trigger[aria-expanded='true'] { background: var(--ground); }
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
  border: 1px solid var(--rule); border-radius: var(--popover-radius); background: var(--surface); color: var(--ink);
  box-shadow: 0 20px 40px -20px color-mix(in srgb, var(--on-bright) 45%, transparent);
}
.year-picker-list li {
  display: grid; grid-template-columns: 5.5rem 1fr auto; align-items: center; gap: 0.75rem;
  min-block-size: 2.75rem; padding-inline: 0.75rem; border-radius: ${guideRadii.option}px; cursor: pointer;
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
  flex: none; padding: 0.0625rem 0.375rem; border-radius: ${guideRadii.tag}px;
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
  border-radius: ${guideRadii.popover}px; background: var(--surface);
  color: var(--ink); font-weight: 700;
}
.state-view-detail { color: var(--secondary); font-size: 14px; }
.state-view [role="alert"] {
  padding: 11px 13px; border: 1px solid var(--error-rule); border-radius: ${guideRadii.notice}px;
  background: var(--error); color: var(--error-ink); font-size: 14px; font-weight: 700;
}
.state-view button {
  min-block-size: 44px; margin-block-start: 0.5rem; padding: 0 ${guideSpacing.lg}px; border: 0; border-radius: var(--capsule-radius);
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
  background: var(--surface);
  animation: data-region-spin 0.8s linear infinite;
}
@keyframes data-region-spin { to { transform: rotate(360deg); } }
`

/**
 * Every screen that can show the gate carries `gateCss`. Connexion has none and CGU has its own.
 */
export const shipsGateCss = (screen: ScreenName): boolean => !['signIn', 'terms'].includes(screen)

/** The CGU page: the same card the gate draws, on the field, at the frame's reading edge. */
export const cguCss = `
.cgu {
  position: relative; display: grid; gap: 24px; align-content: start;
  max-inline-size: var(--frame); margin-inline: auto; padding-block: 18px 48px; padding-inline: 1.25rem;
}
html:has(.cgu) { --coast-height: 440px; }
${ministryCss}
/* Loading holds the finished card: two lines of the intro, then the action. */
.cgu [data-skeleton="terms"] { padding: 0; gap: 0.75rem; }
.cgu [data-skeleton="terms"] > span { block-size: 1rem; border-radius: 8px; background: var(--disabled); }
.cgu [data-skeleton="terms"] > span:last-child { block-size: 52px; border-radius: var(--capsule-radius); }
${gateCss}@media (max-width: 670px), (min-width: 900px) {
  .cgu { padding-inline: var(--gutter); }
}
`

/**
 * The frame every screen paints before its first read. The gate and the screen use the same
 * markup, so the server's first paint already reserves the heading, the year bar, the card and
 * the rows. Placeholders are opaque (`--disabled` and `--rule`), never a tint.
 */
export const screenFrameCss = `
/* Every page is a fresh load, and most reads come back from the saved copy within a few frames.
   A placeholder only shows when a read is slow, so a fast page never flashes grey bars that the
   content then replaces. */
:is(.screen-skeleton, .screen-loading, .guide-skeleton-field, .screen-skeleton-bar, .data-region-spinner, [data-placeholder]) {
  animation: placeholder-late ${guideMotion.placeholderFade}ms var(--ease-out) ${guideMotion.placeholderDelay}ms both;
}
@keyframes placeholder-late { from { opacity: 0; } }
.screen-loading, .screen-skeleton {
  inline-size: 100%; max-inline-size: var(--frame); margin-inline: auto;
  padding-block: 34px 52px; padding-inline: clamp(20px, 4.3vw, 56px);
  display: grid; gap: 24px; align-content: start;
}
.screen-loading-title, .screen-skeleton-header, .screen-skeleton-name {
  display: block; inline-size: min(20rem, 65%); block-size: 2.5rem;
  border-radius: var(--capsule-radius); background: var(--disabled);
}
/* Every screen keeps its title for a screen reader only, and so does its frame. */
.screen-skeleton-title {
  position: absolute; inline-size: 1px; block-size: 1px; margin: -1px; padding: 0;
  overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
}
.screen-skeleton-bar, .screen-loading[data-skeleton="list"]::before,
.screen-loading[data-skeleton="detail"]::before {
  display: block; inline-size: min(100%, 18rem); block-size: 2.75rem;
  border-radius: var(--capsule-radius); background: var(--disabled);
}
.screen-loading[data-skeleton="list"]::before,
.screen-loading[data-skeleton="detail"]::before { content: ""; }
.screen-loading-rows, .screen-skeleton-rows {
  display: grid; margin: 0; padding: 0; list-style: none; overflow: hidden;
  border-radius: var(--sheet-radius); background: var(--surface);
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
  display: block; min-block-size: 9rem; border-radius: var(--sheet-radius); background: var(--disabled);
}
@media (min-width: 640px) {
  .screen-skeleton-detail { grid-template-columns: 1fr 1fr; }
}
.screen-skeleton[data-skeleton="stack"] { max-inline-size: 40rem; }
.screen-skeleton[data-skeleton="home"] { gap: 32px; max-inline-size: none; padding: 0; }
.screen-skeleton-home { display: grid; justify-items: start; gap: 16px; }
.screen-skeleton-year { display: block; inline-size: 8rem; block-size: 2.75rem; border-radius: var(--capsule-radius); background: var(--disabled); }
.screen-skeleton[data-skeleton="home"] > :where(.screen-skeleton-identity, .screen-skeleton-rows) {
  max-inline-size: var(--row-measure);
}
.screen-skeleton[data-skeleton="home"] .screen-skeleton-rows { --sheet-radius: ${guideRadii.sheet}px; }
.screen-skeleton-identity {
  display: grid; justify-items: start; gap: 10px; padding: 22px 24px;
  border-radius: var(--sheet-radius); background: color-mix(in srgb, var(--ink) 8%, transparent);
}
.screen-skeleton-name-line { display: block; inline-size: min(16rem, 70%); block-size: 2.25rem; border-radius: var(--capsule-radius); background: var(--disabled); }
.screen-skeleton-line { display: block; inline-size: min(12rem, 55%); block-size: 1rem; border-radius: var(--capsule-radius); background: var(--disabled); }
.screen-skeleton-card, .screen-loading-card {
  display: block; inline-size: 100%; aspect-ratio: ${STUDENT_CARD_RATIO};
  border-radius: ${guideRadii.card}px; background: var(--disabled);
}
@media (max-width: 670px) {
  .screen-skeleton[data-skeleton="home"] { gap: 25px; }
  .screen-skeleton-identity { padding: 16px; }
}
`

/** The module colour key's dot before a module's name, for one screen; the row sets its fill. */
const moduleDotCss = (scope: string): string =>
  `${scope} [data-dot] { display: inline-block; inline-size: 10px; block-size: 10px; margin: 0; margin-inline-end: 8px; border-radius: 50%; }`

/** A native select as a capsule, its arrow the year picker's chevron (`PickerFrame`). */
const pickerCss = (scope: string, fill: string, hover: string): string =>
  `${scope} .picker { position: relative; display: inline-flex; max-inline-size: 100%; }
${scope} .picker > select {
  appearance: none; min-inline-size: min(12rem, 100%); max-inline-size: 100%; min-block-size: 44px;
  padding-inline: 18px 40px; border: 0; border-radius: var(--capsule-radius); background: ${fill};
  color: var(--ink); font: inherit; font-size: 15px; font-weight: 800; text-overflow: ellipsis; cursor: pointer;
}
${scope} .picker > select:hover { background: ${hover}; }
${scope} .picker > svg { position: absolute; inset-inline-end: 16px; inset-block-start: calc(50% - 4px); color: var(--ink); pointer-events: none; }`

/** A Guide Map screen keeps its `<h1>`, and the skeleton's, for a screen reader only. */
const hiddenTitleCss = (scope: string, title: string): string =>
  `${scope} ${title}, ${scope} .screen-skeleton-title {
  position: absolute; inline-size: 1px; block-size: 1px; margin: -1px; padding: 0;
  overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
}`

/** Guide Map · Examens. */
export const examScheduleCss = `
html:has(.exam-schedule) { --coast-height: 500px; }
.exam-schedule {
  position: relative; display: grid; gap: 24px; align-content: start;
  max-inline-size: var(--frame); margin-inline: auto; padding: 18px var(--gutter) 48px;
  --lead-size: 290px;
}
.exam-schedule :is(h2, h3, p, ul) { margin: 0; }
.exam-schedule ul { list-style: none; padding: 0; }
.exam-schedule > :is(.data-region, .screen-skeleton, .state-view, [data-gate]) {
  inline-size: min(100%, var(--row-measure)); margin-inline: 0;
}
.exam-lead { display: grid; align-content: center; gap: 12px; min-block-size: var(--lead-size); margin-block-end: 16px; }
.exam-lead-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; font-weight: 800; }
.exam-lead .guide-capsule, .exam-room { padding: 5px 12px; overflow-wrap: anywhere; }
.exam-lead .countdown-lead { flex-basis: 100%; }
.exam-schedule :is([data-view="dates"], [data-exam-date], [data-exam-period], [data-exam-period] ul) {
  display: grid; gap: 8px;
}
.exam-schedule [data-view="dates"] { gap: 24px; }
.exam-schedule h2 { font-size: ${guideType.section.size}px; font-weight: ${guideType.section.weight}; }
.exam-schedule h3 { font-size: 14px; font-weight: 700; }
.exam-schedule .exam-row {
  grid-template-columns: 3.5rem minmax(0, 1fr) minmax(0, max-content);
  align-items: center; gap: 2px 12px; padding: 12px 18px;
  border-end-start-radius: ${guideRadii.tuck}px; border-end-end-radius: ${guideRadii.block}px;
}
.exam-row > * { grid-column: 2; }
.exam-module { font-weight: 800; overflow-wrap: anywhere; }
${moduleDotCss('.exam-schedule .exam-module')}
.exam-module [data-dot] { outline: 1px solid var(--on-bright); }
.exam-start, .exam-room { grid-row: 1 / span 2; }
.exam-start { grid-column: 1; font-weight: 800; font-variant-numeric: tabular-nums; }
.exam-room { grid-column: 3; max-inline-size: min(28vw, 12rem); }
.exam-duration { font-size: 14px; }
.exam-schedule [data-gate] {
  display: grid; justify-items: start; gap: 12px; padding: 18px;
  border-radius: var(--sheet-radius); background: var(--surface);
}
.exam-schedule [data-gate] a {
  display: inline-flex; align-items: center; min-block-size: 44px; padding-inline: 16px;
  background: var(--action); color: var(--on-action); font-weight: 800;
  border-radius: var(--capsule-radius); text-decoration: none;
}
.exam-schedule .screen-skeleton { padding: 0; }
.exam-schedule .screen-skeleton-title {
  position: absolute; inline-size: 1px; block-size: 1px; clip-path: inset(50%); overflow: hidden;
}
.exam-schedule .screen-skeleton::before {
  content: ""; grid-row: 2; border-radius: var(--sheet-radius);
  background: color-mix(in srgb, var(--ink) 8%, transparent);
}
.exam-schedule .guide-skeleton-field, .exam-schedule .screen-skeleton::before { min-block-size: var(--lead-size); margin-block-end: 16px; }
.exam-schedule .screen-loading[data-skeleton]::before { inline-size: 9rem; block-size: 20px; margin-block-end: 20px; }
.exam-schedule :is(.screen-loading-rows, .screen-skeleton-rows) {
  gap: 8px; border: 0; border-radius: 0; background: none;
}
.exam-schedule :is(.screen-skeleton-row, .screen-loading-rows > li) {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  min-block-size: 70px; padding-inline: 18px; border: 0;
  border-radius: var(--sheet-radius); border-end-start-radius: ${guideRadii.tuck}px; background: var(--disabled);
}
.exam-schedule :is(.screen-skeleton-row, .screen-loading-rows > li)::before,
.exam-schedule :is(.screen-skeleton-row, .screen-loading-rows > li)::after {
  content: ""; inline-size: min(55%, 14rem); block-size: 14px;
  border-radius: var(--capsule-radius); background: var(--rule);
}
.exam-schedule :is(.screen-skeleton-row, .screen-loading-rows > li)::after {
  inline-size: min(27%, 5rem); block-size: 28px;
}
@media (max-width: 670px) {
  html:has(.exam-schedule) { --coast-height: 405px; }
  .exam-schedule { --lead-size: 206px; }
  .exam-schedule .exam-row {
    grid-template-columns: 2.75rem minmax(0, 1fr) minmax(0, max-content); gap: 2px 8px; padding-inline: 12px;
    border-start-start-radius: ${guideRadii.blockPhone}px; border-start-end-radius: ${guideRadii.blockPhone}px; border-end-end-radius: ${guideRadii.blockPhone}px;
  }
}
`

/** Guide Map · Notes. */
export const notesCss = `
html:has(.notes) { --coast-height: 250px; }
html:has(.notes :is(.guide-average, .guide-skeleton-field, .screen-skeleton)) { --coast-height: 420px; }
.notes {
  position: relative; display: grid; gap: 24px; align-content: start;
  max-inline-size: var(--frame); margin-inline: auto; padding: 18px var(--gutter) 48px;
  --lead-size: 128px;
  --lead-measure: 26rem;
  --notes-inset: 24px;
}
.notes :is(h2, p, ul) { margin: 0; }
.notes ul { list-style: none; padding: 0; }
.notes > h1, .notes .screen-skeleton-title {
  position: absolute; inline-size: 1px; block-size: 1px; margin: -1px; padding: 0;
  overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
}
.notes > :is(.data-region, .screen-skeleton, .state-view, [data-gate]) { inline-size: min(100%, var(--row-measure)); margin-inline: 0; }

/* The period: the native select as a capsule, its arrow the year picker's chevron. */
.notes :is(label, [data-fixed-period]) { font-size: 14px; font-weight: 800; }
.notes label { margin-inline-end: 8px; }
.notes [data-fixed-period] { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; }
${pickerCss('.notes', 'var(--surface)', 'var(--ground)')}

.notes .notes-average { max-inline-size: var(--lead-measure); min-block-size: var(--lead-size); align-content: center; }

/* One ruled row per module: its name, its own average, then the two marks. */
.notes .guide-ruled { --row-rule-inset: var(--notes-inset); }
.notes li > a {
  display: grid; grid-template-columns: minmax(0, 1fr) max-content 20px; align-items: center; gap: 10px 12px;
  padding: 16px var(--notes-inset); border-radius: var(--sheet-radius); color: var(--ink);
  text-decoration: none; outline-offset: -3px;
}
.notes li > a:hover [data-name] { text-decoration: underline; }
.notes li svg.direction-arrow { grid-column: 3; grid-row: 1; inline-size: 20px; block-size: 20px; }
.notes [data-name] { grid-column: 1; font-size: 16px; font-weight: 800; line-height: 1.3; letter-spacing: -0.01em; overflow-wrap: anywhere; }
html[lang="ar"] .notes [data-name] { letter-spacing: 0; }
${moduleDotCss('.notes')}
.notes [data-average] { grid-column: 2; grid-row: 1; justify-self: end; }
.notes [data-marks] { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.notes [data-mark] { display: flex; flex-wrap: wrap; align-content: start; align-items: baseline; gap: 6px; }
.notes li [data-result] {
  display: inline-flex; flex-wrap: wrap; align-items: baseline; column-gap: 6px;
  padding: 4px 12px; border-radius: ${guideRadii.row}px; color: var(--ink); font-size: 17px; font-weight: 800; font-variant-numeric: tabular-nums;
}
.notes .grade-word { font-size: 13px; }
/* A mark is a wash on its row; the module's own average is the solid capsule. */
.notes [data-mark] [data-result="pass"] { background: color-mix(in srgb, var(--land) ${guideTints.current}%, var(--surface)); }
.notes [data-mark] [data-result="fail"] { background: color-mix(in srgb, var(--coral) ${guideTints.fail}%, var(--surface)); }
.notes [data-average] [data-result="pass"] { background: var(--land-bright); color: var(--on-bright); }
.notes [data-average] [data-result="fail"] { background: var(--coral); color: var(--on-bright); }
.notes [data-quiet] { color: var(--secondary); font-size: 14px; font-weight: 600; }
/* The two column names sit once above the rows, and stay there while the list scrolls. */
.notes li.notes-columns {
  position: sticky; inset-block-start: 0; z-index: 1; padding: 12px var(--notes-inset) 8px;
  border-radius: var(--sheet-radius) var(--sheet-radius) 0 0; background: var(--surface);
}
.notes-columns [data-marks] > span { color: var(--secondary); font-size: 13px; font-weight: 700; }

.notes [data-gate] { display: grid; justify-items: start; gap: 12px; padding: 18px var(--notes-inset); border-radius: var(--sheet-radius); background: var(--surface); }
.notes [data-gate] a {
  display: inline-flex; align-items: center; min-block-size: 44px; padding-inline: 16px; border-radius: var(--capsule-radius);
  background: var(--action); color: var(--on-action); font-weight: 800; text-decoration: none;
}

/* Loading holds the finished shape: the year, the period, the ink block, then the rows. */
.notes .screen-skeleton { padding: 0; }
.notes .screen-skeleton::before {
  content: ""; grid-row: 3; border-radius: var(--sheet-radius);
  background: color-mix(in srgb, var(--ink) 8%, transparent);
}
.notes .screen-skeleton::before, .notes .guide-skeleton-field { min-block-size: var(--lead-size); max-inline-size: var(--lead-measure); }
.notes .screen-skeleton::after {
  content: ""; grid-row: 2; inline-size: min(100%, 12rem); block-size: 44px;
  border-radius: var(--capsule-radius); background: var(--disabled);
}
.notes .screen-loading[data-skeleton]::before { display: none; }
.notes .screen-skeleton-bar { inline-size: min(100%, 12rem); block-size: 44px; }
.notes :is(.screen-skeleton-row, .screen-loading-rows > li) {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  min-block-size: 112px; padding-inline: var(--notes-inset); background: none;
}
.notes :is(.screen-skeleton-row, .screen-loading-rows > li)::before,
.notes :is(.screen-skeleton-row, .screen-loading-rows > li)::after {
  content: ""; inline-size: min(56%, 14rem); block-size: 14px; border-radius: var(--capsule-radius); background: var(--disabled);
}
.notes :is(.screen-skeleton-row, .screen-loading-rows > li)::after { inline-size: min(22%, 6rem); block-size: 28px; }

@media (min-width: 760px) {
  .notes li > a, .notes li.notes-columns { grid-template-columns: minmax(0, 1fr) 24rem 20px; column-gap: 20px; }
  .notes li.notes-columns { display: grid; }
  .notes [data-average] { grid-column: 1; grid-row: 2; justify-self: start; }
  .notes [data-marks], .notes-columns [data-marks] { grid-column: 2; grid-row: 1 / span 2; }
  .notes li svg.direction-arrow { grid-row: 1 / span 2; }
}
@media (max-width: 670px) {
  .notes { --notes-inset: 16px; }
  .notes li > a { column-gap: 8px; }
  /* A column is too narrow for the word beside every figure, so all marks stack alike. */
  .notes [data-mark] [data-result] { display: grid; }
}
`

/** A printed page: black on white, with no field, chrome or spinner. */
const paperCss = `:root:root { color-scheme: light; }
  *, *::before, *::after { background: transparent !important; color: CanvasText !important; box-shadow: none !important; }
  :root:root, html body { background: var(--paper) !important; }
  .coast, .masthead, .update-prompt, .demo-banner, .data-region-spinner { display: none !important; }`

/** Guide Map · Relevé: the year on the field, then the period sheets. The page alone injects it. */
export const releveCss = `
html:has(.releve) { --coast-height: 250px; }
html:has(.releve :is([data-summary], .screen-loading, .screen-skeleton)) { --coast-height: 430px; }
.releve {
  position: relative; display: grid; gap: 24px; align-content: start;
  max-inline-size: var(--frame); margin-inline: auto; padding: 18px var(--gutter) 48px;
  --lead-size: 196px;
  --releve-inset: 20px;
}
.releve :is(h2, h3, p, dl, dd) { margin: 0; }
.releve > h1, .releve .screen-skeleton-title {
  position: absolute; inline-size: 1px; block-size: 1px; margin: -1px; padding: 0;
  overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
}
.releve > :is(.data-region, .screen-skeleton, .screen-loading, .state-view, [data-gate]) { inline-size: min(100%, var(--row-measure)); margin-inline: 0; }
.releve h2 { font-size: ${guideType.section.size}px; font-weight: ${guideType.section.weight}; letter-spacing: -0.015em; }
.releve [data-print] { display: grid; gap: 24px; max-inline-size: var(--row-measure); }

/* The answer first: the year in the ink block, the decision under it, each period beside them. */
.releve [data-summary] { display: grid; gap: 16px; }
.releve .releve-year { min-block-size: var(--lead-size); align-content: center; }
.releve p.releve-note { padding: 18px var(--releve-inset); font-weight: 700; }
/* A year MESRS gave no average: the same facts on a plain sheet, with no verdict to colour. */
.releve .releve-plain { display: grid; grid-template-columns: 1fr max-content; gap: 8px 16px; padding: 20px var(--releve-inset); }
.releve-year dt { font-size: 14px; font-weight: 700; }
.releve-year dd { font-weight: 800; }
.releve-year .releve-decision, .releve-plain > dt { grid-column: 1; }
.releve-year .releve-decision ~ dd { justify-self: end; font-size: 20px; text-align: end; }
.releve-year [data-credits] { justify-self: end; font-size: 14px; }
.releve-terms { align-content: center; padding-block: 6px; }
.releve-terms > div { display: grid; grid-template-columns: minmax(0, 1fr) max-content; align-items: center; gap: 4px 12px; padding: 12px var(--releve-inset); }
.releve-terms dt { font-weight: 800; }
.releve-terms dd { justify-self: end; font-weight: 800; }
.releve-terms dd:last-child:not([data-figure]) { grid-column: 1 / -1; justify-self: start; color: var(--secondary); font-size: 13px; font-weight: 600; }

/* Pass and fail are washes with their word, as on Notes. */
.releve :is(table, .releve-terms, .releve-simulator) [data-result] {
  display: inline-flex; justify-content: center; align-items: baseline; column-gap: 6px;
  padding: 3px 10px; border-radius: ${guideRadii.row}px; color: var(--ink); font-weight: 800; white-space: nowrap;
}
.releve :is(table, .releve-terms, .releve-simulator) [data-result="pass"] { background: color-mix(in srgb, var(--land) ${guideTints.current}%, var(--surface)); }
.releve :is(table, .releve-terms, .releve-simulator) [data-result="fail"] { background: color-mix(in srgb, var(--coral) ${guideTints.fail}%, var(--surface)); }
.releve .grade-word { font-size: 13px; }

/* One sheet per period, its table ruled row by row. */
.releve [data-periods] { display: grid; gap: 14px; }
.releve [data-period] { display: grid; gap: 8px; padding-block: 16px 8px; overflow: hidden; }
.releve h3 { font-size: 17px; font-weight: 800; }
.releve [data-period] h3 { padding-inline: var(--releve-inset); }
.releve h3 > span { color: var(--secondary); font-size: 14px; font-weight: 600; }
.releve table { inline-size: 100%; border-collapse: collapse; font-size: 15px; line-height: 1.35; }
.releve :is(th, td) { padding: 9px 6px; text-align: end; vertical-align: middle; }
.releve tr > :first-child { padding-inline-start: var(--releve-inset); text-align: start; }
.releve tr > :last-child { padding-inline-end: var(--releve-inset); }
.releve thead th { color: var(--secondary); font-size: 12px; font-weight: 700; white-space: nowrap; }
/* The figure columns shrink to their headers and figures; the module name takes the rest. */
.releve thead th + th { inline-size: 1%; }
.releve abbr { text-decoration: none; }
.releve tbody tr > * { border-block-start: 1px solid var(--rule); }
.releve tbody th { font-weight: 600; overflow-wrap: anywhere; }
.releve td { font-weight: 800; white-space: nowrap; }
.releve [data-subtotal] > * { background: color-mix(in srgb, var(--ink) 8%, var(--surface)); font-weight: 800; }
.releve [data-subtotal] th > span { color: var(--secondary); font-weight: 600; }

.releve-actions { display: flex; flex-wrap: wrap; gap: 10px; }
.releve :is(.releve-actions, .releve-simulator) button, .releve [data-gate] a {
  display: inline-flex; align-items: center; justify-content: center; min-block-size: 44px; padding-inline: 20px;
  border: 0; border-radius: var(--capsule-radius); background: var(--action); color: var(--on-action);
  font: inherit; font-size: 15px; font-weight: 800; cursor: pointer; text-decoration: none;
}
.releve :is(.releve-actions, .releve-simulator) button:hover { background: var(--action-hover); }
.releve :is(.releve-actions button[data-secondary], .releve-simulator button) {
  background: var(--surface); color: var(--ink); box-shadow: inset 0 0 0 1px var(--control-border);
}
.releve :is(.releve-actions button[data-secondary], .releve-simulator button):hover { background: var(--selection); }
.releve :is(.releve-actions, .releve-simulator) button:disabled { background: var(--disabled); color: var(--secondary); cursor: not-allowed; }

.releve-simulator { display: grid; gap: 14px; }
.releve-simulator-header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 12px; padding: 18px var(--releve-inset); }
.releve-simulator-header p { margin-block-start: 4px; color: var(--secondary); font-size: 14px; }
.releve-simulator-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.releve-simulator-period { display: grid; gap: 12px; padding: 16px var(--releve-inset); }
.releve-simulator-unit { display: grid; gap: 4px; }
.releve-simulator-unit-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 6px 12px; border-block-end: 1px solid var(--rule); padding-block-end: 8px; font-size: 15px; }
.releve-simulator-unit ul { list-style: none; margin: 0; padding: 0; }
.releve-simulator-unit li { display: grid; grid-template-columns: minmax(0, 1fr) max-content 5.5rem; align-items: center; gap: 10px; padding-block: 8px; }
.releve-simulator-unit label { font-weight: 600; overflow-wrap: anywhere; }
.releve-simulator-unit label > span { color: var(--secondary); font-size: 13px; }
.releve-simulator-unit li [data-result] { grid-column: 2; font-size: 13px; }
.releve-simulator-unit input {
  grid-column: 3; inline-size: 100%; min-block-size: 44px; padding-inline: 14px;
  border: 1px solid var(--control-border); border-radius: var(--capsule-radius);
  background: var(--ground); color: var(--ink); font: inherit; font-weight: 800; font-variant-numeric: tabular-nums;
}

.releve [data-gate] { display: grid; justify-items: start; gap: 12px; padding: 18px var(--releve-inset); border-radius: var(--sheet-radius); background: var(--surface); }

/* Loading holds the finished shape: the year, the ink block, then the sheet. */
.releve :is(.screen-skeleton, .screen-loading) { padding: 0; }
.releve .screen-skeleton-bar, .releve .screen-loading::before { inline-size: min(100%, 12rem); block-size: 44px; }
.releve .screen-skeleton-detail { grid-template-columns: minmax(0, 26rem); }
.releve .screen-skeleton-detail > span:first-child { min-block-size: var(--lead-size); }
.releve .screen-skeleton-detail > span + span { display: none; }
.releve .screen-loading::after {
  content: ""; grid-row: 2; max-inline-size: 26rem; min-block-size: var(--lead-size);
  border-radius: var(--sheet-radius); background: color-mix(in srgb, var(--ink) 8%, transparent);
}
.releve .screen-loading-rows { grid-row: 3; }
/* A year switch already has its picker: no bar of its own, and no empty row where it was. */
.releve .data-region .screen-loading::before { display: none; }
.releve .data-region .screen-loading::after { grid-row: 1; }
.releve .data-region .screen-loading-rows { grid-row: 2; }

@media (min-width: 760px) {
  .releve [data-summary] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .releve [data-summary] > .releve-note { align-self: start; }
  /* Room for the shore between the answer and the tables. */
  .releve [data-periods] { margin-block-start: 16px; }
}
@media (max-width: 670px) {
  .releve { --releve-inset: 16px; }
  .releve :is(th, td) { padding-inline: 4px; }
  /* A column is too narrow for the word beside every figure, so all marks stack alike. */
  .releve [data-period] table [data-result] { display: inline-grid; justify-items: center; padding-inline: 8px; white-space: normal; }
}
/* Paper is plain black on white, whatever the system theme paints. A long transcript
   breaks between rows, and a table carried over repeats its column headers. */
@media print {
  ${paperCss}
  .releve { padding: 0; }
  .releve > h1 { position: static; inline-size: auto; block-size: auto; margin: 0; overflow: visible; clip: auto; font-size: 24px; }
  .releve .year-picker-trigger { display: inline-flex !important; padding: 0; }
  .releve .year-picker-caret { display: none; }
  .releve :is(th, td, .guide-ruled > * + *, .releve-year, .releve-note, .releve-terms, [data-period]) { border-color: CanvasText !important; }
  .releve :is(.releve-year, .releve-note, .releve-terms, [data-period]) { border: 1px solid; border-radius: 0; }
  .releve .guide-ruled > * + * { border-block-start: 1px solid; }
  .releve :is(table, .releve-terms) [data-result] { padding-inline: 0; }
  .releve [data-periods] { break-inside: auto; page-break-inside: auto; }
  .releve h3 { break-after: avoid; page-break-after: avoid; }
  .releve table { overflow: visible; }
  .releve tr { break-inside: avoid; page-break-inside: avoid; }
}
`

/**
 * A timetable row (`SessionLine`): the time, the module by its colour dot, the room. It carries the
 * row's grid, so any screen that lists classes ships it with the Guide Map list that styles it.
 */
export const sessionRowCss = `
.session-row { display: grid; align-items: center; }
.session-time {
  grid-column: 1; grid-row: 1; align-self: stretch;
  display: grid; align-content: center; align-items: baseline; overflow-wrap: anywhere;
}
.session-time[data-clock] { white-space: nowrap; }
.session-info { grid-column: 2; grid-row: 1; display: grid; justify-items: start; gap: 2px; min-inline-size: 0; }
.session-module { color: var(--ink); overflow-wrap: anywhere; }
${moduleDotCss('.session-module')}
.session-day { color: var(--locator-ink); font-size: 14px; font-weight: 800; }
.session-day::first-letter { text-transform: uppercase; }
.session-room { grid-column: 3; grid-row: 1; font-weight: 800; }
/* A phone keeps the room on the module's line, at the far edge, and gives the weekday, the status
   and the kind the whole width: the info's lines become the row's own grid rows. */
@media (max-width: 670px) {
  .session-row { row-gap: 2px; }
  .session-time { grid-row: 1 / span 4; }
  .session-info { display: contents; }
  .session-info > * { grid-column: 2 / span 2; justify-self: start; }
  .session-day { grid-row: 1; }
  .session-status { grid-row: 2; }
  .session-info > .session-module { grid-column: 2; grid-row: 3; }
  .session-kind { grid-row: 4; }
  .session-room { grid-column: 3; grid-row: 3; }
}
`

/** Guide Map · Emploi du temps. */
export const timetableCss = `
html:has(.timetable) { --coast-height: 480px; }
.timetable {
  position: relative; display: grid; gap: 24px; align-content: start;
  max-inline-size: var(--frame); margin-inline: auto; padding: 18px var(--gutter) 48px;
  --lead-size: 132px;
  --timetable-inset: 24px;
}
.timetable :is(h2, p, ul, ol) { margin: 0; }
.timetable :is(.guide-session-list, .screen-loading-rows) { list-style: none; padding: 0; }
.timetable > h1, .timetable .screen-skeleton-title {
  position: absolute; inline-size: 1px; block-size: 1px; margin: -1px; padding: 0;
  overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
}
.timetable > :is(.data-region, .screen-skeleton, .state-view, [data-gate]) { inline-size: min(100%, var(--row-measure)); margin-inline: 0; }
.timetable-lead { display: grid; align-content: center; gap: 12px; min-block-size: var(--lead-size); }
.timetable-lead-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; font-weight: 800; }
.timetable-lead-meta .guide-capsule { padding: 7px 13px; }
.timetable-lead-day::first-letter { text-transform: uppercase; }
.timetable .session-room { max-inline-size: min(28vw, 10rem); overflow-wrap: anywhere; }

.timetable .toolbar { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; }
.timetable :is([role="tablist"], .toolbar [role="group"]) {
  gap: 2px; padding: 3px; border-radius: var(--capsule-radius); background: var(--surface);
}
.timetable .toolbar [role="group"] { display: flex; }
.timetable :where(.toolbar button, [role="tab"], [data-gate] a) {
  min-block-size: 44px; padding-inline: 16px; border: 0; border-radius: var(--capsule-radius);
  background: var(--surface); color: var(--ink); font: inherit; font-size: 15px; font-weight: 800;
}
.timetable :is(.toolbar button, [role="tab"]) { cursor: pointer; }
.timetable :is(.toolbar, [role="tablist"]) button:hover { background: var(--selection); }
.timetable :is(.toolbar, [role="tablist"]) button:is([aria-pressed="true"], [aria-selected="true"]) {
  background: var(--action); color: var(--on-action);
}
.timetable :is(.toolbar, [role="tablist"]) button:focus-visible { position: relative; z-index: 1; outline-offset: 1px; }
.timetable [data-view="day"] { display: grid; gap: 16px; }
.timetable [role="tablist"] {
  display: grid; grid-template-columns: repeat(7, minmax(0, 1fr));
}
.timetable [role="tab"] { min-inline-size: 0; padding: 0; font-size: 14px; text-transform: capitalize; }
.timetable [role="tab"][data-empty] { color: var(--secondary); font-weight: 600; }
/* Today stays underlined while another day is open. */
.timetable [role="tab"][aria-current="date"] {
  text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 4px;
}
.timetable [role="tabpanel"] { display: grid; gap: 10px; }
.timetable :is(.guide-sheet, [data-gate]) { padding: 18px var(--timetable-inset); }
.timetable h2 { font-size: ${guideType.section.size}px; font-weight: ${guideType.section.weight}; }
.timetable h2::first-letter { text-transform: uppercase; }
.timetable [role="tabpanel"] > p { color: var(--secondary); }
.timetable [data-gate] { display: grid; justify-items: start; gap: 12px; border-radius: var(--sheet-radius); background: var(--surface); }
.timetable [data-gate] a { display: inline-flex; align-items: center; background: var(--action); color: var(--on-action); }

.timetable .screen-skeleton { padding: 0; }
.timetable .screen-skeleton::before {
  content: ""; grid-row: 2; border-radius: var(--sheet-radius);
  background: color-mix(in srgb, var(--ink) 8%, transparent);
}
.timetable .screen-skeleton::before, .timetable .guide-skeleton-field { min-block-size: var(--lead-size); }
.timetable .screen-skeleton::after {
  content: ""; grid-row: 3; inline-size: min(100%, 11rem); block-size: 50px;
  border-radius: var(--capsule-radius); background: var(--disabled);
}
.timetable .screen-loading[data-skeleton]::before { inline-size: min(100%, 11rem); block-size: 50px; }
.timetable :is(.screen-loading-rows, .screen-skeleton-rows) {
  position: relative; overflow: visible; margin-block-start: 66px; padding-inline: var(--timetable-inset);
}
/* Reserve the weekday strip above the sheet in both loading frames. */
.timetable :is(.screen-loading-rows, .screen-skeleton-rows)::before {
  content: ""; position: absolute; inset-block-end: calc(100% + 16px); inset-inline: 0;
  block-size: 50px; border-radius: var(--capsule-radius); background: var(--disabled);
}
.timetable :is(.screen-skeleton-row, .screen-loading-rows > li) {
  display: flex; align-items: center; justify-content: space-between; gap: 12px; background: none;
}
.timetable :is(.screen-skeleton-row, .screen-loading-rows > li)::before,
.timetable :is(.screen-skeleton-row, .screen-loading-rows > li)::after {
  content: ""; inline-size: min(56%, 14rem); block-size: 14px; border-radius: var(--capsule-radius); background: var(--disabled);
}
.timetable :is(.screen-skeleton-row, .screen-loading-rows > li)::after { inline-size: min(22%, 5rem); block-size: 28px; }
@media (max-width: 670px) {
  .timetable { --timetable-inset: 16px; }
  .timetable [role="tablist"] { gap: 0; }
  .timetable [role="tab"] { font-size: 13px; }
  .timetable [role="tablist"]:lang(ar) { grid-template-columns: repeat(7, minmax(max-content, 1fr)); }
  .timetable [role="tab"]:lang(ar) { font-size: clamp(10px, 2.85vw, 12px); font-weight: 700; }
  html[lang="ar"]:has(.timetable) .masthead nav a[aria-current] { font-size: clamp(10px, 2.85vw, 12px); white-space: normal; }
}
`

/**
 * The printed MESRS cards, the Student card and the Transport card. A card is a printed object,
 * so it keeps its own colours in both themes and reads no theme token. Every size is a share of
 * the card's own width, with a 9px floor under any text.
 */
/* The sizes suit Alexandria, which runs wider than the card's first face: each name keeps one line. */
export const printCardCss = `
.print-card {
  color-scheme: light;
  --ink: ${printedCardInk.ink};
  --muted: ${printedCardInk.muted};
  position: relative;
  display: block;
  width: 100%;
  aspect-ratio: ${STUDENT_CARD_RATIO};
  margin: 0;
  overflow: hidden;
  border-radius: ${guideRadii.card}px;
  background: ${printedCardInk.ground} url('/card-ground.svg') 0 0 / 100% 100% no-repeat;
  box-shadow: 0 24px 44px -18px rgba(7, 63, 37, 0.55), 0 0 0 1px rgba(0, 0, 0, 0.1);
  container-type: inline-size;
  color: var(--ink);
  font-family: 'Bricolage Grotesque', 'Alexandria', system-ui, sans-serif;
  line-height: 1.3;
  text-rendering: geometricPrecision;
}
.print-card-head {
  position: absolute;
  inset-block-start: 3.4%;
  inset-inline: 20%;
  text-align: center;
  font-size: max(9px, 2.2cqw);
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
  font-size: max(14px, 4.5cqw);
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
  font-size: max(9px, 2.2cqw);
  color: var(--muted);
}
.print-card-fields {
  position: absolute;
  inset-block-start: 30%;
  inset-inline-start: 25%;
  inset-inline-end: 21.5%;
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  column-gap: 1.8cqw;
  row-gap: 1.6cqw;
  margin: 0;
  font-size: max(9px, 2.3cqw);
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
  font-size: max(9.5px, 2.55cqw);
  font-weight: 800;
}
.print-card-year { display: inline-flex; align-items: baseline; gap: 1.2cqw; }
.print-card-number { letter-spacing: 0.08em; }
`

/** The Guide Map surfaces every page ships: the coastline, sheets, capsules, display type and ruled rows. */
export const guideCoreCss = `
/* The coastline: one land field from the top of the page, its edge the only divider. */
.coast {
  position: absolute; inset-block-start: 0; inset-inline-start: 0; z-index: 0;
  inline-size: calc(50vw + 150px); block-size: var(--coast-height); pointer-events: none;
  color: var(--land); transform-origin: 0 0;
}
[dir="rtl"] .coast { transform-origin: 100% 0; }
.coast svg { display: block; inline-size: 100%; block-size: 100%; }
.coast-phone { display: none; }
@media (max-width: 670px) { .coast { inline-size: 100%; } .coast-wide { display: none; } .coast-phone { display: inline; } }
[dir="rtl"] .coast svg { transform: scaleX(-1); }

/* Surfaces and capsule colours. */
.guide-sheet { border: 0; border-radius: var(--sheet-radius); background: var(--surface); }
.guide-capsule { border-radius: var(--capsule-radius); font-size: ${guideType.label.size}px; font-weight: ${guideType.label.weight}; }
.guide-capsule[data-tone] { color: var(--on-bright); }
.guide-capsule[data-tone="neutral"] { background: var(--surface); color: var(--ink); }
.guide-capsule[data-tone="room"] { background: var(--pond); color: var(--on-bright); }
.guide-capsule[data-tone="account"] { background: var(--sun); }
.guide-capsule[data-tone="kind"] { background: var(--lilac); }
.guide-capsule[data-tone="pass"] { background: var(--land-bright); }
.guide-capsule:is([data-tone="exam"], [data-tone="fail"]) { background: var(--coral); }

.guide-display {
  max-inline-size: 16ch; font-size: ${fluidPx(guideType.display.size)}; font-weight: ${guideType.display.weight};
  line-height: ${guideType.display.lineHeight}; letter-spacing: ${guideType.display.tracking}em; padding-block-end: 0.06em; text-wrap: balance; overflow-wrap: anywhere;
}
html[lang="ar"] .guide-display { line-height: ${guideType.arabic.displayLineHeight}; letter-spacing: ${guideType.arabic.tracking}; }

.guide-ruled { --row-rule-inset: 0px; display: grid; }
.guide-ruled > * { position: relative; }
/* A straight rule between rows, inset to the text; none touches a tinted row. */
.guide-ruled > * + *::before {
  content: ""; position: absolute; inset-block-start: 0; inset-inline: var(--row-rule-inset); block-size: 1px; background: var(--rule);
}
.guide-cached {
  justify-self: start; padding: 6px 14px; border-radius: var(--capsule-radius);
  background: var(--surface); color: var(--ink); font-size: ${guideType.label.size}px; font-weight: 700;
}
.guide-skeleton-field { border-radius: var(--sheet-radius); background: color-mix(in srgb, var(--ink) 8%, transparent); }
`

/** What lists classes, an exam or an average adds: the timetable row, the coral and ink blocks. */
const guideBlocksCss = `${sessionRowCss}
.guide-session-list .session-room { border-radius: var(--capsule-radius); font-size: ${guideType.label.size}px; font-weight: ${guideType.label.weight}; }
.guide-session-list .session-row .session-room { background: var(--pond); color: var(--on-bright); }
.guide-session-list { --row-rule-inset: 10px; }
.guide-session-list .session-row {
  grid-template-columns: 5.25rem minmax(0, 1fr) max-content; column-gap: 14px;
  margin-inline: -10px; padding: ${guideSpacing.sm}px 10px; border-radius: ${guideRadii.row}px;
}
.guide-session-list .session-row[aria-current="time"] { background: color-mix(in srgb, var(--land) ${guideTints.current}%, var(--surface)); }
.guide-session-list .session-row:has(.session-status[data-status="next"]) { background: color-mix(in srgb, var(--lilac) var(--tint-next), var(--surface)); }
.guide-session-list .session-row:is([aria-current="time"], :has(.session-status[data-status="next"]))::before,
.guide-session-list .session-row:is([aria-current="time"], :has(.session-status[data-status="next"])) + .session-row::before { display: none; }
.guide-session-list .session-time {
  grid-auto-flow: row; justify-content: start;
  color: var(--ink); font-size: ${guideType.time.size}px; line-height: ${guideType.time.lineHeight};
}
.guide-session-list .session-time strong { font-weight: ${guideType.time.weight}; letter-spacing: ${guideType.time.tracking}em; }
.guide-session-list .session-time span { color: var(--secondary); font-size: ${guideType.meta.size}px; font-weight: ${guideType.meta.weight}; }
.guide-session-list .session-module { font-size: ${guideType.body.size}px; font-weight: 800; letter-spacing: -0.01em; }
.guide-session-list .session-kind { color: var(--secondary); font-size: ${guideType.label.size}px; }
.guide-session-list .session-status {
  position: absolute; inline-size: 1px; block-size: 1px; margin: -1px; padding: 0;
  overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
}
.guide-session-list .session-room { display: inline-flex; align-items: baseline; gap: 0.35em; padding: 6px 12px; }
.guide-session-list .session-room > span { font-weight: 600; }

/* The next exam: the one coral block, its countdown in figures you can read across a room. */
.guide-exam {
  display: grid; gap: 14px; padding: 22px ${guideSpacing.xl}px ${guideSpacing.xl}px; border-radius: ${guideRadii.block}px; border-end-start-radius: ${guideRadii.tuck}px;
  background: var(--coral); color: var(--on-bright);
}
.exam-panel { display: grid; gap: 18px; }
.exam-info { display: grid; gap: 6px; }
.exam-info strong { display: flex; align-items: baseline; font-size: ${fluidPx(guideType.blockTitle.size)}; font-weight: ${guideType.blockTitle.weight}; line-height: ${guideType.blockTitle.lineHeight}; letter-spacing: ${guideType.blockTitle.tracking}em; }
.exam-info [data-dot] { display: none; }
.exam-info p { display: flex; align-items: center; gap: 8px; margin: 0; font-size: ${guideType.control.size}px; font-weight: 600; }
.exam-info svg { inline-size: 18px; block-size: 18px; }
.countdown { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 16px; }
.countdown-lead { font-size: ${guideType.lead.size}px; font-weight: ${guideType.lead.weight}; }
.countdown-units { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 18px; }
.countdown-units > div { display: flex; align-items: baseline; gap: 5px; }
.countdown-units bdi {
  font-size: ${fluidPx(guideType.countdown.size)}; font-weight: ${guideType.countdown.weight}; line-height: ${guideType.countdown.lineHeight}; letter-spacing: ${guideType.countdown.tracking}em;
  font-variant-numeric: tabular-nums;
}
.countdown-units span { font-size: ${guideType.lead.size}px; font-weight: 700; }

@media (prefers-color-scheme: dark) {
  .guide-average { box-shadow: inset 0 0 0 1px var(--rule); }
  .average-link { box-shadow: inset 0 0 0 1px var(--control-border); }
}

/* The semester average: the one ink block, its figure in land when it passes and coral when not. */
.guide-average {
  display: grid; grid-template-columns: minmax(0, 1fr) max-content; align-items: end; gap: 10px 16px;
  padding: ${guideSpacing.lg}px ${guideSpacing.xl}px 22px; border-radius: ${guideRadii.block}px; border-start-end-radius: ${guideRadii.tuck}px; background: var(--bar); color: var(--on-bar);
}
.guide-average :is(h2, .average-title) { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 2px 10px; margin: 0; font-size: ${guideType.lead.size}px; font-weight: ${guideType.lead.weight}; }
.average-period { font-weight: 600; opacity: 0.78; }
.average-figure { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; margin: 0; }
.average-figure [data-result] {
  font-size: ${fluidPx(guideType.average.size)}; font-weight: ${guideType.average.weight}; line-height: ${guideType.average.lineHeight}; letter-spacing: ${guideType.average.tracking}em;
  font-variant-numeric: tabular-nums;
}
.guide-average[data-result="pass"] .average-figure [data-result] { color: var(--land-bright); }
.guide-average[data-result="fail"] .average-figure [data-result] { color: var(--coral); }
.average-verdict { padding: 5px 12px; }
.average-link {
  display: inline-flex; align-items: center; gap: 8px; min-block-size: 44px; padding-inline: 16px 12px;
  background: var(--surface); color: var(--ink); font-size: ${guideType.control.size}px; font-weight: ${guideType.control.weight}; text-decoration: none;
}
.average-link svg { inline-size: 18px; block-size: 18px; }

@media (max-width: 670px) {
  .guide-session-list .session-row { grid-template-columns: 4.5rem minmax(0, 1fr) max-content; column-gap: 10px; margin-inline: -6px; padding-inline: 6px; }
  .guide-session-list .session-time { grid-row: 1 / span 4; font-size: ${guideType.lead.size}px; }
  .guide-session-list .session-row:not([aria-current="time"]) .session-room { padding-inline: 10px; }
  .guide-session-list .session-room > span { position: absolute; inline-size: 1px; block-size: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .guide-exam { padding: 20px; border-radius: ${guideRadii.blockPhone}px; border-end-start-radius: ${guideRadii.tuck}px; }
  .guide-average { padding: 16px 20px 18px; border-radius: ${guideRadii.blockPhone}px; border-start-end-radius: ${guideRadii.tuck}px; }
}
html[lang="ar"] :is(.exam-info strong, .countdown-units bdi, .guide-session-list .session-module) { letter-spacing: 0; }
`

/** The whole Guide Map, for the screens that draw those blocks. */
export const guideMapCss = `${guideCoreCss}${guideBlocksCss}`

/** A screen with no class, exam or average ships the core alone. */
export const shipsGuideBlocks = (screen: ScreenName): boolean =>
  ![
    'signIn',
    'terms',
    'cards',
    'profile',
    'discharge',
    'situation',
    'enrollments',
    'transport',
    'accommodation',
  ].includes(screen)

/**
 * Accueil in the Guide Map: the land field under the masthead carries who this is and the class
 * happening now, set as display type with its room and the time left; today's classes follow on
 * one sheet, the next exam is the coral block beside them, then the announcements and the
 * service directory as capsule-headed groups. Logical properties only, so Arabic mirrors.
 */
export const accueilCss = `
/* The page: who and the year, then today's field and the exam beside it. */
.home-layout {
  position: relative; z-index: 1; display: grid; gap: ${guideSpacing.stack}px; max-inline-size: var(--frame); margin-inline: auto;
  padding: 18px var(--gutter) 40px;
}
.home-layout.home-services { padding-block: 8px 64px; }
/* The service rows wait under the field until it settles, so it never pushes them down. Past the
   wait they show whatever the field is doing. */
html:has(main.home-layout:is([data-state="loading"], [data-field="settling"])) .home-services {
  animation: services-hold ${guideMotion.placeholderDelay + 800}ms step-end both;
}
@keyframes services-hold { from { visibility: hidden; } to { visibility: visible; } }
/* The terms in front of Accueil stand on a field that ends above the directory's rows. */
html:has(.home-layout .cgu-card) { --coast-height: 390px; }
.home-heading { display: flex; justify-content: flex-start; }
.home-heading h1, .home-layout .screen-skeleton-title {
  position: absolute; inline-size: 1px; block-size: 1px; margin: -1px; padding: 0;
  overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
}
.accueil-year-placeholder { display: inline-block; inline-size: 13rem; block-size: 44px; border-radius: ${guideRadii.capsule}px; background: var(--disabled); }
.home-layout > .today {
  display: grid; grid-template-columns: minmax(0, 1fr); gap: ${guideSpacing.stackPhone}px; align-items: start;
}
.today-who {
  display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 2px 16px;
}
.today-name { font-size: ${guideType.name.size}px; font-weight: ${guideType.name.weight}; line-height: ${guideType.name.lineHeight}; letter-spacing: ${guideType.name.tracking}em; }
.today-where { grid-column: 1; display: flex; flex-wrap: wrap; gap: 0 12px; color: var(--ink); font-size: ${guideType.label.size}px; font-weight: 600; }
.today-cards {
  grid-column: 2; grid-row: 1 / span 2;
  display: inline-flex; align-items: center; gap: 10px; min-block-size: 44px;
  padding-inline: 18px 6px; font-size: ${guideType.control.size}px; font-weight: ${guideType.control.weight}; text-decoration: none;
}
.today-cards .direction-arrow {
  inline-size: 32px; block-size: 32px; padding: 8px; border-radius: 50%; background: var(--action); color: var(--on-action);
  transition: transform ${guideMotion.turn}ms var(--ease-out);
}
@media (hover: hover) { .today-cards:hover .direction-arrow { transform: translateX(3px); } [dir="rtl"] .today-cards:hover .direction-arrow { transform: scaleX(-1) translateX(3px); } }

/* Now: the class in progress, or today's next one, as the page's display type. */
.now { display: grid; justify-items: start; gap: 16px; padding-block: 6px 4px; }
.now-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; max-inline-size: none; }
.now-meta > .guide-capsule, .now-meta > .now-until {
  display: inline-flex; align-items: center; gap: 0.35em; min-block-size: 36px; padding-inline: 14px;
  font-size: ${guideType.control.size}px; font-weight: ${guideType.control.weight};
}
.now-status[data-status="now"] { background: var(--ink); color: var(--ground); }
.now-status[data-status="now"]::before {
  content: ""; inline-size: 8px; block-size: 8px; border-radius: 50%; background: var(--land);
}
.now-status[data-status="next"] { background: var(--surface); color: var(--ink); }
.now-meta [data-tone="room"] > span { font-weight: 600; }
.now-meta > .now-until { background: transparent; color: var(--ink); padding-inline: 4px; }
.now-track { inline-size: min(100%, 36rem); display: grid; gap: 8px; }
.now-bar { --share: 0; block-size: 12px; border-radius: ${guideRadii.capsule}px; background: color-mix(in srgb, var(--ink) 16%, transparent); overflow: hidden; }
.now-bar > span {
  display: block; block-size: 100%; border-radius: inherit; background: var(--ink);
  transform-origin: 0 50%; transform: scaleX(var(--share, 0));
  animation: bar-fill ${guideMotion.fill}ms var(--ease-out) ${guideMotion.fillDelay}ms both; transition: transform 900ms linear;
}
[dir="rtl"] .now-bar > span { transform-origin: 100% 50%; }
@keyframes bar-fill { from { transform: scaleX(0); } }
.now-times { display: flex; justify-content: space-between; gap: 12px; font-size: ${guideType.label.size}px; font-weight: 700; }
.now-times strong { font-weight: 800; }

/* Today's classes: one sheet, rows divided by a rule; the class in progress takes the land. */
.today > .classes { padding: 18px ${guideSpacing.lg}px ${guideSpacing.xs}px; }
.section-heading { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 14px; margin-block-end: 6px; }
.section-heading h2 { font-size: ${guideType.section.size}px; font-weight: ${guideType.section.weight}; letter-spacing: ${guideType.section.tracking}em; }
.section-heading p { display: flex; align-items: center; gap: 8px; margin: 0; color: var(--secondary); font-size: ${guideType.label.size}px; font-weight: 600; }
.section-heading p::first-letter { text-transform: uppercase; }
.section-heading svg { inline-size: 17px; block-size: 17px; }
/* Notices and states sit on the same sheet the classes use. */
.accueil-announcements { display: grid; gap: 10px; padding: 20px 22px; --sheet-radius: ${guideRadii.sheet}px; }
.accueil-announcements h2 { font-size: ${guideType.section.size}px; font-weight: ${guideType.section.weight}; letter-spacing: ${guideType.section.tracking}em; }
.accueil-announcements ul { display: grid; }
.accueil-announcements li { display: grid; gap: 2px; padding-block: 10px; }
.accueil-announcements li + li { border-block-start: 1px solid var(--rule); }
.accueil-announcements li strong { font-weight: 800; }
.accueil-announcements li span { color: var(--secondary); font-size: ${guideType.control.size}px; }
.accueil-announcements [role="alert"] { padding-inline: 14px; }
.identity-placeholder { display: block; block-size: 13rem; --sheet-radius: ${guideRadii.sheet}px; }

/* The directory's groups mix services, so their headings use neutral capsules. */
.service-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr)); align-items: start; gap: ${guideSpacing.stack}px ${guideSpacing.xl}px; }
.service-group { min-inline-size: 0; }
.service-group ul { margin: 0; padding: 0; list-style: none; }
.service-group :is(h2, h3) {
  display: inline-flex; align-items: center; min-block-size: 34px; margin-block-end: 6px; padding-inline: 14px;
}
.service-group a {
  display: flex; align-items: center; gap: 12px; min-block-size: 52px; padding-inline: 4px;
  border-block-end: 1px solid var(--rule); color: var(--ink);
  font-size: ${guideType.body.size}px; font-weight: 700; text-decoration: none;
}
.service-group[data-single] { padding-block-start: 40px; }
.service-group svg { inline-size: 20px; block-size: 20px; }
.service-group .direction-arrow { margin-inline-start: auto; transition: transform ${guideMotion.turn}ms var(--ease-out); }
@media (hover: hover) {
  .service-group a:hover .direction-arrow { transform: translateX(4px); }
  [dir="rtl"] .service-group a:hover .direction-arrow { transform: scaleX(-1) translateX(4px); }
}

@media (min-width: 960px) {
  .home-layout > .today {
    grid-template-columns: minmax(0, 1.55fr) minmax(19rem, 1fr); column-gap: clamp(28px, 4vw, 64px);
    grid-template-areas: "who exam" "now exam" "now average" "classes notes";
  }
  .today-who { grid-area: who; }
  .today > .now { grid-area: now; }
  .today > .classes { grid-area: classes; }
  .today > .exam { grid-area: exam; align-self: start; }
  .today > .average { grid-area: average; align-self: start; }
  .today > .accueil-announcements { grid-area: notes; }
  .today:not(:has(> .exam, > .accueil-announcements)) { grid-template-columns: minmax(0, 52rem); }
  .home-layout > .accueil-announcements { max-inline-size: 52rem; }
  /* Three named groups across, and the one-row account group under the last of them. */
  .service-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); row-gap: 0; }
  .service-group:nth-child(1) { grid-area: 1 / 1; }
  .service-group:nth-child(2) { grid-area: 1 / 2; }
  .service-group:nth-child(3) { grid-area: 1 / 3; }
  /* Vie universitaire is two rows to Administration's three: the account row takes the third. */
  .service-group[data-single] { grid-column: 3; grid-row: 1; align-self: end; padding-block-start: 0; }
}

@media (max-width: 670px) {
  .today-who { grid-template-columns: minmax(0, 1fr); }
  .today-cards { grid-column: 1; grid-row: auto; justify-self: start; margin-block-start: 8px; }
  .today > .exam { order: 1; }
  .today > .average { order: 2; }
  .today > .classes { order: 3; }
  .today > .accueil-announcements { order: 4; }
  .home-layout { gap: ${guideSpacing.stackPhone}px; padding-block-start: 10px; }
  .today > .classes { padding: ${guideSpacing.md}px 14px 6px; }
  /* The figure and its verdict stay on one line beside the link, in Arabic too. */
  .average-figure { flex-wrap: nowrap; gap: 10px; }
  .average-figure [data-result] { font-size: 44px; }
  .service-grid { grid-template-columns: 1fr; gap: ${guideSpacing.stackPhone}px; }
  /* The account row continues Vie universitaire's rhythm: no group gap above it. */
  .service-group[data-single] { padding-block-start: 0; margin-block-start: -${guideSpacing.stackPhone}px; }
}
html[lang="ar"] :is(.today-name, .section-heading h2) { letter-spacing: 0; }
`

/** Guide Map · Cartes: the year and the student's name on the field, the printed cards beside them. */
export const cartesCss = `
html:has(.cartes) { --coast-height: 250px; }
html:has(.cartes :is(.cartes-name, .screen-loading, .screen-skeleton)) { --coast-height: 420px; }
.cartes { position: relative; padding: 18px var(--gutter) 48px; color: var(--ink); }
.cartes-inner {
  display: grid; grid-template-columns: minmax(0, 1fr); gap: 24px; align-content: start;
  max-inline-size: var(--frame); margin-inline: auto;
}
.cartes :is(h2, p) { margin: 0; }
${hiddenTitleCss('.cartes', '.cartes-title')}
.cartes h2 { font-size: 19px; font-weight: 800; line-height: 1.25; }
/* The cards keep their own measure: they are printed objects, and the crest is drawn at 2× 16%
   of 40 rem. */
.cartes-stack { display: grid; gap: 24px; inline-size: 100%; max-inline-size: 40rem; }
.cartes-card { display: grid; gap: 12px; }
.cartes-panel { display: flex; align-items: center; gap: 20px; padding: 20px; }
.cartes-panel-qr { inline-size: 7rem; flex: none; padding: 0.5rem; border-radius: 8px; background: var(--paper); box-shadow: inset 0 0 0 1px var(--rule); }
.cartes-panel-qr img { display: block; inline-size: 100%; block-size: auto; }
.cartes-panel-pending { display: block; aspect-ratio: 1; border-radius: 2px; background: var(--disabled); }
.cartes-panel-none {
  display: grid; min-block-size: 6rem; place-items: center; padding: 0.5rem;
  border-radius: 8px; background: var(--locator); color: var(--locator-ink);
  font-size: 12px; font-weight: 700; text-align: center;
}
.cartes-panel-body { min-inline-size: 0; }
.cartes-panel-body .cartes-panel-detail { margin-block-start: 4px; color: var(--secondary); font-size: 14px; font-weight: 600; }
.cartes-gate { display: grid; justify-items: start; gap: 12px; max-inline-size: 40rem; padding: 18px 24px; font-weight: 700; }
.cartes-gate a {
  display: inline-flex; align-items: center; min-block-size: 44px; padding-inline: 16px; border-radius: var(--capsule-radius);
  background: var(--action); color: var(--on-action); font-weight: 800; text-decoration: none;
}

/* Loading and the gate's first paint hold the finished shape: the year, the name, then the pile. */
.cartes :is(.screen-loading, .screen-skeleton) {
  grid-template-columns: minmax(0, 1fr); align-content: start; max-inline-size: var(--frame); padding: 0;
}
.cartes :is(.screen-loading, .screen-skeleton)::before {
  content: ""; inline-size: min(100%, 13rem); block-size: 44px; border-radius: var(--capsule-radius); background: var(--disabled);
}
.cartes .screen-loading-title, .cartes .screen-skeleton::after {
  content: ""; grid-row: 2; inline-size: min(100%, 22rem); block-size: 72px;
  border-radius: var(--sheet-radius); background: color-mix(in srgb, var(--ink) 8%, transparent);
}
.cartes :is(.screen-loading-card, .screen-skeleton-card, .screen-skeleton-panel) { inline-size: 100%; max-inline-size: 40rem; }
.cartes :is(.screen-loading-card, .screen-skeleton-card) { margin-block-start: 36px; }

@media (min-width: 1100px) {
  .cartes-inner, .cartes :is(.screen-loading, .screen-skeleton) {
    grid-template-columns: minmax(0, 1fr) 40rem; grid-template-rows: auto auto 1fr; column-gap: clamp(28px, 4vw, 56px);
  }
  .cartes-inner > :is(.year-bar, .cartes-name) { grid-column: 1; align-self: start; }
  .cartes-inner > .cartes-stack { grid-column: 2; grid-row: 1 / span 3; }
  .cartes-inner > .screen-loading { grid-column: 1 / -1; }
  .cartes-inner > .cartes-gate { grid-column: 1 / -1; }
  .cartes :is(.screen-loading-card, .screen-skeleton-card) { grid-column: 2; grid-row: 1 / span 3; margin-block-start: 0; }
  .cartes .screen-skeleton-panel { grid-column: 2; }
}
/* On paper the cards stand alone: white, dark type whatever the theme, no field or controls. */
@media print {
  :root:root { color-scheme: light; }
  html body { background: var(--paper); }
  .coast, .masthead, .update-prompt, .demo-banner, .cartes .year-bar { display: none !important; }
  .cartes, .cartes .cartes-panel-detail { color: CanvasText; }
  .cartes .guide-sheet { background: none; }
}
`

/** Guide Map · Profil: the student's name on the field, the record and the settings on ruled sheets. */
export const profilCss = `
html:has(.profil) { --coast-height: 230px; }
html:has(.profil :is(.profil-who, .guide-skeleton-field, .screen-skeleton)) { --coast-height: 370px; }
.profil {
  position: relative; display: grid; grid-template-columns: minmax(0, var(--row-measure)); gap: 16px; align-content: start;
  max-inline-size: var(--frame); margin-inline: auto; padding: 18px var(--gutter) 48px; color: var(--ink);
}
.profil :is(h2, p, dl, dd) { margin: 0; }
${hiddenTitleCss('.profil', '> h1')}

/* Only ink on the field: the secondary grey does not read on land. */
.profil-identity { display: grid; gap: 24px; }
.profil-who { display: grid; justify-items: start; gap: 14px; padding-block: 6px 8px; color: var(--ink); }
.profil-who :is(img, [data-initials]) { order: -1; inline-size: 96px; block-size: 96px; border-radius: 50%; }
.profil-who img { object-fit: cover; }
.profil-who [data-initials] { display: grid; place-items: center; background: var(--surface); font-size: 30px; font-weight: 800; }
.profil-who p { font-size: 14px; font-weight: 700; }

.profil-details, .profil-settings { padding: 4px 20px; }
.profil-details > div, .profil-settings > p {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 16px;
  min-block-size: 64px; padding-block: 10px;
}
.profil-settings > p { max-inline-size: none; flex-wrap: nowrap; }
.profil-twofactor a { min-inline-size: 0; }
.profil [data-two-factor] { flex: none; }
.profil dt { color: var(--secondary); font-size: 14px; font-weight: 700; }
.profil dd { font-weight: 800; text-align: end; overflow-wrap: anywhere; }
.profil-twofactor a { display: inline-flex; align-items: center; min-block-size: 44px; font-weight: 800; }
.profil [data-two-factor] { padding: 4px 12px; border-radius: var(--capsule-radius); background: var(--ground); font-size: 14px; font-weight: 800; }
.profil [data-two-factor="on"] { background: var(--ink); color: var(--ground); }
.profil-language label { font-weight: 800; }
${pickerCss('.profil', 'var(--ground)', 'var(--selection)')}

.profil button {
  justify-self: start; min-block-size: 44px; padding-inline: 20px; border: 0; border-radius: var(--capsule-radius);
  background: var(--action); color: var(--on-action); font: inherit; font-size: 15px; font-weight: 800; cursor: pointer;
}
.profil button:hover { background: var(--action-hover); }
.profil button:disabled { background: var(--disabled); color: var(--secondary); cursor: not-allowed; }
.profil-sign-out { display: flex; flex-wrap: wrap; gap: 10px; padding: 20px; }
.profil-sign-out :is(h2, p) { flex-basis: 100%; }
.profil-sign-out h2 { font-size: 19px; font-weight: 800; }
.profil-sign-out button:nth-of-type(2) { background: var(--ground); color: var(--ink); }
.profil-sign-out button:nth-of-type(2):hover { background: var(--selection); }
.profil-sign-out [role="status"] { font-weight: 700; }

/* Loading and the gate's first paint hold the finished shape: the name, the record, the settings. */
.profil :is(.screen-skeleton, .screen-loading) { padding: 0; }
.profil .screen-loading::before, .profil .screen-skeleton-bar, .profil .screen-skeleton-row:nth-child(n+4) { display: none; }
.profil .guide-skeleton-field, .profil .screen-skeleton::before { content: ""; min-block-size: 190px; border-radius: var(--sheet-radius); background: color-mix(in srgb, var(--ink) 8%, transparent); }
.profil :is(.screen-loading-rows > li, .screen-skeleton-row) { min-block-size: 64px; }
/* The gate draws one list: its first row stands alone, as the record does above the settings. */
.profil .screen-skeleton-rows { overflow: visible; background: none; }
.profil .screen-skeleton-row { background-color: var(--surface); }
.profil .screen-skeleton-row:first-child { margin-block-end: 16px; border-radius: var(--sheet-radius); }
.profil .screen-skeleton-row:nth-child(2) { border-block-start: 0; border-radius: var(--sheet-radius) var(--sheet-radius) 0 0; }
.profil .screen-skeleton-row:nth-child(3) { border-radius: 0 0 var(--sheet-radius) var(--sheet-radius); }
.profil[data-state="loading"] > .screen-loading:last-of-type::after { content: ""; inline-size: 10rem; block-size: 44px; border-radius: var(--capsule-radius); background: var(--disabled); }
`

/** Guide Map · Grade detail: the module and its marks on the field, the appeal on a sheet. */
export const gradeDetailCss = `
html:has(.grade-detail) { --coast-height: 300px; }
html:has(.grade-detail :is(.grade-fiche, .guide-skeleton-field, .screen-skeleton)) { --coast-height: 640px; }
.grade-detail {
  position: relative; display: grid; gap: 24px; align-content: start;
  max-inline-size: var(--frame); margin-inline: auto; padding: 18px var(--gutter) 48px;
}
.grade-detail :is(h2, p, dl, dd) { margin: 0; }
.grade-detail > h1, .grade-detail .screen-skeleton-title {
  position: absolute; inline-size: 1px; block-size: 1px; margin: -1px; padding: 0;
  overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
}
.grade-detail > :is(.grade-toolbar, .data-region, .screen-skeleton, .state-view) { inline-size: min(100%, var(--row-measure)); }
.grade-toolbar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; }
.grade-back { display: inline-flex; align-items: center; gap: 8px; min-block-size: 44px; padding-inline: 16px; text-decoration: none; }
[dir="rtl"] .grade-back span { transform: scaleX(-1); }
.grade-toolbar [data-gate] { display: grid; flex-basis: 100%; justify-items: start; gap: 12px; padding: 18px 24px; border-radius: var(--sheet-radius); background: var(--surface); }
.grade-toolbar [data-gate] a { display: inline-flex; align-items: center; min-block-size: 44px; padding-inline: 16px; border-radius: var(--capsule-radius); background: var(--action); color: var(--on-action); font-weight: 800; text-decoration: none; }

.grade-fiche { display: grid; justify-items: start; gap: 16px; }
${moduleDotCss('.grade-title')}
.grade-title [data-dot] { inline-size: 0.3em; block-size: 0.3em; margin-inline-end: 0.18em; }
.grade-code { font-size: 14px; font-weight: 800; }
/* The two columns share their label row, so a name that wraps never drops one mark below the other. */
.grade-scores { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 16px; justify-self: stretch; }
.grade-score { display: grid; grid-row: span 2; grid-template-rows: subgrid; }
.grade-score-label { font-size: 17px; font-weight: 800; }
.grade-out-of { display: inline-block; font-size: 14px; font-weight: 600; }
.grade-score-value { display: flex; flex-wrap: wrap; align-content: start; gap: 12px 20px; }
/* The score is a left-to-right number; in Arabic it still sits at the reading edge. */
[dir="rtl"] .grade-score-value { justify-content: flex-end; }
.grade-detail [data-result] { display: inline-grid; justify-items: start; gap: 8px; color: var(--ink); font-size: clamp(56px, 9vw, 104px); font-weight: 800; line-height: 0.9; letter-spacing: -0.04em; }
[dir="rtl"] .grade-detail [data-result] { justify-items: end; }
.grade-detail .grade-word { padding: 5px 12px; border-radius: var(--capsule-radius); font-size: 14px; line-height: 1.45; letter-spacing: 0; }
.grade-detail [data-result="pass"] .grade-word { background: var(--bar); color: var(--land-bright); }
.grade-detail [data-result="fail"] .grade-word { background: var(--coral); color: var(--on-bright); }
.grade-detail [data-quiet] { font-size: 20px; font-weight: 800; }
.grade-coefficient { display: flex; align-items: baseline; gap: 10px; padding: 6px 16px; border-radius: var(--capsule-radius); background: var(--surface); font-weight: 800; }
.grade-coefficient dt { font-size: 14px; }

.grade-appeal { display: grid; gap: 10px; padding: 20px 24px 24px; }
.grade-appeal h2 { font-size: 19px; font-weight: 800; }
.grade-appeal div[data-appeal-confirm], .grade-appeal div[data-appeal-unconfirmed] { display: grid; gap: 10px; }
.grade-appeal fieldset { margin: 0; padding: 0; border: 0; }
.grade-appeal legend { padding: 0; font-size: 14px; font-weight: 800; }
.grade-appeal label { display: flex; align-items: center; gap: 10px; min-block-size: 44px; font-weight: 700; cursor: pointer; }
.grade-appeal label + label { border-block-start: 1px solid var(--rule); }
.grade-appeal input { inline-size: 20px; block-size: 20px; margin: 0; accent-color: var(--action); }
.grade-appeal button { min-block-size: 44px; padding-inline: 20px; border: 0; border-radius: var(--capsule-radius); background: var(--action); color: var(--on-action); font: inherit; font-weight: 800; cursor: pointer; }
.grade-appeal button:hover { background: var(--action-hover); }
.grade-appeal button:disabled { background: var(--disabled); color: var(--secondary); cursor: not-allowed; }
.grade-appeal .grade-appeal-cancel { background: var(--ground); color: var(--ink); }
.grade-appeal .grade-appeal-cancel:hover { background: var(--selection); }
.grade-appeal [role="alert"] { padding: 11px 13px; border: 1px solid var(--error-rule); border-radius: ${guideRadii.notice}px; background: var(--error); color: var(--error-ink); font-weight: 700; }
.grade-appeal [role="status"] { font-weight: 800; }
.grade-appeal-window { font-weight: 700; }
.grade-appeal-hint, .grade-appeal-unavailable { color: var(--secondary); font-size: 14px; font-weight: 700; }

/* Loading holds the finished shape: the year and the way back, the field, then the sheet. */
.grade-detail .screen-skeleton-bar { inline-size: min(45%, 12rem); block-size: 44px; }
.grade-detail .screen-skeleton { position: relative; padding: 0; }
.grade-detail :is(.guide-skeleton-field, .screen-skeleton-detail) { min-block-size: 300px; }
.grade-detail .screen-skeleton-detail { grid-template-columns: 1fr 1fr; align-content: end; }
.grade-detail .screen-skeleton-detail::before { content: ""; grid-column: 1 / -1; block-size: 4.5rem; border-radius: var(--sheet-radius); background: color-mix(in srgb, var(--ink) 8%, transparent); }
.grade-detail .screen-skeleton-detail > span { min-block-size: 10rem; background: color-mix(in srgb, var(--ink) 8%, transparent); }
.grade-detail .screen-loading[data-skeleton]::before { display: none; }
@media (max-width: 670px) {
  html:has(.grade-detail :is(.grade-fiche, .guide-skeleton-field, .screen-skeleton)) { --coast-height: 760px; }
  .grade-toolbar { flex-flow: column; align-items: flex-start; }
  .grade-toolbar [data-gate] { flex: none; align-self: stretch; }
  /* The prerendered frame draws one bar; the way back takes a second row on a phone. */
  .grade-detail .screen-skeleton > .screen-skeleton-bar { margin-block-end: 56px; }
  .grade-appeal { padding: 16px 16px 20px; }
}
`

/** A status that is a whole sentence: display weight at a size that reads as one. */
const statusSentenceCss = `max-inline-size: 26ch; font-size: clamp(28px, 3.4vw, 44px); font-weight: 800; line-height: 1.15; text-wrap: balance;`

/** An Empty view that is the screen's status: its line sits on the field, with no sheet. */
const emptyOnFieldCss = (root: string): string =>
  `${root} [data-state-view="empty"] > p:first-child { padding: 0; background: none; color: var(--ink); ${statusSentenceCss} }
html:has(${root}[data-state="empty"]) { --coast-height: 440px; }`

/** Label and value rows of one record, ruled. */
const factRowsCss = (scope: string): string =>
  `${scope} dl > div { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 4px 16px; min-block-size: 52px; padding-block: 10px; }
${scope} dt { color: var(--secondary); font-size: 14px; font-weight: 700; }
${scope} dd { min-inline-size: 0; font-weight: 800; text-align: end; overflow-wrap: anywhere; }`

/**
 * The frame the administrative and service screens share: the year bar and the screen's status on
 * the field, then sheets. Loading and the gate's first paint hold that shape.
 */
const statusScreenCss = (root: string, status: string): string => `
html:has(${root}) { --coast-height: 250px; }
html:has(${root} :is(${status}, .screen-skeleton, .screen-loading)) { --coast-height: 420px; }
html:has(${root}[data-state="error"]) { --coast-height: 340px; }
${root} {
  position: relative; display: grid; gap: 24px; align-content: start;
  max-inline-size: var(--frame); margin-inline: auto; padding: 18px var(--gutter) 48px; --lead-size: 140px;
}
${root} :is(p, ul, ol) { margin: 0; }
${root} :is(ul, ol) { list-style: none; padding: 6px; --row-rule-inset: 14px; }
${hiddenTitleCss(root, '> h1')}
${root} > :is(.data-region, .screen-skeleton, .screen-loading, .state-view, [data-gate], ol) { inline-size: min(100%, var(--row-measure)); margin-inline: 0; }

/* Only ink on the field: the secondary grey does not read on land. */
${status} { display: grid; align-content: center; justify-items: start; gap: 10px; min-block-size: var(--lead-size); color: var(--ink); }
${status} > p:not(.guide-display) { font-size: 17px; font-weight: 800; }
/* The status wraps inside the shore, its two lines' accents and tails apart. */
${root} .guide-display { max-inline-size: 12ch; line-height: 1.02; }

${root} [data-gate] { display: grid; justify-items: start; gap: 12px; padding: 18px 20px; border-radius: var(--sheet-radius); background: var(--surface); }
${root} [data-gate] a, ${root} li button:not([aria-expanded]), ${root} .quitus-print {
  display: inline-flex; align-items: center; justify-content: center; justify-self: start;
  min-block-size: 44px; padding-inline: 20px; border: 0; border-radius: var(--capsule-radius);
  background: var(--action); color: var(--on-action); font: inherit; font-size: 15px; font-weight: 800;
  cursor: pointer; text-decoration: none;
}

${root} :is(.screen-skeleton, .screen-loading) { padding: 0; }
${root} .screen-skeleton-bar, ${root} .screen-loading::before { inline-size: min(100%, 12rem); block-size: 44px; }
${root} .screen-skeleton::before, ${root} .screen-loading::after {
  content: ""; grid-row: 2; max-inline-size: 26rem; min-block-size: var(--lead-size);
  border-radius: var(--sheet-radius); background: color-mix(in srgb, var(--ink) 8%, transparent);
}
${root} :is(.screen-skeleton-rows, .screen-loading-rows) { grid-row: 3; }
/* A year switch already has its picker: no bar of its own, and no empty row where it was. */
${root} .data-region .screen-loading::before { display: none; }
${root} .data-region .screen-loading::after { grid-row: 1; }
${root} .data-region .screen-loading-rows { grid-row: 2; }`

/** Guide Map · Quitus: the overall discharge on the field, the five levels on one sheet. */
export const quitusCss = `${statusScreenCss('.quitus', '.quitus-standing')}
.quitus [data-print="discharge"] { display: grid; gap: 24px; max-inline-size: var(--row-measure); }
.quitus li {
  display: grid; grid-template-columns: minmax(0, 1fr) max-content; align-content: center; align-items: center;
  gap: 4px 16px; min-block-size: 60px; padding: 12px 14px;
}
.quitus li > p:first-child { font-weight: 800; }
/* Only a level that is not cleared says its status, as a word on a capsule, never colour alone. */
.quitus [data-chip] { padding: 4px 12px; }
.quitus [data-chip]:not([data-tone]) { background: var(--ground); }
.quitus [data-reason] { grid-column: 1 / -1; color: var(--secondary); font-size: 14px; }
.quitus [data-reason] bdi { color: var(--error-ink); font-weight: 700; }
/* The certificate on paper is what MESRS answered: the title and the levels. */
@media print {
  ${paperCss}
  .quitus .year-bar, .quitus-standing, .quitus-print { display: none !important; }
  .quitus { padding: 0; }
  .quitus > h1 { position: static; inline-size: auto; block-size: auto; margin: 0; overflow: visible; clip: auto; font-size: 24px; }
  .quitus ul { border: 1px solid; border-radius: 0; }
  .quitus .guide-ruled > * + * { border-block-start: 1px solid; }
}
`

/** Guide Map · Situation administrative: whether anything is on record, then each section. */
export const situationCss = `${statusScreenCss('.situation-administrative', '.situation-standing')}
.situation-administrative [data-dia-id] { display: grid; gap: 24px; max-inline-size: var(--row-measure); }
${emptyOnFieldCss('.situation-administrative')}
/* The open row's wash: the night locator is too close to the sheet to see. */
.situation-administrative { --locator: color-mix(in srgb, var(--ink) ${guideTints.locator}%, var(--surface)); }
/* Each section is a row that opens, its caret at the inline end in either direction. */
.situation-administrative li > button {
  display: flex; justify-content: space-between; align-items: center; gap: 12px;
  inline-size: 100%; min-block-size: 60px; padding-inline: 14px; border: 0; border-radius: ${guideRadii.row}px;
  background: none; color: var(--ink); font: inherit; font-weight: 800; text-align: start; cursor: pointer;
  outline-offset: -3px;
}
.situation-administrative li > button:hover { background: var(--ground); }
.situation-administrative li > button[aria-expanded="true"] { background: var(--locator); color: var(--locator-ink); }
.situation-caret { transition: transform ${guideMotion.turn}ms var(--ease-out); }
[aria-expanded="true"] .situation-caret { transform: rotate(180deg); }
.situation-administrative [data-segment] { padding: 12px 14px; color: var(--secondary); }
`

/** Guide Map · Mes inscriptions: the current enrollment on the field, every year on one sheet. */
export const enrollmentsCss = `${statusScreenCss('.enrollments', '.enrollments-current')}
.enrollments-current [data-sentence] { ${statusSentenceCss} }
/* Arabic tails hang lower than Latin ones: the year line stands clear of them. */
.enrollments-current:lang(ar) { gap: 22px; }
.enrollments li { display: grid; gap: 4px; padding: 14px; }
/* The year being read takes the land wash, as the class in progress does. */
.enrollments li[aria-current="true"] { border-radius: ${guideRadii.row}px; background: color-mix(in srgb, var(--land) ${guideTints.current}%, var(--surface)); }
.enrollments li[aria-current="true"]::before, .enrollments li[aria-current="true"] + li::before { display: none; }
.enrollments li > p:first-child { font-size: 18px; font-weight: 800; }
.enrollments li > p + p { color: var(--secondary); font-size: 14px; }
/* One filled action would repeat on every row, so picking a year is a quiet capsule. */
.enrollments li button:not([aria-expanded]) { background: var(--ground); color: var(--ink); }
.enrollments li button:not([aria-expanded]):hover { background: var(--selection); }
@media (min-width: 640px) {
  .enrollments li { grid-template-columns: minmax(0, 1fr) auto; column-gap: 16px; }
  .enrollments li > p { grid-column: 1; }
  .enrollments li > button { grid-column: 2; grid-row: 1 / span 3; align-self: center; }
}
`

/**
 * Guide Map · Transport: the request status on the field, then the SETRAM card and the wilaya.
 * The code stays black on the paper white in both schemes, its padding wide enough to be the rest
 * of a four-module quiet zone around the margin `qr.ts` already draws.
 */
export const transportCss = `${statusScreenCss('.transport', '.transport-standing')}
${emptyOnFieldCss('.transport')}
html:has(.transport .transport-standing) { --coast-height: 500px; }
/* The saved copy's date pushes the status down; the empty view adds why there is no card. */
html:has(.transport[data-state="cached"]), html:has(.transport[data-state="empty"]) { --coast-height: 580px; }
.transport .transport-body { display: grid; gap: 24px; max-inline-size: var(--row-measure); }
.transport :is(h2, figure, dl, dd) { margin: 0; }
.transport h2 { font-size: 19px; font-weight: 800; }
/* On the field the request's date is a line of ink, the status above it. */
.transport-standing :is(dt, dd) { display: inline; font-weight: 800; }
.transport-standing dt { margin-inline-end: 8px; font-size: 14px; font-weight: 700; }
.transport-standing dd.guide-display { display: block; margin-block-end: 10px; }
.transport-standing[data-sentence], .transport-standing [data-sentence] { ${statusSentenceCss} }
.transport [data-gate="transport-not-activated"] { padding: 0; background: none; }
.transport [data-state-view="empty"] > .state-view-detail { color: var(--ink); }
.transport .guide-sheet > section { display: grid; justify-items: start; gap: 12px; padding: 20px; }
.transport figure { display: grid; justify-items: start; gap: 12px; justify-self: stretch; }
.transport figcaption { color: var(--secondary); font-size: 14px; font-weight: 700; }
.transport figure > bdi { font-size: 14px; overflow-wrap: anywhere; }
.transport figure > img { display: block; inline-size: min(100%, 14rem); block-size: auto; padding: 1.5rem; border-radius: ${guideRadii.qr}px; background: var(--paper); box-shadow: inset 0 0 0 1px var(--rule); }
.transport figure > dl { justify-self: stretch; }
${factRowsCss('.transport .guide-sheet')}
/* Loading holds the sheet's two rows: the tall card, then the wilaya. */
.transport :is(.screen-skeleton-row, .screen-loading-rows > li):first-child { min-block-size: 23rem; }
.transport :is(.screen-skeleton-row, .screen-loading-rows > li):nth-child(n+3) { display: none; }
`

/** Guide Map · Hébergement: whether the year has a record, then each record on its own sheet. */
export const hebergementCss = `${statusScreenCss('.hebergement', '.hebergement-standing')}
.hebergement .hebergement-body { display: grid; gap: 24px; max-inline-size: var(--row-measure); }
.hebergement :is(dl, dd) { margin: 0; }
.hebergement ul { display: grid; gap: 16px; padding: 0; }
.hebergement li { padding: 6px 20px; }
${factRowsCss('.hebergement')}
${emptyOnFieldCss('.hebergement')}
`

export const updatePromptCss = `
:is(.update-prompt, .demo-banner) {
  position: fixed; inset-block-end: 1rem; margin-inline: auto;
  display: flex; align-items: center;
  border: 1px solid var(--secondary); background: var(--surface); color: var(--ink);
}
.update-prompt {
  inset-inline: 1rem; z-index: 50; flex-wrap: wrap; justify-content: space-between;
  gap: 0.75rem; max-inline-size: 36rem; padding: 1rem 1.25rem; border-radius: ${guideRadii.popover}px;
}
.update-prompt-title { margin: 0; font-size: 1rem; }
.update-prompt-body { margin: 0.25rem 0 0; font-size: 0.875rem; color: var(--secondary); }
.update-prompt-actions { display: flex; gap: 0.5rem; margin-inline-start: auto; }
.update-prompt button {
  min-block-size: 44px; padding: 0.5rem 0.875rem; border: 1px solid transparent; border-radius: ${guideRadii.capsule}px;
  font: inherit; font-weight: 800; cursor: pointer;
}
.update-prompt [data-action="later"] { background: transparent; color: var(--ink); border-color: var(--secondary); }
/* The demo capsule leaves a 44px target for exiting. */
.demo-banner {
  inset-inline: 0; z-index: 45; gap: 2px; inline-size: fit-content;
  max-inline-size: calc(100% - 1.5rem); padding-inline: 16px 3px; border-radius: ${guideRadii.capsule}px;
  font-size: 13px; font-weight: 700;
}
.demo-banner button {
  display: grid; place-items: center; inline-size: 44px; block-size: 44px; padding: 0; border: 0; border-radius: ${guideRadii.capsule}px;
  background: none; color: var(--ink); cursor: pointer;
}
.update-prompt [data-action="reload"], .demo-banner button:hover { background: var(--ink); color: var(--surface); }
/* The pill floats over the page, so the page keeps room for it below its last row. */
body:has([data-demo-banner]) { padding-block-end: 4rem; }
@media (max-width: 860px) {
  .demo-banner { inset-block-end: calc(var(--tabbar-size) + 0.75rem); }
  body:has(.masthead nav):has([data-demo-banner]) { padding-block-end: calc(var(--tabbar-size) + 4rem); }
}
`

/**
 * The masthead every page but sign-in opens with: the Sticker and the wordmark on the land, and
 * the four destinations (ADR 0006) as capsules, the current one filled ink and marked by
 * aria-current, never by colour alone. On a wide screen the destinations sit in the header; on a
 * phone the same navigation is a dark bar floating over the bottom edge, each name under its icon.
 * Sign-in draws the same masthead without the destinations.
 */
export const shellNavCss = `
.masthead { position: relative; z-index: 1; }
/* The bar keeps one layout in every language: the Sticker stays left and the language switch stays
   right, under the pointer that just pressed it. Only the destinations read in the page's order. */
.masthead-inner {
  display: flex; align-items: center; justify-content: space-between; gap: 20px;
  min-block-size: var(--masthead-size); max-inline-size: var(--frame); margin-inline: auto;
  padding-inline: var(--gutter); direction: ltr;
}
[dir="rtl"] .masthead nav { direction: rtl; }
.wordmark { display: flex; align-items: center; gap: 13px; }
.wordmark img { inline-size: 45px; block-size: 45px; }
.wordmark span { display: block; }
.product {
  inline-size: fit-content; font-size: ${guideType.wordmark.size}px; line-height: 1.18;
  font-weight: ${guideType.wordmark.weight}; letter-spacing: ${guideType.wordmark.tracking}em;
}
html[lang="ar"] .product { letter-spacing: 0; }
.ministry { margin-block-start: 3px; color: var(--secondary); font-size: 12px; line-height: 1.4; }
.masthead nav { display: flex; align-items: center; justify-content: flex-start; gap: 4px; }
.masthead a { display: grid; place-items: center; font-weight: 700; text-decoration: none; white-space: nowrap; }
.masthead nav a {
  min-block-size: 44px; padding-inline: 18px; border-radius: var(--capsule-radius);
  color: var(--ink); font-size: ${guideType.control.size}px;
  transition: background-color ${guideMotion.hover}ms var(--ease-out), color ${guideMotion.hover}ms var(--ease-out);
}
.masthead nav a:hover { background: color-mix(in srgb, var(--ink) 10%, transparent); }
.masthead nav a[aria-current] { background: var(--ink); color: var(--ground); }
.masthead a svg { display: none; }
.nav-short { display: none; }
.lang-switch {
  display: flex; align-items: center; gap: 2px; align-self: center; flex-shrink: 0;
  padding: 4px; border-radius: var(--capsule-radius); background: var(--sun);
}
.masthead .lang-switch a {
  min-block-size: 44px; min-inline-size: 44px; padding-inline: 9px; border-radius: var(--capsule-radius);
  font-size: 14px; color: var(--on-bright);
}
.masthead .lang-switch a:hover { background: color-mix(in srgb, var(--on-bright) 12%, transparent); }
.masthead .lang-switch a[aria-current="true"] { background: var(--on-bright); color: var(--sun); }
.lang-switch a:focus-visible { outline-color: var(--on-bright); }
@media (max-width: 860px) {
  .masthead-inner { gap: 12px; }
}
@media (max-width: 670px) {
  html:has(.masthead nav) { scroll-padding-block-end: var(--tabbar-size); }
  body:has(.masthead nav) { padding-block-end: var(--tabbar-size); }
  body:has(.masthead nav) .update-prompt { inset-block-end: calc(var(--tabbar-size) + 0.5rem); }
  .wordmark { min-block-size: var(--masthead-size); }
  .wordmark img { inline-size: 40px; block-size: 40px; }
  .masthead nav {
    position: fixed; inset-inline: ${guideSpacing.sm}px; inset-block-end: ${guideSpacing.sm}px; z-index: 30;
    display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 2px;
    min-block-size: 64px; padding: 6px; border-radius: var(--capsule-radius); background: var(--bar);
  }
  .masthead a { align-content: center; padding-block: 4px; text-align: center; line-height: 1.15; white-space: normal; }
  .masthead nav a {
    gap: 2px; min-block-size: 52px; padding-inline: 2px; color: var(--on-bar);
    font-size: ${guideType.tab.size}px; font-weight: ${guideType.tab.weight};
  }
  .masthead nav a:hover { background: transparent; }
  .masthead nav a[aria-current] { background: var(--land-bright); color: var(--on-bright); }
  .masthead a svg { display: block; inline-size: 20px; block-size: 20px; }
  /* A name too long for the bar gives way to its short form, and stays whole for a screen reader. */
  .nav-short { display: inline; }
  .nav-long {
    position: absolute; inline-size: 1px; block-size: 1px; margin: -1px; padding: 0;
    overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap;
  }
}
`
