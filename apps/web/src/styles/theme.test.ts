import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { MODULE_HUES } from '../components/moduleColour'
import * as theme from './theme'
import { baseCss, compactCss, releveCss, signInCss, printCardCss, themes } from './theme'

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
    .map((channel) => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4))
  return 0.2126 * (red ?? 0) + 0.7152 * (green ?? 0) + 0.0722 * (blue ?? 0)
}

const contrast = (first: string, second: string): number => {
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a)
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05)
}

/** One token per hue of the module colour key, numbered from 1 as `moduleHue` answers. */
const MODULE_TOKENS = Array.from({ length: MODULE_HUES }, (_, index) => `module-${index + 1}`)

/** The token every screen paints with; light and dark must both define each one. */
const WORLD_TOKENS = [
  'ground',
  'surface',
  'ink',
  'secondary',
  'rule',
  'control-border',
  'action',
  'action-hover',
  'on-action',
  'selection',
  'disabled',
  'locator',
  'locator-ink',
  'exam',
  'exam-ink',
  'exam-accent',
  'error',
  'error-ink',
  'error-rule',
  'focus',
  'glass-frame',
  'glass-light',
  'glass-dark',
  'pass',
  'fail',
  ...MODULE_TOKENS,
]

/** Text set in the first token on a ground of the second, anywhere in the app. */
const TEXT_PAIRS: [string, string][] = [
  ['ink', 'ground'],
  ['ink', 'surface'],
  ['ink', 'locator'],
  ['ink', 'disabled'],
  ['ink', 'selection'],
  ['ink', 'exam'],
  ['ink', 'exam-accent'],
  ['ink', 'error'],
  ['secondary', 'ground'],
  ['secondary', 'surface'],
  ['secondary', 'locator'],
  ['secondary', 'disabled'],
  ['secondary', 'selection'],
  ['action', 'ground'],
  ['action', 'surface'],
  ['on-action', 'action'],
  ['on-action', 'action-hover'],
  ['locator-ink', 'locator'],
  ['locator-ink', 'surface'],
  ['locator-ink', 'ground'],
  ['locator-ink', 'selection'],
  ['exam-ink', 'exam'],
  ['exam-ink', 'exam-accent'],
  ['error-ink', 'error'],
  ['error-ink', 'surface'],
  ['error-ink', 'ground'],
  ['pass', 'ground'],
  ['pass', 'surface'],
  ['fail', 'ground'],
  ['fail', 'surface'],
  // A module's hue marks its rows and may set its name, so it is held to text contrast.
  ...MODULE_TOKENS.flatMap((token): [string, string][] => [
    [token, 'ground'],
    [token, 'surface'],
  ]),
]

/** Boundaries and indicators that identify a control: WCAG 1.4.11 asks 3:1 of each. */
const UI_PAIRS: [string, string][] = [
  ['control-border', 'ground'],
  ['control-border', 'surface'],
  ['focus', 'ground'],
  ['focus', 'surface'],
  ['focus', 'locator'],
  ['action', 'ground'],
  ['action', 'locator'],
  // A module's dot sits on a timetable row, and on the locator tint of the class in progress.
  ...MODULE_TOKENS.map((token): [string, string] => [token, 'locator']),
]

const OLD_TOKENS = ['page', 'green', 'gold', 'cream', 'alert', 'alert-tint', 'card-ring', 'skeleton', 'skeleton-strong']

