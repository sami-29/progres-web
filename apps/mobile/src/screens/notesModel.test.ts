import { asModuleId } from '@progres/client'
import { interpolate, messages, type Locale } from '@progres/i18n'
import { describe, expect, it } from 'vitest'
import { NOW, STALE_TIME, ccRow, examRow, period, text } from './fixtures'
import { ccModuleKeys, withCcPeriod } from '@progres/hooks'
import { notesModel, periodOptions, type NotesData, type NotesModel } from './notesModel'

const periods = [period(1, 'Semestre 1', 'السداسي 1')]

const data = (overrides: Partial<NotesData> = {}): NotesData => ({
  enrollments: [],
  currentYearCode: null,
  periods,
  exam: [examRow(101, 'Algorithmique', 'الخوارزميات')],
  cc: [ccRow('Algorithmique', 'الخوارزميات')],
  ...overrides,
})

const input = (
  overrides: {
    readonly data?: NotesData | null
    readonly status?: 'pending' | 'success' | 'error'
    readonly online?: boolean
    readonly session?: 'live' | 'saved'
    readonly dataUpdatedAt?: number
    readonly gate?: { readonly reason: string } | null
    readonly locale?: Locale
    readonly segment?: 'exam' | 'cc'
    readonly periodKey?: string | null
  } = {},
): NotesModel => {
  const status = overrides.status ?? 'success'
  const read = overrides.data !== undefined || status === 'success'
  return notesModel({
    query: {
      status,
      ...(read
        ? {
            data: overrides.data === undefined ? data() : overrides.data,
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
    segment: overrides.segment ?? 'exam',
    periodKey: overrides.periodKey ?? null,
  })
}

describe('Notes on the phone', () => {
  it('declares the contract states it can reach', () => {
    expect(input({ status: 'pending' }).kind).toBe('loading')
    expect(input({ status: 'error' }).kind).toBe('error')
    expect(input({ data: data({ exam: [], cc: [] }) }).kind).toBe('empty')
    expect(input({ session: 'saved' }).kind).toBe('saved-copy')
    expect(input({ gate: { reason: 'no-enrolment' } }).kind).toBe('gated')
    expect(input({ online: false }).kind).toBe('cached')
    expect(input({ dataUpdatedAt: NOW - 2 * STALE_TIME }).kind).toBe('cached')
  })

  it('offers the two segments, Examens and Contrôle continu, from the catalogue', () => {
    for (const locale of ['fr', 'ar', 'en'] as Locale[]) {
      const model = input({ locale })
      expect(model.segments.map((segment) => segment.id), locale).toEqual(['exam', 'cc'])
      expect(model.segments.map((segment) => segment.label), locale).toEqual([
        messages[locale].notes.examens,
        messages[locale].notes.controleContinu,
      ])
    }
  })

  it('shows one row per module, with its score and its way into the grade detail', () => {
    const model = input({ data: data({ exam: [examRow(101, 'Algorithmique', 'الخوارزميات', { score: 12 })], cc: [ccRow('Algorithmique', 'الخوارزميات', { score: 8 })] }) })
    expect(model.rows).toHaveLength(1)
    expect(model.rows[0]?.module).toBe('Algorithmique')
    expect(model.rows[0]?.score).toBe(interpolate(messages.fr.notes.score, { score: '12' }))
    expect(model.rows[0]?.open).toBe(messages.fr.notes.open)
    expect(model.rows[0]?.key).toBe('101')

    const ccOnly = input({ segment: 'cc' })
    expect(ccOnly.rows[0]?.score).toBe(interpolate(messages.fr.notes.score, { score: '8' }))
    expect(ccOnly.rows[0]?.key).toBe('101')
  })

  it('says when a score is missing or the student was absent, never showing a bare dash', () => {
    const rows = data({
      exam: [examRow(101, 'Algorithmique', 'الخوارزميات', { score: null })],
      cc: [ccRow('Algorithmique', 'الخوارزميات', { absent: true, score: null })],
    })
    expect(input({ data: rows }).rows[0]?.score).toBe(messages.fr.notes.notGraded)
    expect(input({ data: rows, segment: 'cc' }).rows[0]?.score).toBe(messages.fr.notes.absent)
  })

  it('offers the period selector only when the year has more than one period', () => {
    const onePeriod = input()
    expect(onePeriod.periodOptions).toHaveLength(1)
    expect(onePeriod.showsPeriodSelector).toBe(false)

    const twoPeriods = input({
      data: data({
        periods: [period(1, 'Semestre 1', 'السداسي 1'), period(2, 'Semestre 2', 'السداسي 2')],
        exam: [
          examRow(101, 'Algorithmique', 'الخوارزميات', { period: text('Semestre 1', 'السداسي 1') }),
          examRow(102, 'Systèmes', 'الأنظمة', { period: text('Semestre 2', 'السداسي 2') }),
        ],
        cc: [],
      }),
    })
    expect(twoPeriods.showsPeriodSelector).toBe(true)
    expect(twoPeriods.periodOptions.map((option) => option.label)).toEqual([
      'Semestre 1',
      'Semestre 2',
    ])
    // No choice made yet: the first period is the active one.
    expect(twoPeriods.activePeriodKey).toBe(twoPeriods.periodOptions[0]?.key)
    expect(twoPeriods.rows.map((row) => row.module)).toEqual(['Algorithmique'])
  })

  it('keeps a row that carries no period, because hiding it would lose a grade', () => {
    const model = input({
      data: data({
        periods: [period(1, 'Semestre 1', 'السداسي 1'), period(2, 'Semestre 2', 'السداسي 2')],
        exam: [
          examRow(101, 'Algorithmique', 'الخوارزميات', { period: text('Semestre 1', 'السداسي 1') }),
          examRow(102, 'Systèmes', 'الأنظمة', { period: null }),
        ],
        cc: [],
      }),
      periodKey: 'at:1',
    })
    expect(model.rows.map((row) => row.module)).toEqual(['Algorithmique', 'Systèmes'])
  })

  it('names the period an empty segment has no note for', () => {
    const model = input({
      data: data({
        periods: [period(1, 'Semestre 1', 'السداسي 1'), period(2, 'Semestre 2', 'السداسي 2')],
        exam: [examRow(101, 'Algorithmique', 'الخوارزميات', { period: text('Semestre 1', 'السداسي 1') })],
        cc: [],
      }),
      segment: 'cc',
      periodKey: 'at:0',
    })
    expect(model.rows).toEqual([])
    expect(model.segmentEmpty).toBe(messages.fr.notes.emptySegment)
  })

  it('says no note is published yet on Empty, with no retry', () => {
    const model = input({ data: data({ exam: [], cc: [] }) })
    expect(model.empty).toBe(messages.fr.notes.empty)
    expect(model.retry).toBeNull()
  })

  it('offers a retry on Error, and says the student is offline when that is the cause', () => {
    expect(input({ status: 'error' }).cause).toBe(messages.fr.notes.errorDetail)
    expect(input({ status: 'error' }).retry).toBe(messages.fr.state.retry)
    expect(input({ status: 'error', online: false }).cause).toBe(messages.fr.notes.offlineDetail)
  })

  it('keeps the notes readable and dated when the data is Cached or saved', () => {
    expect(input({ online: false }).banner).not.toBeNull()
    expect(input({ session: 'saved' }).rows).toHaveLength(1)
    expect(input({ session: 'saved' }).banner).toBeNull()
  })

  it('reads the same list in Arabic', () => {
    const model = input({ locale: 'ar' })
    expect(model.title).toBe(messages.ar.notes.title)
    expect(model.rows[0]?.open).toBe(messages.ar.notes.open)
    expect(model.segments[0]?.label).toBe(messages.ar.notes.examens)
  })

  it('takes the exam period from the CC row when the exam row carries none', () => {
    const exam = withCcPeriod(
      [examRow(101, 'Algorithmique', 'الخوارزميات', { period: null })],
      [ccRow('Algorithmique', 'الخوارزميات', { period: text('Semestre 2', 'السداسي 2') })],
    )
    expect(exam[0]?.period).toEqual(text('Semestre 2', 'السداسي 2'))
  })

  it('keys a CC-only module by its position, since the wire carries no module id', () => {
    expect(ccModuleKeys([], [ccRow('Systèmes', 'الأنظمة')])).toEqual(['cc-1'])
    expect(
      ccModuleKeys([examRow(101, 'Algorithmique', 'الخوارزميات')], [ccRow('Algorithmique', 'الخوارزميات')]),
    ).toEqual(['101'])
  })

  it('derives the period labels from the rows when the level publishes no period list', () => {
    const options = periodOptions(
      [],
      [examRow(101, 'Algorithmique', 'الخوارزميات', { period: text('Semestre 2', 'السداسي 2') })],
      [ccRow('Systèmes', 'الأنظمة', { period: text('Semestre 2', 'السداسي 2') })],
      'fr',
    )
    expect(options).toEqual([{ key: 'label:Semestre 2', label: text('Semestre 2', 'السداسي 2') }])
  })

  it('names a module MESRS sent without a label', () => {
    const model = input({
      data: data({
        exam: [{ ...examRow(101, '', ''), module: { fr: null, ar: null } }],
        cc: [],
      }),
    })
    expect(model.rows[0]?.module).toBe(messages.fr.notes.unnamedModule)
    expect(asModuleId).toBeTypeOf('function')
  })
})
