/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createReactNativeMock, createSafeAreaMock, mountReact, type MountedTree } from '../test/rnTestHarness'

vi.mock('react-native', () => createReactNativeMock())
vi.mock('react-native-safe-area-context', () => createSafeAreaMock())

import { AverageBlock } from './GradeBlocks'

const mounted: MountedTree[] = []
afterEach(async () => {
  while (mounted.length > 0) await mounted.pop()?.unmount()
})

describe('the average block', () => {
  it('centres the verdict on the figure, as the row centres the button beside it', async () => {
    const tree = await mountReact(
      <AverageBlock
        locale="fr"
        title="Moyenne"
        mark={{ figure: '11,51', word: 'Validé', result: 'pass' }}
      />,
    )
    mounted.push(tree)

    const word = [...tree.container.querySelectorAll('span')].find((node) => node.textContent === 'Validé')
    expect(word?.parentElement?.getAttribute('data-align-self')).toBe('center')
  })
})