describe('the Campus Reading Room tokens', () => {
  it('defines the same tokens for light and dark', () => {
    expect(Object.keys(themes.light).sort()).toEqual([...WORLD_TOKENS].sort())
    expect(Object.keys(themes.dark).sort()).toEqual([...WORLD_TOKENS].sort())
    for (const value of [...Object.values(themes.light), ...Object.values(themes.dark)]) {
      expect(value).toMatch(/^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/)
    }
  })

  it('paints light by default and dark from the system preference, with no toggle', () => {
    const root = rules(baseCss).find((rule) => rule.selector === ':root')
    expect(root?.body).toContain('color-scheme:light')
    const light = declarations(root?.body ?? '')
    for (const [name, value] of Object.entries(themes.light)) {
      expect(light.get(`--${name}`), name).toBe(value)
    }

    const dark = blockAfter(baseCss, '@media (prefers-color-scheme:dark)')
    expect(dark).toContain(':root{color-scheme:dark;')
    const darkValues = declarations(dark)
    for (const [name, value] of Object.entries(themes.dark)) {
      expect(darkValues.get(`--${name}`), name).toBe(value)
    }

    for (const [name, css] of sheets) {
      expect(css, name).not.toMatch(/data-theme|prefers-color-scheme:\s*light/)
    }
    expect(shellSource).not.toMatch(/data-theme|color-scheme|localStorage/)
  })

  for (const mode of ['light', 'dark'] as const) {
    it(`keeps every text pair at WCAG AA in ${mode}`, () => {
      const palette: Record<string, string> = themes[mode]
      for (const [text, ground] of TEXT_PAIRS) {
        const ratio = contrast(palette[text] ?? '#000', palette[ground] ?? '#000')
        expect(ratio, `${text} on ${ground}`).toBeGreaterThanOrEqual(4.5)
      }
      for (const [indicator, ground] of UI_PAIRS) {
        const ratio = contrast(palette[indicator] ?? '#000', palette[ground] ?? '#000')
        expect(ratio, `${indicator} against ${ground}`).toBeGreaterThanOrEqual(3)
      }
    })
  }

  it('resolves every custom property a stylesheet reads, and none of the old world', () => {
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
        // The partition is a picture of glass, and the crest needs its white backing in dark.
        if (/\.partition|\.wordmark img/.test(rule.selector)) continue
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

  it('reserves the exam amber for the next exam', () => {
    for (const [name, css] of sheets) {
      for (const rule of rules(css)) {
        if (!/var\(--exam/.test(rule.body)) continue
        expect(rule.selector, name).toMatch(/exam|countdown/)
      }
    }
  })

  it('keeps amber out of the module palette, and pass and fail apart from every module', () => {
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
      const palette: Record<string, string> = themes[mode]
      const amber = hue(palette['exam-ink'] ?? '#000')
      for (const token of MODULE_TOKENS) {
        const own = hue(palette[token] ?? '#000')
        // Amber, orange and yellow sit between red and green; the next exam owns them alone.
        expect(own >= 15 && own <= 75, `${mode} ${token} is amber (${own})`).toBe(false)
        expect(distance(own, amber), `${mode} ${token} against the exam amber`).toBeGreaterThan(45)
        for (const result of ['pass', 'fail']) {
          expect(
            distance(own, hue(palette[result] ?? '#000')),
            `${mode} ${token} against ${result}`,
          ).toBeGreaterThan(20)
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
})

describe('the student card', () => {
  it('prints the same colours in light and dark', () => {
    const card = rules(printCardCss).find((rule) => rule.selector === '.print-card')
    expect(card?.body).toContain('color-scheme:light')
    const own = declarations(printCardCss)
    expect(own.get('--muted')).toBe('#44403c')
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
  it('reads the day as the shared locator row, so the class in progress is the same row as Planning', () => {
    // One row component on every screen: the accent it carries here is the timetable's own.
    expect(theme.accueilCss).toContain(theme.sessionRowCss.trim())
    expect(theme.accueilCss).toContain(
      '.today .session-row + .session-row { border-block-start: 1px solid var(--rule); }',
    )
  })

  it('sizes the time column for the start time and its dash', () => {
    const row = rules(theme.accueilCss).find((rule) => rule.selector === '.session-row')
    expect(row?.body ?? '').toMatch(/grid-template-columns:7\.25rem/)
    // The phone keeps the shared row's own column and only trims the sheet's inner padding.
    const flat = compactCss(theme.accueilCss).replace(/\s+/g, ' ')
    expect(flat).toContain('.today .class-list .session-row{padding-inline:16px}')
  })
})

describe('the timetable row', () => {
  const rule = (selector: string) =>
    rules(theme.timetableCss).find((entry) => entry.selector === selector)?.body ?? ''

  it('keeps a clock time on one line, the start bold and the end lighter', () => {
    expect(rule('.session-time[data-clock]')).toContain('white-space:nowrap')
    expect(rule('.session-time strong')).toContain('font-weight:800')
    expect(rule('.session-time span')).toContain('font-weight:400')
  })

  it('ships with the timetable page alone', () => {
    expect(shellSource).toMatch(/screen === 'timetable'[\s\S]{0,80}compactCss\(timetableCss\)/)
    expect(theme.academicCss).not.toMatch(/\.timetable (?:li|\[data-view)/)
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
  it('prints in the light palette whatever the system theme, so dark ink never lands on white', () => {
    const print = blockAfter(releveCss, '@media print')
    const values = declarations(print)
    for (const [name, value] of Object.entries(themes.light)) {
      expect(values.get(`--${name}`), name).toBe(value)
    }
    // The dark block sets `:root`; the print block has to outrank it.
    expect(print).toContain(':root:root{color-scheme:light;')
  })

  it('ships its sheet with the Relevé page alone', () => {
    const page = readFileSync(new URL('../pages/[locale]/releve.astro', import.meta.url), 'utf8')
    expect(page).toContain('set:html={compactCss(releveCss)}')
    expect(shellSource).not.toContain('releveCss')
  })
})

describe('the shell', () => {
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
  for (const mode of ['light', 'dark'] as const) {
    it(`reads 3:1 on the next-exam panel in ${mode}`, () => {
      const palette: Record<string, string> = themes[mode]
      for (const token of MODULE_TOKENS) {
        const ratio = contrast(palette[token] ?? '#000', palette.exam ?? '#000')
        expect(ratio, `${token} against exam`).toBeGreaterThanOrEqual(3)
      }
    })
  }

  it('is a sized dot on Accueil and on Planning examens, whose fill the row sets', () => {
    for (const [name, css, scope] of [
      ['accueilCss', theme.accueilCss, '.home-layout'],
      ['academicCss', theme.academicCss, '.exam-schedule'],
    ] as const) {
      const dot = rules(css).find(
        (rule) => rule.selector.includes(scope) && rule.selector.includes('[data-dot]'),
      )
      expect(dot?.body, name).toMatch(/inline-size:10px/)
      expect(dot?.body, name).toMatch(/border-radius:50%/)
      expect(dot?.body, name).not.toMatch(/background|color/)
    }
  })

  it('leaves amber off every schedule row', () => {
    // `.exam-schedule` is named for exams, so the amber reservation by selector does not guard it.
    for (const css of [theme.accueilCss, theme.academicCss]) {
      for (const rule of rules(css)) {
        if (!/\.exam-schedule|\.class-|\[data-dot\]/.test(rule.selector)) continue
        expect(rule.body, rule.selector).not.toMatch(/var\(--exam/)
      }
    }
  })
})
