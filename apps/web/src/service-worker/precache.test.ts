import { describe, expect, it } from 'vitest'
import { collectPrecache, type BuildEntry } from './generate-service-worker'

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)

const entry = (path: string, content = `content of ${path}`): BuildEntry => ({
  path,
  content: bytes(content),
})

/** A miniature `astro build` output: locale shells, hashed bundles and public files. */
const build = (): BuildEntry[] => [
  entry('index.html', '<meta http-equiv="refresh" content="0;url=/fr/">'),
  entry('fr/index.html'),
  entry('ar/index.html'),
  entry('fr/notes/index.html'),
  entry('_astro/main.4f9c1a2b.js'),
  entry('_astro/hoisted.9e0d7c3a.css'),
  entry('crest.png'),
  entry('favicon.png'),
  entry('cardbg.jpg'),
  entry('print.css'),
  entry('fonts/bricolage-latin.woff2', 'latin font bytes'),
  entry('fonts/alexandria-arabic.woff2', 'arabic font bytes'),
  entry('fonts/OFL-alexandria.txt', 'a licence'),
  entry('sw.js', '// the previous build'),
]

describe('the service-worker precache manifest', () => {
  it('precaches every prerendered shell and hashed asset, and nothing else', () => {
    const { precache } = collectPrecache(build())

    expect(precache).toContain('/fr/index.html')
    expect(precache).toContain('/ar/index.html')
    expect(precache).toContain('/fr/notes/index.html')
    expect(precache).toContain('/_astro/main.4f9c1a2b.js')
    expect(precache).toContain('/_astro/hoisted.9e0d7c3a.css')

    expect(precache).not.toContain('/crest.png')
    expect(precache).not.toContain('/favicon.png')
    expect(precache).not.toContain('/cardbg.jpg')
    expect(precache).not.toContain('/print.css')
    expect(precache).not.toContain('/sw.js')
  })

  it('precaches the self-hosted fonts, so a cold offline load keeps its typefaces (#141)', () => {
    const { precache } = collectPrecache(build())

    expect(precache).toContain('/fonts/bricolage-latin.woff2')
    expect(precache).toContain('/fonts/alexandria-arabic.woff2')
    expect(precache).not.toContain('/fonts/OFL-alexandria.txt')
  })

  it('gives a new cache version when a font file changes, because font names carry no hash (#141)', () => {
    const replaceFont = (bytes: string): BuildEntry[] =>
      build().map((item) =>
        item.path === 'fonts/bricolage-latin.woff2' ? entry(item.path, bytes) : item,
      )

    expect(collectPrecache(replaceFont('a redrawn font')).version).not.toBe(
      collectPrecache(build()).version,
    )
  })

  it('never precaches the API, so student data cannot enter the cache', () => {
    const { precache } = collectPrecache([...build(), entry('api/session/logout.json')])

    expect(precache.some((url) => url === '/api' || url.startsWith('/api/'))).toBe(false)
  })

  it('derives a cache version from the content that changes with the build', () => {
    const first = collectPrecache(build())
    const same = collectPrecache([...build()].reverse())
    const changed = collectPrecache([
      entry('index.html', '<meta http-equiv="refresh" content="0;url=/fr/">'),
      entry('fr/index.html', 'a newer shell'),
      entry('ar/index.html'),
      entry('fr/notes/index.html'),
      entry('_astro/main.4f9c1a2b.js'),
      entry('_astro/hoisted.9e0d7c3a.css'),
    ])

    expect(first.version).toMatch(/^[0-9a-f]{8}$/)
    expect(same.version).toBe(first.version)
    expect(changed.version).not.toBe(first.version)
    expect(changed.precache).toContain('/fr/index.html')
  })

  it('gives the same version to the same content built in two folders', () => {
    // Astro derives each island id from the component's absolute path, so the id differs by folder.
    const shell = (id: string): BuildEntry[] => [
      entry(
        'fr/index.html',
        `<astro-island uid="${id}" component-url="/_astro/Notes.4f9c1a2b.js"></astro-island>`,
      ),
      entry('_astro/Notes.4f9c1a2b.js', 'export const notes = 1'),
    ]
    const here = collectPrecache(shell('Z1x9aB'))
    const there = collectPrecache(shell('k7Qm2Pd'))

    expect(there.version).toBe(here.version)
  })

  it('still gives a new version when shipped content changes', () => {
    const shell = (text: string): BuildEntry[] => [
      entry('fr/index.html', `<astro-island uid="Z1x9aB">${text}</astro-island>`),
    ]

    expect(collectPrecache(shell('Notes')).version).not.toBe(collectPrecache(shell('Releves')).version)
  })

  it('orders the manifest so two builds of the same output are identical', () => {
    expect(collectPrecache(build()).precache).toEqual(collectPrecache([...build()].reverse()).precache)
  })

  it('refuses a build that produced no prerendered shells', () => {
    expect(() => collectPrecache([entry('_astro/main.4f9c1a2b.js')])).toThrow()
  })
})
