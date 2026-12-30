import { readFileSync, readdirSync } from 'node:fs'
import { guideColours, guideFieldModules, guideModules, guideTints, printedCardInk } from '@progres/guide-map'
import { describe, expect, it } from 'vitest'
import { MODULE_HUES } from '@progres/hooks/grades'
import * as theme from './theme'
import { baseCss, compactCss, releveCss, signInCss, printCardCss } from './theme'

/** Every stylesheet the theme module exports, by its export name. */
const sheets = Object.entries(theme).filter(
  (entry): entry is [string, string] => typeof entry[1] === 'string',
)

const shellSource = readFileSync(new URL('../layouts/Shell.astro', import.meta.url), 'utf8')

/** The innermost `selector{declarations}` rules of a compacted sheet, at-rule wrappers peeled. */
const rules = (css: string): { selector: string; body: string }[] =>
  [...compactCss(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
    selector: (match[1] ?? '').replace(/^@[^{]*\{/, '').trim(),
    body: match[2] ?? '',
  }))

/** The rules inside one at-rule block, e.g. `@media (prefers-color-scheme:dark)`. */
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

const declarations = (css: string): Map<string, string> =>
  new Map(
    [...css.matchAll(/(--[\w-]+):([^;}]+)/g)].map((match) => [match[1] ?? '', (match[2] ?? '').trim()]),
  )

const luminance = (hex: string): number => {
  const digits = hex.replace('#', '')
  const full = digits.length === 3 ? [...digits].map((digit) => digit + digit).join('') : digits
  const [red, green, blue] = [0, 2, 4]
    .map((offset) => Number.parseInt(full.slice(offset, offset + 2), 16) / 255)
    .map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4))
  return 0.2126 * (red ?? 0) + 0.7152 * (green ?? 0) + 0.0722 * (blue ?? 0)
}

const contrast = (first: string, second: string): number => {
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a)
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05)
}

const mix = (colour: string, surface: string, share: number): string =>
  '#' +
  [1, 3, 5]
    .map((offset) => {
      const channel = Number.parseInt(colour.slice(offset, offset + 2), 16)
      const base = Number.parseInt(surface.slice(offset, offset + 2), 16)
      return Math.round(channel * share + base * (1 - share))
        .toString(16)
        .padStart(2, '0')
    })
    .join('')

/** One token per hue of the module colour key, numbered from 1 as `moduleHue` answers. */
const MODULE_TOKENS = Array.from({ length: MODULE_HUES }, (_, index) => `module-${index + 1}`)

type GuideColour = keyof typeof guideColours.light

const GUIDE_TEXT_PAIRS = [
  ['ink', 'ground'],
  ['ink', 'surface'],
  ['ink', 'land'],
  ['ink', 'locator'],
  ['ink', 'selection'],
  ['ink', 'error'],
  ['secondary', 'ground'],
  ['secondary', 'surface'],
  ['secondary', 'locator'],
  ['secondary', 'selection'],
  ['secondary', 'error'],
  ['secondary', 'disabled'],
  ['ground', 'ink'],
  ['on-action', 'action'],
  ['on-action', 'action-hover'],
  ['locator-ink', 'locator'],
  ['locator-ink', 'surface'],
  ['locator-ink', 'selection'],
  ['error-ink', 'error'],
  ['error-ink', 'surface'],
  ['on-bar', 'bar'],
  ['land-bright', 'bar'],
  ['coral', 'bar'],
  ['on-bright', 'land-bright'],
  ['on-bright', 'sun'],
  ['on-bright', 'coral'],
  ['on-bright', 'pond'],
  ['on-bright', 'lilac'],
] as const satisfies readonly (readonly [GuideColour, GuideColour])[]

