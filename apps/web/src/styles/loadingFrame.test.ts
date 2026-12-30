import { describe, expect, it } from 'vitest'
import * as theme from './theme'
import {
  compactCss,
  guideMapCss,
  screenFrameCss,
  stateCss,
} from './theme'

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

/** The sheet a list of rows sits on: the sheet radius and the surface, with no outline. */
const SHEET = ['border-radius:var(--sheet-radius)', 'background:var(--surface)']

describe('every sheet', () => {
  it('draws no bar down one side of a box, in any sheet', () => {
    // A heavier rule on the inline side of a box is the accent bar; a 1px divider is a rule.
    const oneSided = /border-inline-(?:start|end):\s*[2-9]px/
    for (const [name, css] of Object.entries(theme)) {
      if (typeof css !== 'string') continue
      expect(compactCss(css), name).not.toMatch(oneSided)
    }
  })
})

describe('the loading frame', () => {
  it('reserves the list as the sheet its rows will fill', () => {
    const [rows] = ruleFor(screenFrameCss, (selector) => selector.startsWith('.screen-loading-rows,'))
    for (const declaration of SHEET) expect(rows?.body, declaration).toContain(declaration)
    expect(rows?.body).not.toContain('border:')
  })

  it('keeps the skeleton title for a screen reader only, as every screen keeps its own', () => {
    const [title] = ruleFor(screenFrameCss, (selector) => selector === '.screen-skeleton-title')
    expect(title?.body).toContain('position:absolute')
    expect(title?.body).toContain('clip:rect(0 0 0 0)')
    expect(screenFrameCss).not.toMatch(/font-size:\s*(?:42|34)px/)
  })

  it('draws each text-line placeholder as a capsule', () => {
    for (const selector of ['.screen-skeleton-name-line', '.screen-skeleton-line']) {
      const [line] = ruleFor(screenFrameCss, (entry) => entry === selector)
      expect(line?.body, selector).toContain('border-radius:var(--capsule-radius)')
    }
  })
})

describe('shared state notices and year listbox', () => {
  it('shows the cached copy as a capsule under the year', () => {
    const [chip] = ruleFor(guideMapCss, (selector) => selector === '.guide-cached')
    expect(chip?.body).toContain('background:var(--surface)')
    expect(chip?.body).toContain('color:var(--ink)')
    expect(chip?.body).toContain('border-radius:var(--capsule-radius)')
    expect(chip?.body).not.toContain('border:1px solid var(--rule)')
  })

  it('shows an error notice as a refusal-rose fill on a one-pixel refusal rule', () => {
    const [notice] = ruleFor(stateCss, (selector) => selector === '.state-view [role="alert"]')
    expect(notice?.body).toContain('background:var(--error)')
    expect(notice?.body).toContain('border:1px solid var(--error-rule)')
    expect(notice?.body).toContain('color:var(--error-ink)')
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
