import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  accueilCss,
  baseCss,
  cguCss,
  enrollmentsCss,
  hebergementCss,
  notesCss,
  releveCss,
  screenFrameCss,
  stateCss,
  quitusCss,
  shellNavCss,
  signInCss,
  situationCss,
  timetableCss,
  transportCss,
} from './theme'

const shellSource = readFileSync(new URL('../layouts/Shell.astro', import.meta.url), 'utf8')

/** A physical side in a rule would not mirror on the Arabic page. */
const physicalSide = /\b(?:margin|padding|border)-(?:left|right)\b|(?<![\w-])(?:left|right)\s*:/

describe('the shared stylesheets', () => {
  it('styles the year bar and both loading shapes every screen reuses', () => {
    expect(stateCss).toContain('.year-bar')
    expect(screenFrameCss).toContain('.screen-loading')
    expect(screenFrameCss).toContain('.screen-skeleton')
  })

  it('enforces the 68ch prose measure and the 48rem record measure', () => {
    expect(baseCss).toContain('--measure: 68ch')
    expect(baseCss).toContain(':where(p) { max-inline-size: var(--measure); }')
    expect(releveCss).toContain('.releve [data-print] { display: grid; gap: 24px; max-inline-size: var(--row-measure); }')
  })

  it('starts the masthead navigation at the reading edge, on 44px capsules', () => {
    expect(shellNavCss).toContain('.masthead nav')
    expect(shellNavCss).toContain('justify-content: flex-start')
    expect(shellNavCss).not.toContain('justify-content: center')
    expect(shellNavCss).toContain('white-space: nowrap')
    expect(shellNavCss).toContain('min-block-size: 44px; padding-inline: 18px; border-radius: var(--capsule-radius)')
    // The language switch is a control too: no capsule in the masthead sits under 44px.
    expect(shellNavCss).toContain('min-block-size: 44px; min-inline-size: 44px; padding-inline: 9px')
    expect(shellNavCss).not.toMatch(/min-block-size: (3\d|4[0-3])px/)
  })

  it('puts both auth screens on a page gutter, never a control inset', () => {
    // The CGU block opens with its root rule; a control's 1rem inset is not the page gutter.
    const cguRoot = cguCss.slice(0, cguCss.indexOf('}') + 1)
    expect(cguRoot).toContain('padding-inline: 1.25rem')
    expect(cguRoot).not.toContain('padding-inline: 1rem')
    // Connexion's form sheet keeps a 22px inset on a phone.
    const phone = signInCss.slice(signInCss.indexOf('@media (max-width: 670px)'))
    expect(phone).toContain('.signin-work { padding: 26px 22px 30px; }')
  })

  it('composes each record for its content: a table, a week, a document', () => {
    expect(notesCss).toContain('.notes [data-marks] {')
    expect(enrollmentsCss).toContain('grid-template-columns: minmax(0, 1fr) auto')
    expect(timetableCss).toContain('repeat(7, minmax(0, 1fr))')
    // Accueil reads in one column at the measure every record screen uses: the today sheet.
    expect(accueilCss).toContain('.home-layout > .today')
    // A wide screen sets today beside the exam: the class in progress leads, the notes follow it.
    expect(accueilCss).toContain('grid-template-areas: "who exam" "now exam" "now average" "classes notes"')
    // The service directory runs three groups across on a wide screen, the account row under the last.
    expect(accueilCss).toContain('.service-group[data-single] { grid-column: 3;')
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
  })

  it('fills every skeleton block with the opaque disabled token, and draws no guilloche', () => {
    expect(baseCss).not.toContain('repeating-radial-gradient')
    expect(baseCss).not.toContain('.guilloche')
    expect(baseCss).toContain('--disabled:')
    expect(screenFrameCss).toContain('var(--disabled)')
    expect(screenFrameCss).not.toMatch(/background:\s*rgba\(/)
  })
})

describe('the status screens', () => {
  it('draws the field low enough under a failed read to hold its retry', () => {
    for (const [root, css] of [
      ['.quitus', quitusCss],
      ['.situation-administrative', situationCss],
      ['.enrollments', enrollmentsCss],
      ['.transport', transportCss],
      ['.hebergement', hebergementCss],
    ] as const) {
      expect(css, root).toContain(
        `html:has(${root}[data-state="error"]) { --coast-height: 340px; }`,
      )
    }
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

  it('draws the empty view as an unruled sheet, with the shared error fill on the alert', () => {
    const empty = /\.state-view\[data-state-view="empty"\] > p:first-child \{([^}]*)\}/.exec(stateCss)?.[1]
    expect(empty).toContain('background: var(--surface)')
    expect(empty).not.toContain('border:')
    expect(stateCss).toMatch(/\.state-view \[role="alert"\] \{[^}]*background: var\(--error\)/)
  })

  it('lets a past year keep the picker, which has no read-only chip', () => {
    expect(stateCss).not.toContain('year-picker-readonly')
  })
})