describe('the shared Guide Map palette', () => {
  it.each(['light', 'dark'] as const)('paints the shared palette in %s', (mode) => {
    const css = mode === 'light' ? baseCss : blockAfter(baseCss, '@media (prefers-color-scheme:dark)')
    const root = rules(css).find(({ selector }) => selector === ':root')
    const field = rules(css).find(({ selector }) => selector === '.guide-field-content')

    expect(root?.body).toContain(`color-scheme:${mode}`)
    expect(Object.fromEntries(declarations(root?.body ?? ''))).toMatchObject(
      Object.fromEntries(
        Object.entries({ ...guideColours[mode], ...guideModules[mode] }).map(([name, value]) => [
          `--${name}`,
          value,
        ]),
      ),
    )
    expect(Object.fromEntries(declarations(field?.body ?? ''))).toEqual(
      Object.fromEntries(
        Object.entries(guideFieldModules[mode]).map(([name, value]) => [`--${name}`, value]),
      ),
    )
  })

  it.each(['light', 'dark'] as const)('meets WCAG AA for text in %s', (mode) => {
    const palette = guideColours[mode]
    for (const [text, background] of GUIDE_TEXT_PAIRS) {
      expect(
        contrast(palette[text], palette[background]),
        `${text} on ${background}`,
      ).toBeGreaterThanOrEqual(4.5)
    }
    for (const [name, colour] of Object.entries(guideFieldModules[mode])) {
      expect(contrast(colour, palette.land), `${name} on land`).toBeGreaterThanOrEqual(4.5)
    }
    const current = mix(palette.land, palette.surface, guideTints.current / 100)
    const next = mix(palette.lilac, palette.surface, guideTints.next[mode] / 100)
    const fail = mix(palette.coral, palette.surface, guideTints.fail / 100)
    for (const [name, colour] of Object.entries({
      ink: palette.ink,
      secondary: palette.secondary,
    })) {
      expect(contrast(colour, current), `${name} on the current class`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(colour, next), `${name} on the next class`).toBeGreaterThanOrEqual(4.5)
    }
    expect(contrast(palette.ink, fail), 'ink on a failing mark').toBeGreaterThanOrEqual(4.5)
  })
})

const OLD_TOKENS = [
  'exam',
  'exam-ink',
  'exam-accent',
  'page',
  'green',
  'gold',
  'cream',
  'alert',
  'alert-tint',
  'card-ring',
  'skeleton',
  'skeleton-strong',
  'pass',
  'fail',
]

