/** @vitest-environment happy-dom */
import { guideColours } from '@progres/guide-map'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createReactNativeMock, mountReact, press, type MountedTree } from '../test/rnTestHarness'

vi.mock('react-native', () => createReactNativeMock())
import { CapsuleTabBar } from './CapsuleTabBar'

const tabs = [
  { key: 'home-1', name: 'home', title: 'Accueil' },
  { key: 'cards-1', name: 'cards', title: 'Cartes' },
  { key: 'profile-1', name: 'profile', title: 'Profil' },
] as const

const mounted: MountedTree[] = []
afterEach(async () => {
  while (mounted.length > 0) await mounted.pop()?.unmount()
})

async function mountBar(focused: number, onPress = vi.fn()) {
  const tree = await mountReact(
    <CapsuleTabBar tabs={tabs} focused={focused} onPress={onPress} bottomInset={0} />,
  )
  mounted.push(tree)
  return { tree, onPress }
}

const tabsOf = (tree: MountedTree) => [...tree.container.querySelectorAll('[role="tab"]')]

describe('the floating capsule tab bar', () => {
  it('names each destination as a tab, the open one selected', async () => {
    const { tree } = await mountBar(1)

    expect(tabsOf(tree).map((tab) => tab.textContent)).toEqual(['Accueil', 'Cartes', 'Profil'])
    expect(tabsOf(tree).map((tab) => tab.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false'])
    expect(tree.container.querySelector('[role="tablist"]')).not.toBeNull()
  })

  it('draws the web phone bar: an ink capsule, the open tab on land in on-bright ink', async () => {
    const { tree } = await mountBar(0)
    const colours = guideColours.light

    expect(tree.container.querySelector('[role="tablist"]')?.getAttribute('data-bg')).toBe(colours.bar)
    const [open, closed] = tabsOf(tree)
    expect(open?.getAttribute('data-bg')).toBe(colours['land-bright'])
    expect(open?.querySelector('[data-color]')?.getAttribute('data-color')).toBe(colours['on-bright'])
    expect(closed?.getAttribute('data-bg')).toBeNull()
    expect(closed?.querySelector('[data-color]')?.getAttribute('data-color')).toBe(colours['on-bar'])
  })

  it('opens the tab pressed', async () => {
    const { tree, onPress } = await mountBar(0)

    await press(tabsOf(tree)[2]!)

    expect(onPress).toHaveBeenCalledWith(2)
  })
})
