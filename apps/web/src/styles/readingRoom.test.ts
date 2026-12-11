import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { SCREEN_SLUGS, type ScreenName } from '../routes'
import * as theme from './theme'
import {
  academicCss,
  accueilCss,
  cartesCss,
  compactCss,
  screenFrameCss,
  stateCss,
  shipsAcademicCss,
  timetableCss,
} from './theme'

const shellSource = readFileSync(new URL('../layouts/Shell.astro', import.meta.url), 'utf8')

/** The innermost `selector{declarations}` rules of a compacted sheet, at-rule wrappers peeled. */
const rules = (css: string): { selector: string; body: string }[] =>
  [...compactCss(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
    selector: (match[1] ?? '').replace(/^@[^{]*\{/, '').trim(),
    body: match[2] ?? '',
  }))

/** One at-rule block of a compacted sheet, e.g. `@media (max-width:670px)`. */
const blockAfter = (css: string, at: string): string => {
  const compact = compactCss(css)
  const start = compact.indexOf(at)
  if (start === -1) return ''
  let depth = 0
  for (let index = compact.indexOf('{', start); index < compact.length; index += 1) {
    if (compact[index] === '{') depth += 1
    if (compact[index] === '}') depth -= 1
    if (depth === 0) return compact.slice(start, index + 1)
  }
  return ''
}

const ruleFor = (css: string, test: (selector: string) => boolean) =>
  rules(css).filter((rule) => test(rule.selector))

/** The ruled surface Accueil's class list sets: one rule colour, one radius, the surface. */
const RULED_SURFACE = ['border:1px solid var(--rule)', 'border-radius:12px', 'background:var(--surface)']

describe('the record screens in the reading room', () => {
  it('titles every screen in the Accueil heading voice, untracked in Arabic', () => {
    const [title] = ruleFor(academicCss, (selector) => /> h1$/.test(selector))
    expect(title?.body).toContain('font-size:42px')
    expect(title?.body).toContain('font-weight:800')
    expect(title?.body).toContain('letter-spacing:-0.03em')
    const [arabic] = ruleFor(academicCss, (selector) => /> h1:lang\(ar\)$/.test(selector))
    expect(arabic?.body).toContain('letter-spacing:0')
    expect(blockAfter(academicCss, '@media (max-width:670px)')).toMatch(/> h1\{font-size:34px/)
  })

  it('sets every screen on the centred page frame and gutter Accueil uses', () => {
    const [frame] = rules(academicCss)
    expect(frame?.body).toContain('max-inline-size:var(--frame)')
    expect(frame?.body).toContain('margin-inline:auto')
    expect(frame?.body).toContain('padding-inline:clamp(20px,4.3vw,56px)')
  })

  it('lays each list on one ruled surface, rows divided by the rule, never a card in a card', () => {
    const [list] = ruleFor(academicCss, (selector) => / :is\(ul,ol\)$/.test(selector))
    for (const declaration of RULED_SURFACE) expect(list?.body, declaration).toContain(declaration)
    const [divided] = ruleFor(academicCss, (selector) => /:is\(ul,ol\) > li \+ li$/.test(selector))
    expect(divided?.body).toContain('border-block-start:1px solid var(--rule)')
    const [nested] = ruleFor(academicCss, (selector) => / li :is\(ul,ol\)$/.test(selector))
    expect(nested?.body).toContain('border:0')
    expect(nested?.body).toContain('background:none')
  })

  it('puts every time and room on the locator strip', () => {
    const locator = rules(`${academicCss}${timetableCss}`)
      .filter((rule) => rule.body.includes('background:var(--locator)'))
      .filter((rule) => rule.body.includes('color:var(--locator-ink)'))
      .map((rule) => rule.selector)
      .join('\n')
    // The timetable's range and room, then a sitting's start and room.
    expect(locator).toContain('.session-time')
    expect(locator).toContain('.session-room')
    expect(locator).toContain('.exam-schedule li > span:has(> bdi[dir])')
    expect(locator).toContain('.exam-schedule li > span:has(> bdi:not([dir]))')
  })

  it('leaves the amber to the next exam on Accueil, never a schedule row', () => {
    expect(academicCss).not.toMatch(/var\(--exam/)
  })

  it('marks the cached copy as a locator chip and the empty state as a surface', () => {
    const [cached] = ruleFor(academicCss, (selector) => /\[role="status"\]$/.test(selector))
    expect(cached?.body).toContain('background:var(--locator)')
    expect(cached?.body).toContain('color:var(--locator-ink)')
    const [empty] = ruleFor(academicCss, (selector) => selector.includes('[data-state="empty"] > p'))
    for (const declaration of RULED_SURFACE) expect(empty?.body, declaration).toContain(declaration)
  })

  it('cards a gate on the same ruled surface', () => {
    const [gate] = ruleFor(academicCss, (selector) => /\[data-gate\]$/.test(selector))
    for (const declaration of RULED_SURFACE) expect(gate?.body, declaration).toContain(declaration)
  })

  it('draws no bar down one side of a box, in any sheet', () => {
    // A heavier rule on the inline side of a box is the accent bar; a 1px divider is a rule.
    const oneSided = /border-inline-(?:start|end):\s*[2-9]px/
    for (const [name, css] of Object.entries(theme)) {
      if (typeof css !== 'string') continue
      expect(compactCss(css), name).not.toMatch(oneSided)
    }
  })
})

describe('the record layer ships only where a record screen renders', () => {
  it('leaves Accueil, Connexion, CGU and Cartes without it and keeps it on every other screen', () => {
    const own = ['home', 'signIn', 'terms', 'cards']
    for (const screen of Object.keys(SCREEN_SLUGS) as ScreenName[]) {
      expect(shipsAcademicCss(screen), screen).toBe(!own.includes(screen))
    }
  })

  it('inlines the sheet in the shell behind that test', () => {
    expect(shellSource).toMatch(
      /shipsAcademicCss\(screen\) \? \(\s*<style is:global set:html=\{compactCss\(academicCss\)\}>/,
    )
  })
})

describe('the loading frame in the reading room', () => {
  it('reserves the list as the ruled surface its rows will fill', () => {
    const [rows] = ruleFor(screenFrameCss, (selector) => selector.startsWith('.screen-loading-rows,'))
    for (const declaration of RULED_SURFACE) expect(rows?.body, declaration).toContain(declaration)
  })

  it('sets the skeleton title at the title size, so the heading does not jump', () => {
    const [title] = ruleFor(screenFrameCss, (selector) => selector === '.screen-skeleton-title')
    expect(title?.body).toContain('font-size:42px')
    expect(blockAfter(screenFrameCss, '@media (max-width:670px)')).toMatch(
      /\.screen-skeleton-title\{font-size:34px/,
    )
  })
})

describe('the loading frame in Arabic', () => {
  it('sets the skeleton title untracked, as every Arabic heading is', () => {
    const [arabic] = ruleFor(screenFrameCss, (selector) => selector === '.screen-skeleton-title:lang(ar)')
    expect(arabic?.body).toContain('letter-spacing:0')
  })
})

describe('Accueil notices and the year listbox, now in the shared state sheet', () => {
  it('shows the cached copy as a locator chip under the title', () => {
    const [chip] = ruleFor(accueilCss, (selector) => selector === '.accueil-offline')
    expect(chip?.body).toContain('background:var(--locator)')
    expect(chip?.body).toContain('color:var(--locator-ink)')
    expect(chip?.body).toContain('border-radius:5px')
    expect(chip?.body).not.toContain('border:1px solid var(--rule)')
  })

  it('shows an error notice as a refusal-rose fill on a one-pixel refusal rule', () => {
    const notices = ruleFor(accueilCss, (selector) => /accueil-(?:error|announcements) \[role="alert"\]|accueil-error p/.test(selector))
    expect(notices.length).toBeGreaterThan(0)
    for (const notice of notices) {
      expect(notice.body, notice.selector).toContain('background:var(--error)')
      expect(notice.body, notice.selector).toContain('border:1px solid var(--error-rule)')
      expect(notice.body, notice.selector).toContain('color:var(--error-ink)')
    }
  })

  it('leaves the focus outline on the open year listbox', () => {
    const lists = ruleFor(stateCss, (selector) => selector === '.year-picker-list')
    expect(lists.length).toBeGreaterThan(0)
    for (const list of lists) expect(list.body, list.selector).not.toMatch(/outline:\s*(?:none|0)/)
  })

  it('tells the active option from the selected one by more than the same fill', () => {
    const fills = ruleFor(stateCss, (selector) => selector.includes('year-picker-list li'))
      .filter((rule) => rule.body.includes('background:var(--selection)'))
      .map((rule) => rule.selector)
      .join('\n')
    expect(fills).toContain("data-active='true'")
    expect(fills).not.toContain('aria-selected')
  })
})

describe('Cartes in the reading room', () => {
  it('titles the cards in the same heading voice as every other screen', () => {
    const [title] = ruleFor(cartesCss, (selector) => selector === '.cartes-title')
    expect(title?.body).toContain('font-size:42px')
    expect(title?.body).toContain('letter-spacing:-0.03em')
    expect(title?.body).not.toContain('clamp(')
    const [arabic] = ruleFor(cartesCss, (selector) => selector === '.cartes-title:lang(ar)')
    expect(arabic?.body).toContain('letter-spacing:0')
  })
})
