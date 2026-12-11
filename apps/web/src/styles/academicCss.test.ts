import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { SCREEN_CLASS } from '../components/ScreenFrame'
import {
  academicCss,
  accueilCss,
  baseCss,
  cguCss,
  gradeDetailCss,
  releveCss,
  screenFrameCss,
  stateCss,
  shellNavCss,
  signInCss,
  timetableCss,
} from './theme'

const shellSource = readFileSync(new URL('../layouts/Shell.astro', import.meta.url), 'utf8')

/** The record screens the shared stylesheet paints, plus the fiche's chrome. */
const RECORD_SCREENS = [
  'profil',
  'timetable',
  'examSchedule',
  'notes',
  'gradeDetail',
  'releve',
  'quitus',
  'transport',
  'hebergement',
  'situation',
  'enrollments',
] as const

/** A physical side in a rule would not mirror on the Arabic page. */
const physicalSide = /\b(?:margin|padding|border)-(?:left|right)\b|(?<![\w-])(?:left|right)\s*:/

describe('the record screens shared stylesheet', () => {
  it('defines a rule for every record screen root', () => {
    for (const key of RECORD_SCREENS) {
      expect(academicCss, key).toContain(`.${SCREEN_CLASS[key]}`)
    }
  })

  it('styles the primitives every record screen reuses', () => {
    for (const selector of [
      '[data-gate]',
      '[role="status"]',
      '[role="alert"]',
      '[role="group"]',
      'select {',
      'button {',
      'dl {',
      'ul,',
      'section {',
    ]) {
      expect(academicCss, selector).toContain(selector)
    }
    expect(stateCss).toContain('.year-bar')
    expect(screenFrameCss).toContain('.screen-loading')
    expect(screenFrameCss).toContain('.screen-skeleton')
  })

  it('is injected once by the shell every screen renders through', () => {
    expect(shellSource).toContain('academicCss')
    expect(shellSource).toContain('set:html={compactCss(academicCss)}')
  })

  it('keeps every selector list inside one functional pseudo, not a top-level comma', () => {
    // A comma-joined alias interpolated into `A, B > .x` styles A itself (the whole main).
    expect(academicCss).not.toMatch(/:where\([^)]*\),\s*:where\(/)
  })

  it('uses only logical sides, so the Arabic page mirrors', () => {
    expect(academicCss).not.toMatch(physicalSide)
  })

  it('sets the out-of score in the secondary ink, never a decorative accent', () => {
    const gradeOutOf = /\.grade-out-of \{[^}]*\}/.exec(gradeDetailCss)?.[0] ?? ''
    expect(gradeOutOf).toContain('var(--secondary)')
  })

  it('enforces the 68ch prose measure and the 48rem record measure', () => {
    expect(baseCss).toContain('--measure: 68ch')
    expect(baseCss).toContain(':where(p) { max-inline-size: var(--measure); }')
    expect(academicCss).toContain('max-inline-size: var(--row-measure)')
    expect(releveCss).toContain('.releve [data-print] { display: grid; gap: 24px; max-inline-size: var(--row-measure); }')
    for (const selector of [
      '.quitus [data-print="discharge"]',
      '.transport section',
      '.hebergement li',
      '.situation-administrative ul',
      '.enrollments ol > li',
      '.profil > section',
    ]) {
      expect(academicCss, selector).toContain(selector)
    }
  })

  it('starts the masthead navigation at the reading edge, with full-size targets', () => {
    expect(shellNavCss).toContain('.masthead nav')
    expect(shellNavCss).toContain('justify-content: flex-start')
    expect(shellNavCss).not.toContain('justify-content: center')
    expect(shellNavCss).toContain('white-space: nowrap')
    expect(shellNavCss).toContain('min-block-size: 44px')
  })

  it('puts both auth screens on a page gutter, never a control inset', () => {
    // The CGU block opens with its root rule; a control's 1rem inset is not the page gutter.
    const cguRoot = cguCss.slice(0, cguCss.indexOf('}') + 1)
    expect(cguRoot).toContain('padding-inline: 1.25rem')
    expect(cguRoot).not.toContain('padding-inline: 1rem')
    // Connexion's work column takes the comp's 22px gutter on a phone.
    const phone = signInCss.slice(signInCss.indexOf('@media (max-width: 670px)'))
    expect(phone).toContain('.signin-work { padding: 31px 22px 38px; }')
  })

  it('composes each record for its content: a table, a week, a document', () => {
    expect(academicCss).toContain('.notes [data-marks] {')
    expect(academicCss).toContain('grid-template-columns: minmax(0, 1fr) auto')
    expect(timetableCss).toContain('repeat(7, minmax(0, 1fr))')
    expect(academicCss).toContain('repeat(2, minmax(0, 1fr))')
    // Accueil reads in one column at the measure every record screen uses: the today sheet.
    expect(accueilCss).toContain('.home-layout > .today')
    expect(accueilCss).toContain('max-inline-size: var(--row-measure)')
    expect(accueilCss).not.toContain('repeat(3, minmax(0, 1fr))')
  })

  it('reserves all four skeleton families, including the home body', () => {
    for (const kind of ['home', 'list', 'detail', 'stack']) {
      expect(screenFrameCss, kind).toContain(`data-skeleton="${kind}"`)
    }
    // The home skeleton reserves the identity panel and the schedule rows at the same measure.
    expect(screenFrameCss).toContain('.screen-skeleton[data-skeleton="home"] > :where(.screen-skeleton-identity')
    expect(screenFrameCss).toContain('.screen-skeleton-identity {')
    // The detail skeleton stacks at 360px, where the fiche's two score columns also stack.
    expect(screenFrameCss).toContain(
      '.screen-skeleton-detail { display: grid; grid-template-columns: 1fr;',
    )
    expect(screenFrameCss).toContain('@media (min-width: 640px)')
  })

  it('themes the browser surfaces from the palette', () => {
    expect(baseCss).toContain('::selection')
    expect(baseCss).toContain('caret-color: var(--action)')
    expect(baseCss).toContain('text-underline-offset')
    expect(baseCss).toContain(':focus-visible')
    expect(academicCss).toContain('font-variant-numeric: tabular-nums')
  })

  it('fills every skeleton block with the opaque disabled token, and draws no guilloche', () => {
    expect(baseCss).not.toContain('repeating-radial-gradient')
    expect(baseCss).not.toContain('.guilloche')
    expect(baseCss).toContain('--disabled:')
    expect(screenFrameCss).toContain('var(--disabled)')
    expect(screenFrameCss).not.toMatch(/background:\s*rgba\(/)
  })
})

