import { asModuleId } from '@progres/client'
import { interpolate, messages, type Locale } from '@progres/i18n'
import { describe, expect, it } from 'vitest'
import { NOW, STALE_TIME, ccRow, examRow, period, periodReport, text } from './fixtures'
import type { PeriodReport } from '@progres/client'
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
    readonly periodKey?: string | null
    readonly reports?: readonly PeriodReport[]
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
    periodKey: overrides.periodKey ?? null,
    ...(overrides.reports === undefined ? {} : { reports: overrides.reports }),
  })
}

describe('Notes on the phone', () => {
  it('names a saved year with no grades as Empty', () => {
    const model = input({ session: 'saved', data: data({ exam: [], cc: [] }) })
    expect(model.kind).toBe('empty')
    expect(model.empty).toBe(messages.fr.notes.empty)
  })

  it('declares the contract states it can reach', () => {
    expect(input({ status: 'pending' }).kind).toBe('loading')
    expect(input({ status: 'error' }).kind).toBe('error')
    expect(input({ data: data({ exam: [], cc: [] }) }).kind).toBe('empty')
    expect(input({ session: 'saved' }).kind).toBe('saved-copy')
    expect(input({ gate: { reason: 'no-enrollment' } }).kind).toBe('gated')
    expect(input({ online: false }).kind).toBe('cached')
    expect(input({ dataUpdatedAt: NOW - 2 * STALE_TIME }).kind).toBe('cached')
  })

  it('names the two columns once, Examen and Contrôle continu, from the catalogue', () => {
    for (const locale of ['fr', 'ar', 'en'] as Locale[]) {
      const model = input({ locale })
      expect(model.columns, locale).toEqual({
        exam: messages[locale].gradeDetail.exam,
        cc: messages[locale].notes.controleContinu,
      })
    }
  })

  it('shows one row per module with both of its marks, and its way into the grade detail', () => {
    const model = input({
      data: data({
        exam: [examRow(101, 'Algorithmique', 'الخوارزميات', { score: 12 })],
        cc: [ccRow('Algorithmique', 'الخوارزميات', { score: 8 })],
      }),
    })
    expect(model.rows).toHaveLength(1)
    expect(model.rows[0]?.module).toBe('Algorithmique')
    expect(model.rows[0]?.exam.map((mark) => mark.score)).toEqual(['12 / 20'])
    expect(model.rows[0]?.cc.map((mark) => mark.score)).toEqual(['8 / 20'])
    expect(model.rows[0]?.open).toBe(messages.fr.notes.open)
    expect(model.rows[0]?.key).toBe('101')
  })

  it('lists a module with only continuous assessment once, keyed by its position', () => {
    const model = input({ data: data({ exam: [], cc: [ccRow('Systèmes', 'الأنظمة', { score: 15 })] }) })
    expect(model.rows.map((row) => [row.module, row.key, row.exam.length])).toEqual([['Systèmes', 'cc-1', 0]])
    expect(model.notGraded).toBe(messages.fr.notes.notGraded)
  })

  it('says when a score is missing or the student was absent, never showing a bare dash', () => {
    const rows = data({
      exam: [examRow(101, 'Algorithmique', 'الخوارزميات', { score: null })],
      cc: [ccRow('Algorithmique', 'الخوارزميات', { absent: true, score: null })],
    })
    expect(input({ data: rows }).rows[0]?.exam[0]?.score).toBe(messages.fr.notes.notGraded)
    expect(input({ data: rows }).rows[0]?.cc[0]?.score).toBe(messages.fr.notes.absent)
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

  it('names the period that has no note', () => {
    const model = input({
      data: data({
        periods: [period(1, 'Semestre 1', 'السداسي 1'), period(2, 'Semestre 2', 'السداسي 2')],
        exam: [examRow(101, 'Algorithmique', 'الخوارزميات', { period: text('Semestre 1', 'السداسي 1') })],
        cc: [],
      }),
      periodKey: '2',
    })
    expect(model.rows).toEqual([])
    expect(model.periodEmpty).toBe(messages.fr.notes.emptySegment)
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
    expect(model.columns.cc).toBe(messages.ar.notes.controleContinu)
  })

  it('takes the module\'s period from its CC row when the exam row carries none', () => {
    const model = input({
      data: data({
        exam: [examRow(101, 'Algorithmique', 'الخوارزميات', { period: null })],
        cc: [ccRow('Algorithmique', 'الخوارزميات', { period: text('Semestre 2', 'السداسي 2') })],
      }),
    })
    expect(model.rows.map((row) => row.period)).toEqual(['Semestre 2'])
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

describe('Notes marks and averages', () => {
  const scored = (score: number | null) =>
    data({ exam: [examRow(101, 'Algorithmique', 'الخوارزميات', { score })], cc: [] })

  it('writes a mark in the locale format with its pass or fail word', () => {
    const passed = input({ data: scored(13.5) }).rows[0]?.exam[0]
    expect(passed?.score).toBe(interpolate(messages.fr.notes.score, { score: '13,5' }))
    expect(passed?.mark).toMatchObject({ result: 'pass', word: messages.fr.grades.pass })
    expect(input({ data: scored(10) }).rows[0]?.exam[0]?.mark?.result).toBe('pass')
  })

  it('never rounds a failing mark onto the pass line', () => {
    const row = input({ data: scored(9.999) }).rows[0]?.exam[0]
    expect(row?.score).toBe(interpolate(messages.fr.notes.score, { score: '9,99' }))
    expect(row?.mark).toMatchObject({ result: 'fail', word: messages.fr.grades.fail })
  })

  it('gives no verdict to a mark that was never given', () => {
    expect(input({ data: scored(null) }).rows[0]?.exam[0]?.mark).toBeNull()
  })

  const twoPeriods = () =>
    data({
      periods: [period(1, 'Semestre 1', 'السداسي 1'), period(2, 'Semestre 2', 'السداسي 2')],
      exam: [
        examRow(101, 'Algorithmique', 'الخوارزميات', { period: text('Semestre 1', 'السداسي 1') }),
        examRow(102, 'Systèmes', 'الأنظمة', { period: text('Semestre 2', 'السداسي 2') }),
      ],
      cc: [],
    })
  const reports = [
    periodReport({ average: 12.84 }),
    periodReport({ period: text('Semestre 2', 'السداسي 2'), average: 8.5, units: [] }),
  ]

  it('reads the semester average and each module average from the period on screen', () => {
    const first = input({ data: twoPeriods(), reports })
    expect(first.average).toMatchObject({ figure: '12,84', result: 'pass' })
    expect(first.rows[0]?.average).toMatchObject({ figure: '14', result: 'pass' })

    const second = input({ data: twoPeriods(), reports, periodKey: '2' })
    expect(second.average).toMatchObject({ figure: '8,5', result: 'fail', word: messages.fr.grades.fail })
    expect(second.rows[0]?.average).toBeNull()
  })

  it('leaves the average out when MESRS gave no bilan, and keeps the rows', () => {
    const model = input()
    expect(model.average).toBeNull()
    expect(model.rows).toHaveLength(1)
    expect(input({ reports: [periodReport({ average: null })] }).average).toBeNull()
  })
})