describe('the Guide Map tokens', () => {
  it('paints light by default and dark from the system preference, with no toggle', () => {
    expect(blockAfter(baseCss, '@media (prefers-color-scheme:dark)')).toContain(':root{color-scheme:dark;')
    for (const [name, css] of sheets) {
      expect(css, name).not.toMatch(/data-theme|data-world|prefers-color-scheme:\s*light/)
    }
    expect(shellSource).not.toMatch(/data-theme|data-world|color-scheme|localStorage/)
  })

  it('sets every page in the self-hosted pair and loads no other web font', () => {
    expect(rules(baseCss).find(({ selector }) => selector === 'body')?.body).toContain(
      'font-family:var(--display)',
    )
    for (const [name, css] of sheets) expect(css, name).not.toMatch(/Cairo|fonts\.googleapis/)
    expect(shellSource).not.toMatch(/Cairo|fonts\.(?:googleapis|gstatic)/)
  })

  it('resolves every custom property a stylesheet reads, and none of an old palette', () => {
    const declared = new Set(
      sheets.flatMap(([, css]) => [...css.matchAll(/(--[\w-]+)\s*:/g)].map((match) => match[1])),
    )
    for (const [name, css] of sheets) {
      for (const match of css.matchAll(/var\((--[\w-]+)/g)) {
        expect(declared.has(match[1]), `${name} reads ${match[1]}`).toBe(true)
      }
      for (const old of OLD_TOKENS) {
        expect(css, `${name} still uses --${old}`).not.toMatch(new RegExp(`--${old}(?![\\w-])`))
      }
    }
  })

  it('takes every text and ground colour from a token outside the student card', () => {
    const literal = /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|\b(?:white|black)\b/i
    for (const [name, css] of sheets) {
      if (name === 'printCardCss') continue
      for (const rule of rules(css)) {
        // The crest needs its white backing in dark.
        if (/\.wordmark img/.test(rule.selector)) continue
        for (const declaration of rule.body.split(';')) {
          const [property, value = ''] = declaration.split(/:(.*)/s)
          if (property === undefined || !/^(?:color|background(?:-color)?)$/.test(property.trim())) {
            continue
          }
          expect(value, `${name} ${rule.selector} ${property}`).not.toMatch(literal)
        }
      }
    }
  })

  it('keeps every module hue apart from the coral of an exam and the green of a pass', () => {
    const hue = (hex: string): number => {
      const [red, green, blue] = [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255)
      const max = Math.max(red ?? 0, green ?? 0, blue ?? 0)
      const min = Math.min(red ?? 0, green ?? 0, blue ?? 0)
      if (max === min) return 0
      const delta = max - min
      const raw =
        max === red
          ? ((green ?? 0) - (blue ?? 0)) / delta
          : max === green
            ? ((blue ?? 0) - (red ?? 0)) / delta + 2
            : ((red ?? 0) - (green ?? 0)) / delta + 4
      return (raw * 60 + 360) % 360
    }
    const distance = (first: number, second: number): number => {
      const apart = Math.abs(first - second) % 360
      return Math.min(apart, 360 - apart)
    }
    for (const mode of ['light', 'dark'] as const) {
      const palette = guideColours[mode]
      const modules: Record<string, string> = guideModules[mode]
      for (const token of MODULE_TOKENS) {
        const own = hue(modules[token] ?? '#000')
        // Orange and yellow sit between coral and green; the exams and the sun own them.
        expect(own >= 15 && own <= 75, `${mode} ${token} is warm (${own})`).toBe(false)
        for (const accent of ['coral', 'land-bright', 'sun'] as const) {
          expect(distance(own, hue(palette[accent])), `${mode} ${token} against ${accent}`).toBeGreaterThan(45)
        }
      }
    }
  })

  it('mirrors for Arabic through logical properties only', () => {
    const physical =
      /\b(?:margin|padding|border|inset)-(?:left|right)\b|(?<![\w-])(?:left|right)\s*:|text-align\s*:\s*(?:left|right)|float\s*:\s*(?:left|right)/
    for (const [name, css] of sheets) {
      // The card's fields are printed right-aligned Arabic on both pages, as on the real card.
      const checked = name === 'printCardCss' ? css.replace('text-align: right;', '') : css
      expect(compactCss(checked), name).not.toMatch(physical)
    }
  })

  it('tucks a block corner with logical radii, so no Arabic rule redraws the corners', () => {
    for (const [name, css] of sheets) {
      expect(compactCss(css), name).not.toMatch(/border-(?:top|bottom)-(?:left|right)-radius/)
      const redrawn = rules(css).filter(
        ({ selector, body }) => selector.includes('[dir="rtl"]') && /border(?:-[\w-]+)?-radius/.test(body),
      )
      expect(redrawn.map(({ selector }) => selector), name).toEqual([])
    }
  })
})

describe('the student card', () => {
  it('prints the same colours in light and dark', () => {
    const card = rules(printCardCss).find((rule) => rule.selector === '.print-card')
    expect(card?.body).toContain('color-scheme:light')
    const own = declarations(printCardCss)
    // The printed card's inks are defined once, in Guide Map, and the phone reads the same ones.
    expect(own.get('--ink')).toBe(printedCardInk.ink)
    expect(own.get('--muted')).toBe(printedCardInk.muted)
    expect(printedCardInk.muted).toBe('#44403c')
    // The card reads only the properties it sets itself, never a theme token.
    for (const match of printCardCss.matchAll(/var\((--[\w-]+)/g)) {
      expect(own.has(match[1] ?? ''), `the card reads ${match[1]}`).toBe(true)
    }
  })

  it('sets no text below 9px', () => {
    const sizes = [...compactCss(printCardCss).matchAll(/font-size:([^;}]+)/g)].map((m) => m[1] ?? '')
    expect(sizes.length).toBeGreaterThan(0)
    for (const size of sizes) {
      // Every size is a share of the card with a floor, never a bare container unit.
      const floor = size.match(/^max\((\d+(?:\.\d+)?)px,/)
      expect(floor, size).not.toBeNull()
      expect(Number(floor?.[1]), size).toBeGreaterThanOrEqual(9)
    }
  })

  it('keeps a missing photo inside the photo slot', () => {
    // The placeholder is the same element as the slot; sizing it would cover the whole card.
    const missing = rules(printCardCss).find((rule) => rule.selector === '.print-card-no-photo')
    expect(missing).toBeTruthy()
    expect(missing?.body).not.toMatch(/(^|;)\s*(width|height)\s*:/)
  })
})

describe("today's classes", () => {
  it('shares the timetable row and gives Guide Map rows a rule between untinted neighbours', () => {
    expect(theme.guideMapCss).toContain(theme.sessionRowCss.trim())
    const guide = compactCss(theme.guideMapCss)
    expect(guide).toMatch(/\.guide-ruled > \* \+ \*::before\{[^}]*background:var\(--rule\)/)
    expect(guide).toMatch(
      /\.guide-session-list[^{}]*aria-current="time"[^{}]*::before\{display:none\}/,
    )
  })
})

describe('Guide Map directory headings', () => {
  it('reads mixed-service headings at AA in both schemes', () => {
    const neutral = rules(theme.guideMapCss).find(
      ({ selector }) => selector === '.guide-capsule[data-tone="neutral"]',
    )
    expect(neutral?.body).toContain('background:var(--surface)')
    expect(neutral?.body).toContain('color:var(--ink)')
    for (const [mode, palette] of Object.entries(guideColours)) {
      expect(contrast(palette.ink, palette.surface), mode).toBeGreaterThanOrEqual(4.5)
    }
  })
})

describe('the timetable row', () => {
  const rule = (selector: string) =>
    rules(theme.guideMapCss).find((entry) => entry.selector === selector)?.body ?? ''

  it('uses the shared stacked time, with the start bold and the end secondary', () => {
    expect(rule('.session-time[data-clock]')).toContain('white-space:nowrap')
    expect(rule('.guide-session-list .session-time')).toContain('grid-auto-flow:row')
    expect(rule('.guide-session-list .session-time strong')).toContain('font-weight:800')
    expect(rule('.guide-session-list .session-time span')).toContain('color:var(--secondary)')
  })

  it('ships with the timetable page alone', () => {
    expect(shellSource).toMatch(/screen === 'timetable'[\s\S]{0,80}compactCss\(timetableCss\)/)
    expect(theme.timetableCss).not.toContain(theme.sessionRowCss.trim())
  })
})

describe('the notes rows', () => {
  const sheet = rules(theme.notesCss)
  const body = (selector: string) => sheet.find((entry) => entry.selector === selector)?.body ?? ''

  it('tints a pass in land and a fail in coral, and names no colour of its own', () => {
    for (const scope of ['[data-mark]', '[data-average]']) {
      expect(body(`.notes ${scope} [data-result="pass"]`)).toMatch(/var\(--land(-bright)?\)/)
      expect(body(`.notes ${scope} [data-result="fail"]`)).toContain('var(--coral)')
    }
    expect(theme.notesCss).not.toMatch(/#[0-9a-f]{3,8}\b|var\(--exam|var\(--(pass|fail)\)/i)
  })

  it('keeps the ink on a washed mark at AA in both schemes', () => {
    for (const palette of [guideColours.light, guideColours.dark]) {
      expect(contrast(palette.ink, mix(palette.land, palette.surface, 0.38))).toBeGreaterThanOrEqual(4.5)
      expect(contrast(palette.ink, mix(palette.coral, palette.surface, 0.32))).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('ships with the Notes page alone', () => {
    expect(shellSource).toMatch(/screen === 'notes'[\s\S]{0,80}compactCss\(notesCss\)/)
    expect(theme.guideMapCss).not.toContain('.notes')
  })
})

describe('the exam list', () => {
  const sheet = rules(theme.examScheduleCss)

  it('takes the coral treatment from the shared block and names no colour of its own for it', () => {
    const rows = sheet.filter(({ selector }) => selector.includes('.exam-row'))
    expect(rows.length).toBeGreaterThan(0)
    for (const { body } of rows) expect(body).not.toContain('background:')
  })

  it('ships with the exam page alone', () => {
    expect(shellSource).toMatch(/screen === 'examSchedule'[\s\S]{0,80}compactCss\(examScheduleCss\)/)
  })
})

describe('the transcript', () => {
  const sheet = rules(theme.releveCss)
  const body = (selector: string) => sheet.find((entry) => entry.selector === selector)?.body ?? ''

  it('tints a pass in land and a fail in coral, and names no colour of its own on screen', () => {
    const scope = '.releve :is(table,.releve-terms,.releve-simulator) [data-result'
    expect(body(`${scope}="pass"]`)).toContain('var(--land)')
    expect(body(`${scope}="fail"]`)).toContain('var(--coral)')
    const onScreen = theme.releveCss.slice(0, theme.releveCss.indexOf('@media print'))
    expect(onScreen).not.toMatch(/#[0-9a-f]{3,8}\b|var\(--exam|var\(--(pass|fail|locator-ink)\)/i)
  })

  it('keeps the unit subtotal’s second line at AA on its band in both schemes', () => {
    expect(body('.releve [data-subtotal] > *')).toContain('color-mix(in srgb,var(--ink) 8%,var(--surface))')
    for (const palette of [guideColours.light, guideColours.dark]) {
      expect(contrast(palette.secondary, mix(palette.ink, palette.surface, 0.08))).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('uses only logical sides, so the Arabic page mirrors', () => {
    expect(theme.releveCss).not.toMatch(/\b(?:margin|padding|border)-(?:left|right)\b|(?<![\w-])(?:left|right)\s*:/)
  })

  it('keeps its styles on its own page', () => {
    expect(theme.guideMapCss).not.toContain('.releve')
  })
})

describe('the grade detail', () => {
  const sheet = rules(theme.gradeDetailCss)
  const body = (selector: string) => sheet.find((entry) => entry.selector === selector)?.body ?? ''

  it('says a pass in land on ink and a fail in coral, at AA in both schemes', () => {
    expect(body('.grade-detail [data-result="pass"] .grade-word')).toContain('background:var(--bar);color:var(--land-bright)')
    expect(body('.grade-detail [data-result="fail"] .grade-word')).toContain('background:var(--coral);color:var(--on-bright)')
    for (const palette of [guideColours.light, guideColours.dark]) {
      expect(contrast(palette['land-bright'], palette.bar)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(palette['on-bright'], palette.coral)).toBeGreaterThanOrEqual(4.5)
      // The labels and figures sit straight on the field.
      expect(contrast(palette.ink, palette.land)).toBeGreaterThanOrEqual(4.5)
    }
    expect(theme.gradeDetailCss).not.toMatch(/#[0-9a-f]{3,8}\b|var\(--exam|var\(--(pass|fail)\)/i)
  })

  it('shows a send that could not be confirmed in the Guide Map error style', () => {
    const alert = body('.grade-appeal [role="alert"]')
    expect(alert).toContain('background:var(--error)')
    expect(alert).toContain('color:var(--error-ink)')
    expect(alert).toContain('var(--error-rule)')
  })

  it('keeps Cancel readable under the pointer, which the send button’s hover would not', () => {
    expect(body('.grade-appeal .grade-appeal-cancel')).toContain('color:var(--ink)')
    expect(body('.grade-appeal .grade-appeal-cancel:hover')).toContain('background:var(--selection)')
  })

  it('ships with the grade detail page alone', () => {
    expect(shellSource).toMatch(/screen === 'gradeDetail'[\s\S]{0,80}compactCss\(gradeDetailCss\)/)
    expect(theme.guideMapCss).not.toContain('.grade-')
  })
})

describe('Cartes and Profil', () => {
  const body = (css: string, selector: string) =>
    rules(css).find((entry) => entry.selector === selector)?.body ?? ''

  it('keeps the card pile at its printed measure and sets the print in the Guide Map faces', () => {
    expect(body(theme.cartesCss, '.cartes-stack')).toContain('max-inline-size:40rem')
    // The card reads the self-hosted pair every page loads.
    expect(body(theme.printCardCss, '.print-card')).toContain("font-family:'Bricolage Grotesque','Alexandria'")
  })

  it('hides the screen title and names no colour of its own on either page', () => {
    for (const [css, root] of [[theme.cartesCss, '.cartes'], [theme.profilCss, '.profil']] as const) {
      expect(compactCss(css)).toMatch(new RegExp(`\\${root} \\.screen-skeleton-title\\{position:absolute`))
      expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|var\(--exam|var\(--coral/i)
    }
  })

  it('writes only ink on the field, which secondary would not read on', () => {
    expect(body(theme.profilCss, '.profil-who')).toContain('color:var(--ink)')
    for (const palette of [guideColours.light, guideColours.dark]) {
      expect(contrast(palette.ink, palette.land)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(palette.secondary, palette.surface)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(palette.secondary, palette.ground)).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('prints the cards on white with no field or controls, whatever the theme', () => {
    const paper = blockAfter(theme.cartesCss, '@media print')
    expect(paper).toContain('html body{background:var(--paper)')
    expect(paper).toMatch(/\.coast,[^{]*\.cartes \.year-bar\{display:none/)
    expect(paper).toContain('color:CanvasText')
  })

  it('ships each sheet with its own page', () => {
    expect(shellSource).toMatch(/screen === 'profile'[\s\S]{0,80}compactCss\(profilCss\)/)
    expect(theme.guideMapCss).not.toMatch(/\.(profil|cartes)/)
  })
})

describe('the status screens', () => {
  const screens = [
    ['discharge', 'quitusCss', '.quitus', '.quitus-standing'],
    ['situation', 'situationCss', '.situation-administrative', '.situation-standing'],
    ['enrollments', 'enrollmentsCss', '.enrollments', '.enrollments-current'],
    ['transport', 'transportCss', '.transport', '.transport-standing'],
    ['accommodation', 'hebergementCss', '.hebergement', '.hebergement-standing'],
  ] as const

  it.each(screens)('gives %s its own sheet', (screen, sheet, root) => {
    expect(shellSource).toMatch(new RegExp(`screen === '${screen}'[\\s\\S]{0,80}compactCss\\(${sheet}\\)`))
    expect(theme[sheet]).toContain(`html:has(${root})`)
    expect(theme.guideMapCss).not.toContain(root)
  })

  it.each(screens)('hides the title on %s, writes ink on the field and names no colour', (_, sheet, root, field) => {
    const css = theme[sheet]
    expect(compactCss(css)).toContain(`${root} > h1,${root} .screen-skeleton-title{position:absolute`)
    expect(rules(css).find((rule) => rule.selector === field)?.body).toContain('color:var(--ink)')
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|var\(--exam/i)
  })

  it('ships neither the timetable row nor the exam and average blocks to them', () => {
    expect(theme.guideCoreCss).not.toMatch(/\.session-row|\.guide-exam|\.countdown|\.guide-average/)
    expect(theme.guideMapCss.startsWith(theme.guideCoreCss)).toBe(true)
    for (const [screen] of screens) expect(theme.shipsGuideBlocks(screen), screen).toBe(false)
    for (const screen of ['home', 'timetable', 'examSchedule', 'notes', 'transcript'] as const) {
      expect(theme.shipsGuideBlocks(screen), screen).toBe(true)
    }
    expect(shellSource).toContain('compactCss(shipsGuideBlocks(screen) ? guideMapCss : guideCoreCss)')
  })

  it.each([
    ['transportCss', '.transport'],
    ['hebergementCss', '.hebergement'],
  ] as const)('sets the empty line of %s on the field, in ink', (sheet, root) => {
    const rule = rules(theme[sheet]).find(
      (entry) => entry.selector === `${root} [data-state-view="empty"] > p:first-child`,
    )
    expect(rule?.body).toContain('color:var(--ink)')
    expect(rule?.body).toContain('background:none')
  })

  it('keeps the SETRAM code dark on white with four modules of quiet zone in both schemes', () => {
    const image = rules(theme.transportCss).find((entry) => entry.selector === '.transport figure > img')
    expect(image?.body).toContain('background:var(--paper)')
    const size = Number(image?.body.match(/inline-size:min\(100%,(\d+(?:\.\d+)?)rem\)/)?.[1])
    const padding = Number(image?.body.match(/padding:(\d+(?:\.\d+)?)rem/)?.[1])
    // The smallest code is 21 modules plus the drawn margin of one a side; the padding adds three.
    expect(padding).toBeGreaterThanOrEqual((3 * (size - 2 * padding)) / 23)
    expect(theme.transportCss).not.toContain('prefers-color-scheme')
  })

  it('prints the certificate black on white, without the field status', () => {
    const paper = blockAfter(theme.quitusCss, '@media print')
    expect(paper).toContain('html body{background:var(--paper)')
    expect(paper).toMatch(/\.coast,[^{]*\{display:none/)
    expect(paper).toMatch(/\.quitus-standing[^{]*\{display:none/)
    expect(paper).toContain('color:CanvasText')
  })
})

describe('motion', () => {
  it('runs the call-in-flight bars, and stills them when motion is reduced', () => {
    const bars = rules(signInCss).find((rule) => rule.selector === '.activity i')
    expect(bars?.body).toMatch(/animation:call-in-flight 1\.15s/)
    expect(compactCss(signInCss)).toContain('@keyframes call-in-flight')
    const reduced = blockAfter(signInCss, '@media (prefers-reduced-motion:reduce)')
    expect(reduced).toContain('.activity i{animation:none')
  })

  it('stills every animation and transition app-wide when motion is reduced', () => {
    const reduced = blockAfter(baseCss, '@media (prefers-reduced-motion:reduce)')
    expect(reduced).toMatch(/animation:none !important/)
    expect(reduced).toMatch(/transition:none !important/)
  })
})

describe('Relevé on paper', () => {
  it('prints black on white whatever the system theme paints', () => {
    const print = blockAfter(releveCss, '@media print')
    const rule = (selector: string) => rules(print).find((entry) => entry.selector === selector)?.body ?? ''

    expect(rule('*,*::before,*::after')).toContain('background:transparent !important')
    expect(rule('*,*::before,*::after')).toContain('color:CanvasText !important')
    expect(rule('*,*::before,*::after')).toContain('box-shadow:none !important')
    expect(rule(':root:root,html body')).toContain('background:var(--paper) !important')
    expect(rule(':root:root')).toContain('color-scheme:light')
    // The coastline, the masthead with its tab bar and the floating pills stay off the paper.
    expect(rule('.coast,.masthead,.update-prompt,.demo-banner,.data-region-spinner')).toContain(
      'display:none !important',
    )
  })

  it('ships its sheet with the Relevé page alone', () => {
    const page = readFileSync(new URL('../pages/[locale]/releve.astro', import.meta.url), 'utf8')
    expect(page).toContain('set:html={compactCss(releveCss)}')
    expect(shellSource).not.toContain('releveCss')
  })
})

describe('the shell', () => {
  it('gives the update prompt and demo badge the page tokens and the Guide Map radii', () => {
    const chrome = compactCss(theme.updatePromptCss)
    expect(chrome).not.toMatch(/--[\w-]+:|#[0-9a-f]{3,8}\b/i)
    for (const palette of [guideColours.light, guideColours.dark]) {
      expect(contrast(palette.focus, palette.surface)).toBeGreaterThanOrEqual(3)
      expect(contrast(palette.ink, palette.surface)).toBeGreaterThanOrEqual(4.5)
    }
    const radii = declarations(compactCss(baseCss))
    expect(chrome).toContain(`border-radius:${radii.get('--popover-radius')}`)
    expect(chrome).toContain(`border-radius:${radii.get('--capsule-radius')}`)
    expect(chrome).not.toMatch(/box-shadow|var\(--locator/)
  })

  it('compacts every stylesheet the shell and the pages inline', () => {
    const pages = readdirSync(new URL('../pages/[locale]/', import.meta.url)).filter((file) =>
      file.endsWith('.astro'),
    )
    const sources = [
      ['Shell.astro', shellSource],
      ...pages.map((page) => [
        page,
        readFileSync(new URL(`../pages/[locale]/${page}`, import.meta.url), 'utf8'),
      ]),
    ]
    let inlined = 0
    for (const [file, source] of sources) {
      for (const match of (source ?? '').matchAll(/<style[^>]*set:html=\{(.*?)\}><\/style>/g)) {
        inlined += 1
        expect(match[1], file).toMatch(/^compactCss\(/)
      }
    }
    expect(inlined).toBeGreaterThan(5)
  })

  it('opens every page but sign-in with the masthead and its wordmark', () => {
    expect(shellSource).toMatch(/<header class="masthead[^"]*">/)
    expect(shellSource).toContain('<Wordmark')
    expect(shellSource).toMatch(/screen === 'signIn' \? null :/)
  })
})

describe('the module mark on the schedules', () => {
  it.each(['light', 'dark'] as const)('reads on the Guide Map field and rows in %s', (mode) => {
    const css = mode === 'light' ? baseCss : blockAfter(baseCss, '@media (prefers-color-scheme:dark)')
    const fieldRule = rules(css).find(({ selector }) => selector === '.guide-field-content')
    const field = declarations(fieldRule?.body ?? '')
    const palette = guideColours[mode]
    const rowColours: Record<string, string> = guideModules[mode]
    const current = mix(palette.land, palette.surface, 0.38)
    const next = mix(palette.lilac, palette.surface, mode === 'light' ? 0.4 : 0.16)

    for (const token of MODULE_TOKENS) {
      const row = rowColours[token] ?? '#000'
      expect(
        contrast(field.get(`--${token}`) ?? row, palette.land),
        `${token} on the field`,
      ).toBeGreaterThanOrEqual(4.5)
      expect(contrast(row, palette.surface), `${token} on a sheet`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(row, palette.ground), `${token} on the ground`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(row, current), `${token} on the current row`).toBeGreaterThanOrEqual(3)
      expect(contrast(row, next), `${token} on the next row`).toBeGreaterThanOrEqual(3)
    }
  })

  it('rings the dot in ink on a coral exam row, where no module hue reads', () => {
    const ring = rules(theme.examScheduleCss).find(({ selector }) => selector === '.exam-module [data-dot]')
    expect(ring?.body).toContain('outline:1px solid var(--on-bright)')
    for (const palette of [guideColours.light, guideColours.dark]) {
      expect(contrast(palette['on-bright'], palette.coral)).toBeGreaterThanOrEqual(3)
    }
  })

  it('is a sized dot on Accueil and on Planning examens, whose fill the row sets', () => {
    for (const [name, css, scope] of [
      ['guideMapCss', theme.guideMapCss, '.session-module'],
      ['examScheduleCss', theme.examScheduleCss, '.exam-schedule'],
    ] as const) {
      const dot = rules(css).find(
        (rule) => rule.selector.includes(scope) && rule.selector.includes('[data-dot]'),
      )
      expect(dot?.body, name).toMatch(/inline-size:10px/)
      expect(dot?.body, name).toMatch(/border-radius:50%/)
      expect(dot?.body, name).not.toMatch(/background|color/)
    }
  })

  it('keeps coral off the class rows, where it would read as an exam', () => {
    for (const rule of rules(theme.guideMapCss)) {
      if (!/\.guide-session-list|\.session-/.test(rule.selector)) continue
      expect(rule.body, rule.selector).not.toMatch(/var\(--coral/)
    }
  })
})
