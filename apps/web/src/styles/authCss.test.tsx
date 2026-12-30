import { readFileSync } from 'node:fs'
import { messages } from '@progres/i18n'
import { render } from 'preact-render-to-string'
import { describe, expect, it } from 'vitest'
import type { CguClient } from '../components/CguGate'
import { ScreenLoading, cguClasses } from '../components/ScreenStates'
import { CguPage } from '../components/CguPage'
import { SignIn, signInClasses, type SignInClient } from '../components/SignIn'
import { SCREEN_SLUGS, type ScreenName } from '../routes'
import {
  baseCss,
  cguCss,
  compactCss,
  gateCss,
  screenFrameCss,
  shipsGateCss,
  shipsGuideBlocks,
  signInCss,
} from './theme'

const pageSource = (name: 'connexion' | 'cgu') =>
  readFileSync(new URL(`../pages/[locale]/${name}.astro`, import.meta.url), 'utf8')

const themeSource = readFileSync(new URL('./theme.ts', import.meta.url), 'utf8')
const shellSource = readFileSync(new URL('../layouts/Shell.astro', import.meta.url), 'utf8')

const signInClient: SignInClient = {
  getMfaStatus: async () => false,
  login: async () => {
    throw new Error('the server render never signs in')
  },
}

const cguClient: CguClient = {
  restore: async () => null,
  getStudent: async () => {
    throw new Error('the server render never reads a student')
  },
  acceptTerms: async () => undefined,
}

const selectorsIn = (classes: Record<string, string>) =>
  Object.values(classes).map((name) => `.${name}`)

/** A physical side in a rule would not mirror on the Arabic page. */
const physicalSide = /\b(?:margin|padding|border)-(?:left|right)\b|(?<![\w-])(?:left|right)\s*:/

describe('auth screen styling', () => {
  it('renders the sign-in root with its class and no inline style', () => {
    const html = render(
      <SignIn locale="fr" next="/fr/" client={signInClient} isOnline={() => true} />,
    )
    expect(html).toContain(`class="${signInClasses.root}"`)
    expect(html).not.toContain('style=')
  })

  it('renders the CGU root with its class and no inline style', () => {
    const html = render(
      <CguPage
        locale="ar"
        next="/ar/"
        signIn="/ar/connexion"
        client={cguClient}
        isOnline={() => true}
        onLeave={() => undefined}
      />,
    )
    expect(html).toContain(`class="${cguClasses.root}"`)
    expect(html).not.toContain('style=')
  })

  it('defines a rule for every class the screens render', () => {
    for (const selector of selectorsIn(signInClasses)) {
      expect(signInCss, selector).toContain(`${selector} {`)
    }
    for (const selector of selectorsIn(cguClasses)) {
      expect(cguCss, selector).toContain(`${selector} {`)
    }
  })

  it('keeps the auth and screen-frame stylesheets apart, each behind its own doc comment', () => {
    // A merge once joined the two passes after one shared `/**`, which left a broken literal.
    expect(themeSource).not.toMatch(/^(?:<{7}|={7}|>{7})/m)
    for (const name of ['signInCss', 'cguCss', 'screenFrameCss']) {
      expect(themeSource, name).toContain(`*/\nexport const ${name} = \``)
    }
    expect(new Set([signInCss, cguCss, screenFrameCss]).size).toBe(3)
    expect(screenFrameCss).toContain('.screen-skeleton')
  })

  it('injects the screen frame from the shell every screen renders through', () => {
    expect(shellSource).toContain("from '../styles/theme'")
    expect(shellSource).toContain('set:html={compactCss(screenFrameCss)}')
  })

  it('injects each screen stylesheet from the page that renders it', () => {
    const connexion = pageSource('connexion')
    expect(connexion).toContain("from '../../styles/theme'")
    expect(connexion).toContain('set:html={compactCss(signInCss)}')

    const cgu = pageSource('cgu')
    expect(cgu).toContain("from '../../styles/theme'")
    expect(cgu).toContain('set:html={compactCss(cguCss)}')
  })

  it('sends a signed-in student from Connexion to Accueil, never through the CGU page', () => {
    const connexion = pageSource('connexion')
    expect(connexion).toContain("next={href(locale, 'home')}")
    expect(connexion).not.toContain("'terms'")
  })

  it('paints the CGU loading state as the card, with one status and the skeleton', () => {
    const html = render(
      <CguPage
        locale="fr"
        next="/fr/"
        signIn="/fr/connexion"
        client={cguClient}
        isOnline={() => true}
        onLeave={() => undefined}
      />,
    )

    // The auth pass frames the screen, the home pass reserves the layout inside that frame.
    expect(html).toContain(`class="${cguClasses.root}"`)
    expect(html).toContain(`class="${cguClasses.card}"`)
    expect(html).toContain(`class="${cguClasses.body}"`)
    expect(html).toContain('aria-busy="true"')
    expect(html).toContain('data-skeleton')
    expect(html.match(/role="status"/g)).toHaveLength(1)
    expect(html).toContain(messages.fr.state.loading)
  })

  it('gives a guarded screen its own class and skeleton, not the CGU card', () => {
    const html = render(<ScreenLoading locale="fr" frame={{ className: 'notes', skeleton: 'list' }} />)

    expect(html).toContain('class="notes"')
    expect(html).not.toContain(cguClasses.card)
    expect(html).toContain('data-skeleton="list"')
    expect(html.match(/role="status"/g)).toHaveLength(1)
    expect(html).toContain(messages.fr.state.loading)
  })

  it('mirrors in Arabic: both blocks use logical properties only', () => {
    expect(baseCss).not.toContain('.guilloche {')
    for (const css of [signInCss, cguCss]) {
      expect(css).not.toMatch(physicalSide)
    }
  })

  it('gives the required consent the weight and leaves "stay signed in" the quiet choice', () => {
    // The gate is what a student must act on, so it carries the box and the heavier label; the
    // optional remember option stays a plain 44px line, and enamel is still the submit's alone.
    const rule = (selector: string): string => {
      const start = signInCss.indexOf(`\n${selector} {`)
      expect(start, selector).toBeGreaterThan(-1)
      return signInCss.slice(start, signInCss.indexOf('}', start))
    }
    const option = rule('.remember-option')
    expect(option).toContain('min-block-size: 44px')
    expect(option).toContain('font-size: 15px')
    expect(option).toContain('font-weight: 700')

    const label = rule('.consent-option')
    expect(label).toContain('font-size: 15px')
    expect(label).toContain('font-weight: 800')

    // Both boxes are one drawn control, inked from the palette rather than the browser's accent.
    const box = rule(':is(.remember-option, .consent-option) input')
    expect(box).toContain('appearance: none')
    expect(box).toContain('inline-size: 24px')
    expect(box).toContain('block-size: 24px')
    const boxes = [...signInCss.matchAll(/\.(?:remember|consent)-option[^{]*\{([^}]*)\}/g)].map(
      (match) => match[1] ?? '',
    )
    for (const body of boxes) {
      expect(body).not.toContain('--action')
      expect(body).not.toMatch(physicalSide)
      expect(body).not.toContain('row-reverse')
    }

    // The refusal and the notice under the box both start at the label's edge, past the box.
    expect(rule('.consent-required')).toContain('padding-inline-start: 36px')
    expect(rule('.privacy-notice')).toContain('padding-inline-start: 36px')
  })
})