describe('the year and state sheet', () => {
  it('ships from the shell on every screen that can show the gate', () => {
    expect(shellSource).toMatch(
      /shipsGateCss\(screen\) \? \(\s*<style is:global set:html=\{compactCss\(stateCss\)\}>/,
    )
  })

  it('dims the held region, takes pointer events from it and spins a small ring', () => {
    expect(stateCss).toMatch(/\.data-region-body\[data-holding\] \{[^}]*opacity: 0\.5[^}]*pointer-events: none/)
    expect(stateCss).toContain('animation: data-region-spin')
    expect(stateCss).toContain('@keyframes data-region-spin')
  })

  it('mirrors in Arabic: no physical side anywhere in it', () => {
    expect(stateCss).not.toMatch(physicalSide)
  })

  it('draws the empty view as the ruled surface, with the shared error fill on the alert', () => {
    expect(stateCss).toMatch(/\.state-view\[data-state-view="empty"\] > p:first-child \{[^}]*border: 1px solid var\(--rule\)/)
    expect(stateCss).toMatch(/\.state-view \[role="alert"\] \{[^}]*background: var\(--error\)/)
  })

  it('lets a past year keep the picker, which has no read-only chip', () => {
    expect(stateCss).not.toContain('year-picker-readonly')
  })
})
