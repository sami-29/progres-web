/** @vitest-environment happy-dom */
import { guideColours } from '@progres/guide-map'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createReactNativeMock, createSafeAreaMock, mountReact, type MountedTree } from '../test/rnTestHarness'

vi.mock('react-native', () => createReactNativeMock())
vi.mock('react-native-safe-area-context', () => createSafeAreaMock())

import { StatusBarCovered } from '../appContext'
import { GuidePage } from './GuideFrame'

const mounted: MountedTree[] = []
afterEach(async () => {
  while (mounted.length > 0) await mounted.pop()?.unmount()
})

describe('a Guide Map page under the status bar', () => {
  it('paints the status bar strip in the field rather than leaving a band of ground above it', async () => {
    const tree = await mountReact(<GuidePage locale="fr" edges={['top']}>field</GuidePage>)
    mounted.push(tree)

    const strip = tree.container.querySelector('[data-testid="guide:status-land"]')
    expect(strip?.getAttribute('data-bg')).toBe(guideColours.light.land)
    expect(strip?.getAttribute('data-edges')).toBe('top')
    const page = tree.container.querySelector('[data-edges]')
    expect(page?.getAttribute('data-edges')).not.toContain('top')
  })

  it('drops the strip under the Saved copy banner, which already covers the status bar', async () => {
    const tree = await mountReact(
      <StatusBarCovered.Provider value>
        <GuidePage locale="fr" edges={['top']}>field</GuidePage>
      </StatusBarCovered.Provider>,
    )
    mounted.push(tree)

    expect(tree.container.querySelector('[data-testid="guide:status-land"]')).toBeNull()
  })

  it('leaves a page under a native header without the strip', async () => {
    const tree = await mountReact(<GuidePage locale="fr">field</GuidePage>)
    mounted.push(tree)

    expect(tree.container.querySelector('[data-testid="guide:status-land"]')).toBeNull()
  })
})
