/** @vitest-environment happy-dom */
import { messages } from '@progres/i18n'
import { cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DataRegion } from './DataRegion'
import { StateView } from './ScreenStates'

afterEach(cleanup)

describe('the shared state view', () => {
  it('paints loading as placeholder rows and nothing else', () => {
    const { container } = render(<StateView kind="loading" rows={4} />)

    expect(container.querySelectorAll('li[data-placeholder]')).toHaveLength(4)
    expect(container.querySelector('.screen-loading')?.getAttribute('data-skeleton')).toBe('list')
    expect(screen.queryByRole('button')).toBeNull()
    expect(container.textContent).toBe('')
  })

  it('paints empty as one message, an optional detail, and no retry', () => {
    const { container } = render(<StateView kind="empty" message="Nothing here" detail="Not yet" />)

    expect(container.querySelector('[data-state-view="empty"]')).toBeTruthy()
    expect(screen.getByText('Nothing here')).toBeTruthy()
    expect(screen.getByText('Not yet')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('paints error as an alert with exactly one retry', () => {
    const onRetry = vi.fn()
    render(
      <StateView
        kind="error"
        message={messages.fr.state.error}
        retryLabel={messages.fr.state.retry}
        onRetry={onRetry}
      />,
    )

    expect(screen.getByRole('alert').textContent).toBe(messages.fr.state.error)
    fireEvent.click(screen.getByRole('button', { name: messages.fr.state.retry }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})

describe('the data region', () => {
  const placeholder = <p data-testid="placeholder">rows</p>

  it('shows the placeholder, not dimmed, on a first read with nothing to hold', () => {
    const { container } = render(
      <DataRegion locale="fr" busy placeholder={placeholder}>
        <p>data</p>
      </DataRegion>,
    )

    const region = container.querySelector('.data-region') as HTMLElement
    expect(region.getAttribute('aria-busy')).toBe('true')
    const body = region.querySelector('.data-region-body') as HTMLElement
    expect(body.hasAttribute('data-holding')).toBe(false)
    expect(body.hasAttribute('inert')).toBe(false)
    expect(screen.getByTestId('placeholder')).toBeTruthy()
    expect(container.querySelector('.data-region-spinner')).toBeNull()
  })

  it('holds the last content, dimmed and inert, with a spinner and a spoken label while busy', () => {
    const view = (busy: boolean, text: string) => (
      <DataRegion locale="fr" busy={busy} placeholder={placeholder}>
        <button type="button">{text}</button>
      </DataRegion>
    )
    const { container, rerender } = render(view(false, 'old'))
    rerender(view(true, 'new'))

    const region = container.querySelector('.data-region') as HTMLElement
    expect(region.getAttribute('aria-busy')).toBe('true')
    const body = region.querySelector('.data-region-body') as HTMLElement
    expect(body.hasAttribute('data-holding')).toBe(true)
    expect(body.hasAttribute('inert')).toBe(true)
    expect(screen.getByText('old')).toBeTruthy()
    expect(screen.queryByText('new')).toBeNull()
    expect(screen.queryByTestId('placeholder')).toBeNull()
    expect(container.querySelector('.data-region-spinner')?.getAttribute('aria-hidden')).toBe('true')
    expect(screen.getByText(messages.fr.state.loading)).toBeTruthy()

    rerender(view(false, 'new'))

    expect(region.getAttribute('aria-busy')).toBe('false')
    expect(body.hasAttribute('inert')).toBe(false)
    expect(screen.getByText('new')).toBeTruthy()
    expect(container.querySelector('.data-region-spinner')).toBeNull()
  })
})
