import type { ScreenState } from '@progres/hooks'
import { messages, type Locale } from '@progres/i18n'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { appealBlockedReason, createAppealWrite, type AppealStage } from './appealWrite'

afterEach(() => {
  vi.useRealTimers()
})

describe('the appeal write', () => {
  it('goes Idle to Submitting to Sent, and sends one request', async () => {
    const stages: AppealStage[] = []
    const send = vi.fn(async () => {})
    const write = createAppealWrite({ send, onChange: (stage) => stages.push(stage) })

    expect(write.stage()).toBe('idle')
    await write.submit()

    expect(send).toHaveBeenCalledTimes(1)
    expect(write.stage()).toBe('sent')
    expect(stages).toEqual(['submitting', 'sent'])
  })

  it('refuses a second press while the first is in flight', async () => {
    // One slow request, so the second press arrives while the first is still in flight.
    const send = vi.fn(
      async (): Promise<void> =>
        new Promise<void>((resolve) => {
          setTimeout(resolve, 0)
        }),
    )
    const write = createAppealWrite({ send })

    const first = write.submit()
    const second = write.submit()
    await Promise.all([first, second])

    expect(send).toHaveBeenCalledTimes(1)
    expect(write.stage()).toBe('sent')
  })

  it('reports a failure as Unconfirmed, and never retries it on its own', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'setInterval'] })
    const send = vi.fn(async (): Promise<void> => {
      throw new TypeError('Network request failed')
    })
    const write = createAppealWrite({ send })

    await write.submit()
    expect(write.stage()).toBe('unconfirmed')

    // Nothing is queued and no timer retries it: the student decides.
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000)
    await write.submit()
    expect(send).toHaveBeenCalledTimes(1)
    expect(write.stage()).toBe('unconfirmed')
  })

  it('retries only on the student’s explicit action, and sends nothing until they confirm again', async () => {
    const send = vi.fn(async (): Promise<void> => {
      throw new Error('MESRS answered 502')
    })
    const write = createAppealWrite({ send })

    await write.submit()
    expect(write.stage()).toBe('unconfirmed')

    write.retry()
    expect(write.stage()).toBe('idle')
    expect(send).toHaveBeenCalledTimes(1)

    send.mockImplementation(async (): Promise<void> => {})
    await write.submit()
    expect(send).toHaveBeenCalledTimes(2)
    expect(write.stage()).toBe('sent')
  })

  it('sends nothing more once the appeal is sent', async () => {
    const send = vi.fn(async () => {})
    const write = createAppealWrite({ send })

    await write.submit()
    await write.submit()
    write.retry()

    expect(send).toHaveBeenCalledTimes(1)
    expect(write.stage()).toBe('sent')
  })
})

describe('why the appeal action is blocked', () => {
  const ready: ScreenState<unknown> = { kind: 'ready', data: [], fetchedAt: 0 }
  const savedCopy: ScreenState<unknown> = { kind: 'saved-copy', data: [], fetchedAt: 0 }
  const cached: ScreenState<unknown> = {
    kind: 'cached',
    data: [],
    fetchedAt: 0,
    reason: 'stale',
  }

  const reason = (
    state: ScreenState<unknown>,
    options: { readonly online?: boolean; readonly hasModule?: boolean; readonly locale?: Locale } = {},
  ): string | null =>
    appealBlockedReason({
      state,
      online: options.online ?? true,
      hasModule: options.hasModule ?? true,
      locale: options.locale ?? 'fr',
    })

  it('allows the write only on a live, ready screen with a module to appeal', () => {
    expect(reason(ready)).toBeNull()
  })

  it('blocks it offline and says nothing will be sent later', () => {
    expect(reason(ready, { online: false })).toBe(messages.fr.appealWrite.offline)
    expect(reason(cached, { online: false })).toBe(messages.fr.appealWrite.offline)
  })

  it('blocks it on a Saved copy, naming the stored data', () => {
    expect(reason(savedCopy)).toBe(messages.fr.appealWrite.notLive)
    expect(reason(savedCopy, { online: false })).toBe(messages.fr.appealWrite.offline)
  })

  it('blocks it on stale data that is not live', () => {
    expect(reason(cached)).toBe(messages.fr.appealWrite.notLive)
  })

  it('blocks it for a module with no id on the wire', () => {
    expect(reason(ready, { hasModule: false })).toBe(messages.fr.appealWrite.noModule)
  })

  it('speaks the student’s language', () => {
    for (const locale of ['fr', 'ar', 'en'] as Locale[]) {
      expect(reason(savedCopy, { locale }), locale).toBe(messages[locale].appealWrite.notLive)
    }
  })
})
