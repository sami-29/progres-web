import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const COMPONENTS = fileURLToPath(new URL('../components/', import.meta.url))

/** Connexion is the one screen that runs without a session: it makes the client that signs in. */
const UNPROTECTED = new Set(['SignIn.tsx'])

const screenSources = (): readonly { readonly file: string; readonly source: string }[] =>
  readdirSync(COMPONENTS)
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && !UNPROTECTED.has(file))
    .map((file) => ({ file, source: readFileSync(`${COMPONENTS}${file}`, 'utf8') }))

/** What only the boot module may do: build a client, restore a session, wire the page session. */
const STARTUP = [
  /\bcreateProgresClient\s*\(/,
  /\.restore\s*\(/,
  /\busePageSession\s*\(/,
  /\bstartPageSession\s*\(/,
]

describe('protected screens', () => {
  it('take their client, Session identity and online state from the boot module only', () => {
    const offenders = screenSources().flatMap(({ file, source }) =>
      STARTUP.filter((pattern) => pattern.test(source)).map((pattern) => `${file}: ${pattern.source}`),
    )
    expect(offenders).toEqual([])
  })

  it('all boot through the boot module', () => {
    const exported = screenSources().filter(({ source }) =>
      /\bexport (?:function|const) [A-Z]\w*/.test(source) && /\bsignIn\??:/.test(source),
    )
    const unbooted = exported
      // The five academic screens boot through the AcademicScreen they share.
      .filter(({ source }) => !/\bbootScreen\b|<AcademicScreen\b/.test(source))
      .map(({ file }) => file)
    expect(exported.length).toBeGreaterThan(10)
    expect(unbooted).toEqual([])
  })
})

const PAGES = fileURLToPath(new URL('../pages/[locale]/', import.meta.url))

describe('protected pages', () => {
  // A booting screen takes `signIn` and mounts the page session, so the idle rule and the other
  // tabs' session end reach every page.
  it('each hydrate a page session, so the idle rule runs on every one', () => {
    const pages = readdirSync(PAGES).filter((file) => file.endsWith('.astro'))
    const unwatched = pages
      .filter((file) => file !== 'connexion.astro')
      .filter((file) => {
        const source = readFileSync(`${PAGES}${file}`, 'utf8')
        const boots = /client:load/.test(source) && /signIn=\{href\(locale, 'signIn'\)\}/.test(source)
        return !boots
      })
    expect(pages.length).toBeGreaterThan(10)
    expect(unwatched).toEqual([])
  })
})
