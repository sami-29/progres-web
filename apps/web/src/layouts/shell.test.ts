import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const shell = readFileSync(new URL('./Shell.astro', import.meta.url), 'utf8')

describe('the web shell', () => {
  it('mounts the update prompt as a shell state on every prerendered screen', () => {
    expect(shell).toContain('UpdatePrompt')
    expect(shell).toMatch(/<UpdatePrompt[^>]*client:load/)
  })

  it('ships the prompt styles with the shell', () => {
    expect(shell).toContain('updatePromptCss')
  })

  it('draws the three destinations from the one route table, current marked', () => {
    expect(shell).toContain('destinationLinks')
    expect(shell).toContain('destinationOf')
    expect(shell).toMatch(/<nav[^>]*aria-label=\{copy\.nav\.label\}/)
    expect(shell).toContain('aria-current={link.current ? \'page\' : undefined}')
    expect(shell).toContain('shellNavCss')
  })

  it('keeps the navigation off the auth screens, which sit outside the shell', () => {
    expect(shell).toMatch(/active === null \? null :/)
  })
})
