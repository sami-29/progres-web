/** @vitest-environment happy-dom */
import { messages } from '@progres/i18n'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createReactNativeMock, createSafeAreaMock, mountReact, press, type MountedTree } from '../test/rnTestHarness'

vi.mock('react-native', () => createReactNativeMock())
vi.mock('react-native-safe-area-context', () => createSafeAreaMock())

import { ScreenErrorBoundary, StateEmpty, StateError, StateLoading } from './ScreenStates'

const mounted: MountedTree[] = []
afterEach(async () => {
  while (mounted.length > 0) await mounted.pop()?.unmount()
  vi.restoreAllMocks()
})

const mount = async (element: Parameters<typeof mountReact>[0]) => {
  const tree = await mountReact(element)
  mounted.push(tree)
  return tree
}

const retry = (tree: MountedTree) => tree.container.querySelector<HTMLButtonElement>('[data-testid="screen:retry"]')

describe('the shared screen states', () => {
  it('loads as the layout’s own shape, named for a screen reader, never a spinner', async () => {
    const tree = await mount(<StateLoading locale="fr" rows={3} />)

    const bar = tree.container.querySelector('[role="progressbar"]')
    expect(bar?.getAttribute('aria-label')).toBe(messages.fr.state.loading)
    expect(tree.container.querySelector('[data-testid="activity-indicator"]')).toBeNull()
  })

  it('says what is empty and offers no retry', async () => {
    const tree = await mount(<StateEmpty message="Aucune note n’est encore publiée." />)

    expect(tree.container.textContent).toBe('Aucune note n’est encore publiée.')
    expect(retry(tree)).toBeNull()
  })

  it('names the error and offers the one retry', async () => {
    let retried = 0
    const tree = await mount(<StateError locale="ar" onRetry={() => (retried += 1)} />)

    expect(tree.container.querySelector('[role="alert"]')?.textContent).toBe(messages.ar.state.error)
    expect(retry(tree)?.textContent).toBe(messages.ar.state.retry)
    await press(retry(tree)!)
    expect(retried).toBe(1)
  })

  it('shows the error state with a retry when a screen fails to render, then renders it again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    let broken = true
    function Fragile() {
      if (broken) throw new Error('render failed')
      return <span>Notes</span>
    }

    const tree = await mount(
      <ScreenErrorBoundary locale="fr">
        <Fragile />
      </ScreenErrorBoundary>,
    )

    expect(tree.container.querySelector('[role="alert"]')?.textContent).toBe(messages.fr.state.error)
    broken = false
    await press(retry(tree)!)
    expect(tree.container.textContent).toBe('Notes')
  })
})
