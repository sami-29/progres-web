/** @vitest-environment happy-dom */
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountReact } from '../test/rnTestHarness'
import { useScheduleTick } from './useScheduleTick'

const MINUTE = 60_000
const AT_14_17_53 = Date.UTC(2026, 11, 30, 13, 17, 53)

/** Draws the clock minute, so the text is right only if the tick lands when the minute turns. */
function ClockMinute({ interval }: { readonly interval: number | null }) {
  useScheduleTick(interval)
  return <span>{new Date(Date.now()).getUTCMinutes()}</span>
}

const advance = (ms: number) => act(async () => void vi.advanceTimersByTime(ms))

afterEach(() => {
  vi.useRealTimers()
})

describe('useScheduleTick', () => {
  it('redraws when the clock minute turns, not a minute after the screen opened', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    vi.setSystemTime(AT_14_17_53)
    const tree = await mountReact(<ClockMinute interval={MINUTE} />)
    expect(tree.container.textContent).toBe('17')

    await advance(7_000)
    expect(tree.container.textContent).toBe('18')

    await advance(MINUTE)
    expect(tree.container.textContent).toBe('19')
    await tree.unmount()
  })

  it('never redraws with no interval', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    vi.setSystemTime(AT_14_17_53)
    const tree = await mountReact(<ClockMinute interval={null} />)
    await advance(2 * MINUTE)
    expect(tree.container.textContent).toBe('17')
    await tree.unmount()
  })
})
