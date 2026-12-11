import type { ScreenState } from '@progres/hooks'
import { formatDate, interpolate, messages, type Locale } from '@progres/i18n'
import { describe, expect, it } from 'vitest'
import { screenChrome, type ChromeCopy, type ScreenChrome } from './chrome'

const LOCALES: readonly Locale[] = ['fr', 'ar', 'en']
const FETCHED_AT = new Date(2026, 9, 24, 12, 0, 0).getTime()

const copyOf = (locale: Locale): ChromeCopy => {
  const self = messages[locale].timetable
  return {
    title: self.title,
    errorDetail: self.errorDetail,
    offlineDetail: self.offlineDetail,
    cachedStale: self.cachedStale,
  }
}

const chrome = (
  state: ScreenState<unknown>,
  overrides: {
    readonly kind?: ScreenChrome['kind']
    readonly online?: boolean
    readonly emptyText?: string | null
    readonly gateText?: string | null
    readonly locale?: Locale
  } = {},
): ScreenChrome =>
  screenChrome({
    state,
    kind: overrides.kind ?? state.kind,
    locale: overrides.locale ?? 'fr',
    online: overrides.online ?? true,
    copy: copyOf(overrides.locale ?? 'fr'),
    emptyText: overrides.emptyText ?? null,
    gateText: overrides.gateText ?? null,
  })

/** Every string the chrome can render; used to prove upstream text never reaches one. */
const rendered = (model: ScreenChrome): string[] =>
  [model.title, model.banner, model.cause, model.retry, model.gate, model.empty].filter(
    (value): value is string => value !== null,
  )

describe('screen chrome', () => {
  it('shows the title while loading, and nothing that belongs to another state', () => {
    const model = chrome({ kind: 'loading' })
    expect(model.kind).toBe('loading')
    expect(model.title).toBe(copyOf('fr').title)
    expect(model.banner).toBeNull()
    expect(model.cause).toBeNull()
    expect(model.retry).toBeNull()
    expect(model.gate).toBeNull()
    expect(model.empty).toBeNull()
  })

  it('names what is missing on Empty, and never offers a retry there', () => {
    for (const locale of LOCALES) {
      const model = chrome({ kind: 'empty' }, { locale, emptyText: messages[locale].timetable.empty })
      expect(model.kind, locale).toBe('empty')
      expect(model.empty, locale).toBe(messages[locale].timetable.empty)
      expect(model.retry, locale).toBeNull()
      expect(model.cause, locale).toBeNull()
    }
  })

  it('gives an error a plain cause and the catalogue retry, and no upstream body', () => {
    const upstream = new Error('MESRS: seanceEmploi/inscription/42 refused by upstream host')
    const model = chrome({ kind: 'error', error: upstream })

    expect(model.cause).toBe(copyOf('fr').errorDetail)
    expect(model.retry).toBe(messages.fr.state.retry)
    expect(rendered(model).some((value) => value.includes('seanceEmploi'))).toBe(false)
    expect(rendered(model).some((value) => value.includes('refused by upstream host'))).toBe(false)
  })

  it('says the student is offline when the failure was the connection', () => {
    const model = chrome({ kind: 'error', error: new TypeError('Network request failed') }, { online: false })
    expect(model.cause).toBe(copyOf('fr').offlineDetail)
    expect(model.retry).toBe(messages.fr.state.retry)
  })

  it('dates the banner of a Cached screen, offline and stale alike', () => {
    const data = [{ id: 1 }]
    for (const locale of LOCALES) {
      const offline = chrome(
        { kind: 'cached', data, fetchedAt: FETCHED_AT, reason: 'offline' },
        { locale },
      )
      const date = formatDate(locale, FETCHED_AT)
      expect(offline.kind, locale).toBe('cached')
      expect(offline.banner, locale).toBe(
        interpolate(messages[locale].banner.offline, { date }),
      )

      const stale = chrome(
        { kind: 'cached', data, fetchedAt: FETCHED_AT, reason: 'stale' },
        { locale },
      )
      expect(stale.banner, locale).toBe(
        interpolate(messages[locale].timetable.cachedStale, { date }),
      )
    }
  })

  it('leaves the Saved copy banner to the shell, which mounts it above every screen', () => {
    const model = chrome({ kind: 'saved-copy', data: [{ id: 1 }], fetchedAt: FETCHED_AT })
    expect(model.kind).toBe('saved-copy')
    expect(model.banner).toBeNull()
    expect(model.retry).toBeNull()
  })

  it('renders a gate reason, never a bare disabled control', () => {
    const reason = interpolate(messages.fr.gates.historicalYear, { year: '2025-2026' })
    const model = chrome(
      { kind: 'gated', reason: 'historical-year', data: null, fetchedAt: null },
      { gateText: reason },
    )
    expect(model.kind).toBe('gated')
    expect(model.gate).toBe(reason)
  })

  it('reports the screen as empty when the data has no rows, under the catalogue wording', () => {
    const model = chrome(
      { kind: 'ready', data: [], fetchedAt: FETCHED_AT },
      { kind: 'empty', emptyText: messages.fr.timetable.empty },
    )
    expect(model.kind).toBe('empty')
    expect(model.empty).toBe(messages.fr.timetable.empty)
    expect(model.retry).toBeNull()
  })
})
