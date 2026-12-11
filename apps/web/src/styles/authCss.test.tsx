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
    const rules = [...signInCss.matchAll(/\.remember-option[^{]*\{([^}]*)\}/g)].map(
      (match) => match[1] ?? '',
    )
    const [option = '', box = ''] = rules

    expect(option).toContain('min-block-size: 44px')
    expect(option).toContain('font-size: 15px')
    expect(option).toContain('font-weight: 700')
    expect(box).toContain('inline-size: 20px')
    expect(box).toContain('block-size: 20px')
    for (const rule of rules) {
      expect(rule).not.toContain('--action')
      expect(rule).not.toMatch(physicalSide)
      expect(rule).not.toContain('row-reverse')
    }

    const consent = [...signInCss.matchAll(/\.consent-option[^{]*\{([^}]*)\}/g)].map(
      (match) => match[1] ?? '',
    )
    const [label = '', control = ''] = consent
    expect(label).toContain('font-size: 15px')
    expect(label).toContain('font-weight: 800')
    expect(control).toContain('inline-size: 22px')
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
