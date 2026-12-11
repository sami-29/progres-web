/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useRefetchPolicy } from './useRefetchPolicy'

function Probe({ online, reload }: { readonly online: boolean; readonly reload: () => void }) {
  useRefetchPolicy(online, reload)
  return null
}

afterEach(cleanup)

describe('the refetch policy', () => {
  it('reads nothing on mount, and again when the connection comes back', () => {
    const reload = vi.fn()
    const view = render(<Probe online={false} reload={reload} />)
    expect(reload).not.toHaveBeenCalled()

    view.rerender(<Probe online reload={reload} />)
    expect(reload).toHaveBeenCalledTimes(1)

    view.rerender(<Probe online={false} reload={reload} />)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('reads again on focus only while online', () => {
    const reload = vi.fn()
    const view = render(<Probe online reload={reload} />)

    fireEvent.focus(window)
    expect(reload).toHaveBeenCalledTimes(1)

    view.rerender(<Probe online={false} reload={reload} />)
    fireEvent.focus(window)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('stops listening on unmount', () => {
    const reload = vi.fn()
    const view = render(<Probe online reload={reload} />)
    view.unmount()

    fireEvent.focus(window)
    expect(reload).not.toHaveBeenCalled()
  })
})