describe('the auth screens in the Guide Map world', () => {
  it('ships both pages the core sheet alone', () => {
    for (const screen of ['signIn', 'terms'] as const) {
      expect(shipsGuideBlocks(screen), screen).toBe(false)
    }
  })

  it('writes the ministry in ink on the CGU page, since only ink reads on the field', () => {
    expect(cguCss).toContain('.masthead .ministry { color: var(--ink); }')
    expect(signInCss).not.toContain('.ministry')
  })

  it('centres the single column between the phone and the two-column layout', () => {
    const start = signInCss.indexOf('@media (max-width: 900px)')
    const end = signInCss.indexOf('@media (max-width: 670px)', start)
    expect(start).toBeGreaterThan(-1)
    expect(end).toBeGreaterThan(start)
    expect(signInCss.slice(start, end)).toContain('justify-content: center')
  })

  it('stacks the task, the form and the demo in reading order where two columns do not fit', () => {
    const narrow = signInCss.slice(signInCss.indexOf('@media (max-width: 900px)'))
    expect(narrow).toContain('grid-template-areas: "lead" "work" "demo"')
  })

  it('keeps the sign-in frame put in Arabic, with only the text inside running right to left', () => {
    // PRODUCT.md: the field, the split and the blocks hold their side in every language.
    expect(signInCss).toContain('.signin-layout { direction: ltr; }')
    expect(signInCss).toContain('[dir="rtl"] .signin-layout > * { direction: rtl; }')
    expect(signInCss).toContain('[dir="rtl"]:has(.signin-layout) .coast { direction: ltr;')
  })

  it('gives the sign-in and terms controls the Guide Map capsule', () => {
    for (const selector of ['.field input', '.primary', '.demo-button']) {
      const rule = signInCss.slice(signInCss.indexOf(`\n${selector} {`))
      expect(rule.slice(0, rule.indexOf('}')), selector).toContain('var(--capsule-radius)')
    }
    expect(gateCss).toContain('var(--capsule-radius)')
    expect(gateCss).toContain('var(--sheet-radius)')
  })

  it('reserves the terms as they finish: the intro lines, then the action', () => {
    const html = render(
      <CguPage
        locale="fr"
        next="/fr/"
        signIn="/fr/connexion"
        client={cguClient}
        isOnline={() => true}
        onLeave={() => undefined}
      />,
    )

    expect(html).toContain('data-skeleton="terms"')
    expect(html.match(/data-placeholder/g)).toHaveLength(3)
    expect(html).not.toContain('screen-skeleton-row')
  })
})

describe('the CGU gate inside a screen', () => {
  const gateSelectors = selectorsIn(cguClasses).filter((selector) => selector !== `.${cguClasses.root}`)

  it('styles every class the gate draws inside a screen frame, whose own class is the root', () => {
    for (const selector of gateSelectors) {
      expect(gateCss, selector).toContain(`${selector} {`)
    }
  })

  it('is the same rules the CGU page inlines, so the gate looks the same on both', () => {
    expect(cguCss).toContain(gateCss.trim())
    expect(gateCss).not.toContain(`.${cguClasses.root} {`)
  })

  it('reads only theme tokens, so light and dark both follow the page', () => {
    expect(gateCss).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|oklch\(/i)
    expect(gateCss).toContain('var(--surface)')
    expect(gateCss).not.toMatch(physicalSide)
  })

  it('ships on every screen that can show the gate, and the CGU page keeps its own sheet', () => {
    for (const screen of Object.keys(SCREEN_SLUGS) as ScreenName[]) {
      expect(shipsGateCss(screen), screen).toBe(!['signIn', 'terms'].includes(screen))
    }
  })

  it('inlines the sheet in the shell behind that test', () => {
    expect(shellSource).toMatch(
      /shipsGateCss\(screen\) \? \(\s*<style is:global set:html=\{compactCss\(gateCss\)\}>/,
    )
  })

  it('stays small once compacted, because every other screen carries it', () => {
    expect(compactCss(gateCss).length).toBeLessThan(1500)
  })
})
