import { messages, type Locale } from '@progres/i18n'
import { describe, expect, it } from 'vitest'
import { NOW, STALE_TIME, examEntry, text } from './fixtures'
import { examScheduleModel, groupExams, type ExamScheduleModel } from './examScheduleModel'

const input = (
  overrides: {
    readonly data?: ReturnType<typeof examEntry>[] | null
    readonly status?: 'pending' | 'success' | 'error'
    readonly online?: boolean
    readonly session?: 'live' | 'saved'
    readonly dataUpdatedAt?: number
    readonly gate?: { readonly reason: string } | null
    readonly locale?: Locale
  } = {},
): ExamScheduleModel => {
  const status = overrides.status ?? 'success'
  // A first read has nothing on screen yet; a failed read keeps nothing to show either.
  const read = overrides.data !== undefined || status === 'success'
  return examScheduleModel({
    query: {
      status,
      ...(read
        ? {
            data:
              overrides.data === undefined
                ? [examEntry('2026-11-02', '09:00', 'Algorithmique')]
                : overrides.data,
            dataUpdatedAt: overrides.dataUpdatedAt ?? NOW,
          }
        : {}),
      ...(status === 'error' ? { error: new Error('500') } : {}),
    },
    session: overrides.session ?? 'live',
    online: overrides.online ?? true,
    now: NOW,
    staleTime: STALE_TIME,
    gate: overrides.gate ?? null,
    locale: overrides.locale ?? 'fr',
  })
}

const formatDay = (locale: Locale, date: string): string => {
  const text = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(Date.parse(date)))
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1)
}

describe('Planning examens on the phone', () => {
  it('declares the contract states it can reach', () => {
    expect(input({ status: 'pending' }).kind).toBe('loading')
    expect(input({ status: 'error' }).kind).toBe('error')
    expect(input({ data: [] }).kind).toBe('empty')
    expect(input({ session: 'saved' }).kind).toBe('saved-copy')
    expect(input({ gate: { reason: 'no-enrollment' } }).kind).toBe('gated')
    expect(input({ online: false }).kind).toBe('cached')
    expect(input({ dataUpdatedAt: NOW - 2 * STALE_TIME }).kind).toBe('cached')
  })

  it('groups every sitting by date, then by period within that date', () => {
    const groups = groupExams(
      [
        examEntry('2026-11-03', '11:00', 'Systèmes', { period: text('Semestre 1', 'السداسي 1') }),
        examEntry('2026-11-02', '14:00', 'Anglais', { period: text('Semestre 1', 'السداسي 1') }),
        examEntry('2026-11-02', '09:00', 'Algorithmique', { period: text('Semestre 1', 'السداسي 1') }),
        examEntry('2026-11-02', '16:00', 'Mathématiques', {
          period: text('Semestre 2', 'السداسي 2'),
        }),
      ],
      'fr',
      { periodUnknown: messages.fr.examSchedule.periodUnknown, dateUnknown: messages.fr.examSchedule.dateUnknown },
    )

    expect(groups.map((group) => group.label)).toEqual([
      formatDay('fr', '2026-11-02'),
      formatDay('fr', '2026-11-03'),
    ])
    expect(groups[0]?.periods.map((p) => p.label)).toEqual(['Semestre 1', 'Semestre 2'])
    expect(groups[0]?.periods[0]?.entries.map((entry) => entry.module.fr)).toEqual([
      'Algorithmique',
      'Anglais',
    ])
  })

  it('sorts an unreadable date last and names it as unknown', () => {
    const groups = groupExams(
      [examEntry('not-a-date', '09:00', 'Algorithmique'), examEntry('2026-11-02', '09:00', 'Systèmes')],
      'fr',
      { periodUnknown: messages.fr.examSchedule.periodUnknown, dateUnknown: messages.fr.examSchedule.dateUnknown },
    )
    expect(groups.at(-1)?.label).toBe('not-a-date')
    const nullDate = groupExams([examEntry(null, '09:00', 'Systèmes')], 'fr', {
      periodUnknown: messages.fr.examSchedule.periodUnknown,
      dateUnknown: messages.fr.examSchedule.dateUnknown,
    })
    expect(nullDate[0]?.label).toBe(messages.fr.examSchedule.dateUnknown)
  })

  it('names a period MESRS did not send instead of showing an empty heading', () => {
    const groups = groupExams([examEntry('2026-11-02', '09:00', 'Systèmes', { period: null })], 'fr', {
      periodUnknown: messages.fr.examSchedule.periodUnknown,
      dateUnknown: messages.fr.examSchedule.dateUnknown,
    })
    expect(groups[0]?.periods[0]?.label).toBe(messages.fr.examSchedule.periodUnknown)
  })

  it('shows the time, the duration and the room of each sitting as data', () => {
    const model = input({
      data: [examEntry('2026-11-02', '09:00', 'Algorithmique', { duration: 90 })],
    })
    const entry = model.days[0]?.periods[0]?.entries[0]
    expect(entry?.module).toBe('Algorithmique')
    expect(entry?.time).toBe('09:00')
    expect(entry?.duration).toBe('90 min')
    expect(entry?.room).toBe('Salle 4')
  })

  it('leads with the next timed exam on the Algiers clock and keeps the untimed sitting in the list', () => {
    const model = input({
      data: [
        examEntry('2026-11-03', '09:00', 'Systèmes'),
        examEntry('2026-11-02', null, 'Anglais'),
        examEntry('2026-11-02', '09:00', 'Algorithmique'),
      ],
    })

    expect(model.lead).toMatchObject({
      module: 'Algorithmique',
      countdownAt: Date.UTC(2026, 10, 2, 8),
      time: '09:00',
      room: 'Salle 4',
    })
    expect(model.days[0]?.periods[0]?.entries.map((entry) => entry.module)).toContain('Anglais')
  })

  it('leads with a dated untimed sitting when there is no countdown', () => {
    expect(input({ data: [examEntry('2026-11-02', null, 'Anglais')] }).lead).toMatchObject({
      module: 'Anglais',
      countdownAt: null,
      time: null,
    })
  })

  it('says nothing is published on Empty, with no retry', () => {
    const model = input({ data: [] })
    expect(model.empty).toBe(messages.fr.examSchedule.empty)
    expect(model.retry).toBeNull()
  })

  it('offers a retry on Error, and names the connection when that is the cause', () => {
    const online = input({ status: 'error' })
    expect(online.cause).toBe(messages.fr.examSchedule.errorDetail)
    expect(online.retry).toBe(messages.fr.state.retry)
    expect(input({ status: 'error', online: false }).cause).toBe(
      messages.fr.examSchedule.offlineDetail,
    )
  })

  it('keeps the sitting readable and dated when the data is Cached or saved', () => {
    expect(input({ online: false }).banner).not.toBeNull()
    expect(input({ session: 'saved' }).days.length).toBe(1)
    expect(input({ session: 'saved' }).banner).toBeNull()
  })

  it('reads the same schedule in Arabic, with Arabic headings', () => {
    const model = input({ locale: 'ar' })
    expect(model.title).toBe(messages.ar.examSchedule.title)
    expect(model.days[0]?.label).toBe(formatDay('ar', '2026-11-02'))
    expect(model.days[0]?.periods[0]?.label).toBe('السداسي 1')
  })
})
