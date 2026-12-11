import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * React Native validates `accessibilityRole` on Android and throws while mounting when the value
 * is unknown: `accessibilityRole="heading"` reached a real device as "invalid accessibility role
 * value: heading" and took the screen down. Unit tests render with react-test-renderer, which
 * does not validate the role, so the only cheap guard is a source scan.
 */
const VALID_ROLES = new Set([
  'adjustable',
  'alert',
  'button',
  'checkbox',
  'combobox',
  'grid',
  'header',
  'image',
  'imagebutton',
  'keyboardkey',
  'link',
  'list',
  'listitem',
  'menu',
  'menubar',
  'menuitem',
  'none',
  'progressbar',
  'radio',
  'radiogroup',
  'scrollbar',
  'search',
  'spinbutton',
  'summary',
  'switch',
  'tab',
  'tablist',
  'text',
  'timer',
  'toolbar',
])

const sourceRoot = fileURLToPath(new URL('.', import.meta.url))

const componentFiles = readdirSync(sourceRoot, { recursive: true })
  .map((entry) => String(entry))
  .filter((entry) => entry.endsWith('.tsx') && !entry.endsWith('.test.tsx'))

const roleValues = (source: string): string[] =>
  [...source.matchAll(/accessibilityRole=(?:"([^"]*)"|\{'([^']*)'\})/g)].map(
    (match) => match[1] ?? match[2] ?? '',
  )

describe('accessibility roles', () => {
  it('finds the component files it is meant to check', () => {
    expect(componentFiles.length).toBeGreaterThan(10)
  })

  it('only uses roles React Native accepts on Android', () => {
    const offenders = componentFiles.flatMap((file) => {
      const source = readFileSync(join(sourceRoot, file), 'utf8')
      return roleValues(source)
        .filter((role) => !VALID_ROLES.has(role))
        .map((role) => `${file}: accessibilityRole="${role}"`)
    })

    expect(offenders).toEqual([])
  })

  it('does not use the iOS-only heading role', () => {
    const offenders = componentFiles.filter((file) =>
      readFileSync(join(sourceRoot, file), 'utf8').includes('accessibilityRole="heading"'),
    )

    expect(offenders).toEqual([])
  })
})
