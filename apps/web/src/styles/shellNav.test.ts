import { describe, expect, it } from 'vitest'
import { DESTINATIONS } from '../navigation'
import { compactCss, notesCss, shellNavCss } from './theme'

const compact = compactCss(shellNavCss)
const phoneAt = compact.indexOf('@media (max-width:670px)')
const phone = compact.slice(phoneAt)
const wide = compact.slice(0, phoneAt)

const rule = (css: string, selector: string): string => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?:^|[{}])${escaped}\\{([^{}]*)\\}`).exec(css)?.[1] ?? ''
}

describe('the shell navigation', () => {
  it('is the header navigation above the phone breakpoint', () => {
    expect(phoneAt).toBeGreaterThan(0)
    expect(wide).not.toContain('position:fixed')
  })

  it('is a bar of one cell per destination, floating over the bottom edge on a phone', () => {
    const bar = rule(phone, '.masthead nav')
    expect(bar).toContain('position:fixed')
    expect(bar).toContain('inset-block-end:12px')
    expect(bar).toContain('inset-inline:12px')
    expect(bar).toContain('background:var(--bar)')
    // One cell per destination and no spare: a leftover fifth cell left dead space at the end.
    expect(bar).toContain(`grid-template-columns:repeat(${DESTINATIONS.length},minmax(0,1fr))`)
  })

  it('keeps the phone header on one line', () => {
    expect(phone).not.toContain('flex-direction:column;gap:0')
    expect(rule(phone, '.masthead-inner')).not.toContain('flex-direction:column')
  })

  it('keeps the page and the update prompt clear of the bar', () => {
    expect(rule(phone, 'body:has(.masthead nav)')).toContain('padding-block-end:var(--tabbar-size)')
    expect(rule(phone, 'html:has(.masthead nav)')).toContain(
      'scroll-padding-block-end:var(--tabbar-size)',
    )
    expect(rule(phone, 'body:has(.masthead nav) .update-prompt')).toContain('var(--tabbar-size)')
  })

  it('keeps the crest and the language switch on the same sides in Arabic', () => {
    expect(rule(wide, '.masthead-inner')).toContain('direction:ltr')
    expect(rule(wide, '[dir="rtl"] .masthead nav')).toContain('direction:rtl')
  })
})

describe('the pickers', () => {
  const sheet = compactCss(notesCss)

  it('replaces the browser arrow with a chevron drawn in a token colour', () => {
    expect(rule(sheet, '.notes .picker > select')).toContain('appearance:none')
    const chevron = rule(sheet, '.notes .picker > svg')
    expect(chevron).toContain('pointer-events:none')
    expect(chevron).toMatch(/color:var\(--[\w-]+\)/)
    expect(chevron).toContain('inset-inline-end:')
  })
})
