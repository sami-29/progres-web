import { APPEAL_MOTIVES } from '@progres/client'
import { interpolate, messages, type Locale } from '@progres/i18n'
import { describe, expect, it } from 'vitest'
import { NOW, STALE_TIME, ccRow, examRow, period, text } from './fixtures'
import { gradeDetailModel, type GradeDetailModel } from './gradeDetailModel'
import { notesModel } from './notesModel'
import type { NotesData } from './notesModel'

const periods = [period(1, 'Semestre 1', 'السداسي 1')]

const data = (overrides: Partial<NotesData> = {}): NotesData => ({
  enrollments: [],
  currentYearCode: null,
  periods,
  exam: [
    examRow(101, 'Algorithmique', 'الخوارزميات', {
      score: 12,
      coefficient: 2,
      period: text('Semestre 1', 'السداسي 1'),
    }),
  ],
  cc: [ccRow('Algorithmique', 'الخوارزميات', { score: 8 })],
  ...overrides,
})

interface Overrides {
  readonly data?: NotesData | null
  readonly status?: 'pending' | 'success' | 'error'
  readonly online?: boolean
  readonly session?: 'live' | 'saved'
  readonly dataUpdatedAt?: number
  readonly gate?: { readonly reason: string } | null
  readonly locale?: Locale
  readonly moduleKey?: string
  readonly stage?: 'idle' | 'submitting' | 'sent' | 'unconfirmed'
  readonly sentLocally?: boolean
  readonly confirming?: boolean
  readonly motive?: (typeof APPEAL_MOTIVES)[number] | null
  readonly target?: 'exam' | 'cc'
  readonly choosing?: boolean
}

const input = (overrides: Overrides = {}): GradeDetailModel => {
  const status = overrides.status ?? 'success'
  const read = overrides.data !== undefined || status === 'success'
  return gradeDetailModel({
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
    moduleKey: overrides.moduleKey ?? '101',
    write: {
      stage: overrides.stage ?? 'idle',
      sentLocally: overrides.sentLocally ?? false,
      confirming: overrides.confirming ?? false,
      motive: overrides.motive ?? null,
      target: overrides.target ?? 'exam',
      choosing: overrides.choosing ?? true,
    },
  })
}

describe('Grade detail on the phone', () => {
  it('declares the contract states it can reach', () => {
    expect(input({ status: 'pending' }).kind).toBe('loading')
    expect(input({ status: 'error' }).kind).toBe('error')
    expect(input({ moduleKey: 'nope' }).kind).toBe('empty')
    expect(input({ session: 'saved' }).kind).toBe('saved-copy')
    expect(input({ gate: { reason: 'historical-year' } }).kind).toBe('gated')
    expect(input({ online: false }).kind).toBe('cached')
  })

  it('shows the fiche: code, module, period, both scores and the coefficient', () => {
    const model = input()
    expect(model.fiche?.code).toBe('101')
    expect(model.fiche?.title).toBe('Algorithmique')
    expect(model.fiche?.period).toBe('Semestre 1')
    expect(model.fiche?.examScore).toBe('12')
    expect(model.fiche?.ccScore).toBe('8')
    expect(model.fiche?.coefficient).toBe('2')
    expect(model.fiche?.examLabel).toBe(messages.fr.gradeDetail.exam)
    expect(model.fiche?.ccLabel).toBe(messages.fr.gradeDetail.controleContinu)
    expect(model.fiche?.outOf).toBe(messages.fr.gradeDetail.outOf)
  })

  it('names a missing score and a missing coefficient instead of leaving a hole', () => {
    const model = input({
      data: data({
        exam: [examRow(101, 'Algorithmique', 'الخوارزميات', { score: null, coefficient: null })],
        cc: [],
      }),
    })
    expect(model.fiche?.examScore).toBe(messages.fr.gradeDetail.notGraded)
    expect(model.fiche?.ccScore).toBe(messages.fr.gradeDetail.notGraded)
    expect(model.fiche?.coefficient).toBe(messages.fr.gradeDetail.notProvided)
  })

  it('offers the appeal with its two motives in the catalogue, whatever the wire value is', () => {
    const model = input()
    expect(model.appeal?.kind).toBe('allowed')
    expect(model.appeal?.prompt).toBe(messages.fr.gradeDetail.appealPrompt)
    expect(model.appeal?.reasons.map((reason) => reason.wire)).toEqual([...APPEAL_MOTIVES])
    expect(model.appeal?.reasons.map((reason) => reason.label)).toEqual([
      messages.fr.gradeDetail.reasons.missingExam,
      messages.fr.gradeDetail.reasons.markingError,
    ])
  })

  it('keeps the action disabled with a reason until a motive is chosen', () => {
    const unchosen = input()
    expect(unchosen.appeal?.actionEnabled).toBe(false)
    expect(unchosen.appeal?.blockedReason).toBe(messages.fr.gradeDetail.chooseReason)

    const chosen = input({ motive: APPEAL_MOTIVES[1] })
    expect(chosen.appeal?.actionEnabled).toBe(true)
    expect(chosen.appeal?.blockedReason).toBeNull()
  })

  it('disables the appeal offline, and says why, with nothing queued', () => {
    const model = input({ online: false, motive: APPEAL_MOTIVES[0] })
    expect(model.kind).toBe('cached')
    expect(model.appeal?.actionEnabled).toBe(false)
    expect(model.appeal?.blockedReason).toBe(messages.fr.appealWrite.offline)
    expect(model.appeal?.confirmAction).toBeNull()
  })

  it('disables the appeal in the Saved copy, and says why', () => {
    const model = input({ session: 'saved', motive: APPEAL_MOTIVES[0] })
    expect(model.kind).toBe('saved-copy')
    expect(model.appeal?.actionEnabled).toBe(false)
    expect(model.appeal?.blockedReason).toBe(messages.fr.appealWrite.notLive)
  })

  it('has no appeal to file for a module MESRS gave no id to', () => {
    // A CC-only module is keyed by its position, and has no exam row to take an id from.
    const model = input({
      data: data({ exam: [], cc: [ccRow('Algorithmique', 'الخوارزميات')] }),
      moduleKey: 'cc-1',
      motive: APPEAL_MOTIVES[0],
    })
    expect(model.appeal?.actionEnabled).toBe(false)
    expect(model.appeal?.blockedReason).toBe(messages.fr.appealWrite.noModule)
  })

  it('says the appeal is already filed and offers no second one', () => {
    const model = input({
      data: data({
        exam: [examRow(101, 'Algorithmique', 'الخوارزميات', { appeal: { requested: true } })],
        cc: [],
      }),
    })
    expect(model.appeal?.kind).toBe('filed')
    expect(model.appeal?.gateCopy).toBe(messages.fr.gradeDetail.filed)
    expect(model.appeal?.actionEnabled).toBe(false)
    expect(model.appeal?.action).toBeNull()
  })

  it('says the module does not allow appeals, and offers no action', () => {
    const model = input({
      data: data({
        exam: [examRow(101, 'Algorithmique', 'الخوارزميات', { appeal: { allowed: false } })],
        cc: [],
      }),
    })
    expect(model.appeal?.kind).toBe('not-allowed')
    expect(model.appeal?.gateCopy).toBe(messages.fr.gradeDetail.notAllowed)
    expect(model.appeal?.action).toBeNull()
  })

  it('writes the deposit dates out, as the web does, never as MESRS sends them', () => {
    const model = input({
      data: data({
        exam: [
          examRow(101, 'Algorithmique', 'الخوارزميات', {
            opens: '2026-10-25T08:00:00Z',
            closes: '2026-11-03T15:00:00Z',
          }),
        ],
        cc: [],
      }),
    })
    expect(model.appeal?.window).toBe('Dépôt du Dimanche 25 octobre 2026 au Mardi 3 novembre 2026')
  })

  it('says the window is closed once the deposit deadline has passed', () => {
    const past = new Date(NOW - 24 * 60 * 60 * 1000).toISOString()
    const model = input({
      data: data({
        exam: [examRow(101, 'Algorithmique', 'الخوارزميات', { opens: null, closes: past })],
        cc: [],
      }),
    })
    expect(model.appeal?.kind).toBe('closed')
    expect(model.appeal?.gateCopy).toBe(messages.fr.gradeDetail.windowClosed)
    expect(model.appeal?.window).toMatch(/^Dépôt jusqu’au [A-Z][a-z]+ \d+ octobre 2026$/u)
  })

  it('asks for confirmation before anything is sent, naming the module and the grade', () => {
    const model = input({ confirming: true, motive: APPEAL_MOTIVES[1] })
    expect(model.appeal?.confirmAction).toBe(messages.fr.gradeDetail.confirmAction)
    expect(model.appeal?.confirmBody).toBe(
      interpolate(messages.fr.appealWrite.confirmBody, {
        module: 'Algorithmique',
        grade: messages.fr.gradeDetail.exam,
        reason: messages.fr.gradeDetail.reasons.markingError,
      }),
    )
    expect(model.appeal?.cancel).toBe(messages.fr.gradeDetail.cancel)
  })

  it('shows the sending state on the confirm action', () => {
    const model = input({ confirming: true, motive: APPEAL_MOTIVES[0], stage: 'submitting' })
    expect(model.appeal?.confirmAction).toBe(messages.fr.appealWrite.submitting)
    expect(model.appeal?.actionEnabled).toBe(false)
  })

  it('marks the appeal sent locally, with no action left until MESRS confirms it', () => {
    const model = input({ sentLocally: true, stage: 'sent', motive: APPEAL_MOTIVES[0] })
    expect(model.appeal?.kind).toBe('sent')
    expect(model.appeal?.sentText).toBe(messages.fr.appealWrite.sent)
    expect(model.appeal?.actionEnabled).toBe(false)
    expect(model.appeal?.action).toBeNull()
  })

  it('reports Unconfirmed with the warning, and never the upstream body', () => {
    const upstream = new Error('MESRS: recours refused')
    const model = input({ stage: 'unconfirmed', motive: APPEAL_MOTIVES[0] })
    expect(model.appeal?.kind).toBe('unconfirmed')
    expect(model.appeal?.unconfirmedText).toBe(messages.fr.appealWrite.unconfirmed)
    expect(model.appeal?.unconfirmedWarning).toBe(messages.fr.appealWrite.unconfirmedWarning)
    expect(model.appeal?.action).toBe(messages.fr.appealWrite.retry)
    const rendered = [
      model.title,
      model.cause,
      model.appeal?.unconfirmedText,
      model.appeal?.unconfirmedWarning,
      model.appeal?.blockedReason,
    ].filter((value): value is string => value !== null && value !== undefined)
    expect(rendered.some((value) => value.includes(upstream.message))).toBe(false)
  })

  it('names the two grade rows it can appeal, when both exist', () => {
    const model = input()
    expect(model.appeal?.targetsVisible).toBe(true)
    expect(model.appeal?.targets.map((target) => target.id)).toEqual(['exam', 'cc'])
    expect(model.appeal?.targets.map((target) => target.label)).toEqual([
      messages.fr.gradeDetail.exam,
      messages.fr.gradeDetail.controleContinu,
    ])
  })

  it('offers no target choice when the module has only one grade row', () => {
    const model = input({ data: data({ cc: [] }) })
    expect(model.appeal?.targetsVisible).toBe(false)
  })

  it('names the module and period it could not find on an Empty', () => {
    const model = input({ moduleKey: 'nope' })
    expect(model.empty).toBe(messages.fr.gradeDetail.empty)
    expect(model.fiche).toBeNull()
    expect(model.retry).toBeNull()
  })

  it('offers a retry on Error, and names the connection when that is the cause', () => {
    expect(input({ status: 'error' }).cause).toBe(messages.fr.gradeDetail.errorDetail)
    expect(input({ status: 'error' }).retry).toBe(messages.fr.state.retry)
    expect(input({ status: 'error', online: false }).cause).toBe(
      messages.fr.gradeDetail.offlineDetail,
    )
  })

  it('dates the banner of a Cached fiche and leaves the Saved copy banner to the shell', () => {
    expect(input({ online: false }).banner).not.toBeNull()
    expect(input({ session: 'saved' }).banner).toBeNull()
  })

  it('gives the back action the catalogue wording, not a literal', () => {
    for (const locale of ['fr', 'ar', 'en'] as Locale[]) {
      expect(input({ locale }).back, locale).toBe(messages[locale].gradeDetail.back)
    }
  })

  it('reads the same fiche in Arabic', () => {
    const model = input({ locale: 'ar' })
    expect(model.title).toBe(messages.ar.gradeDetail.title)
    expect(model.fiche?.title).toBe('الخوارزميات')
    expect(model.appeal?.reasons[0]?.label).toBe(messages.ar.gradeDetail.reasons.missingExam)
  })
})

describe('Grade detail marks', () => {
  it('gives each mark its verdict in words, in the locale format', () => {
    const model = input({
      data: data({
        exam: [examRow(101, 'Algorithmique', 'الخوارزميات', { score: 9.999 })],
        cc: [ccRow('Algorithmique', 'الخوارزميات', { score: 14.5 })],
      }),
    })
    expect(model.fiche?.examScore).toBe('9,99')
    expect(model.fiche?.examMark).toMatchObject({ result: 'fail', word: messages.fr.grades.fail })
    expect(model.fiche?.ccScore).toBe('14,5')
    expect(model.fiche?.ccMark).toMatchObject({ result: 'pass', word: messages.fr.grades.pass })
  })

  it('gives no verdict to an absent or ungraded mark', () => {
    const model = input({
      data: data({
        exam: [examRow(101, 'Algorithmique', 'الخوارزميات', { score: null })],
        cc: [ccRow('Algorithmique', 'الخوارزميات', { score: null, absent: true })],
      }),
    })
    expect(model.fiche?.examMark).toBeNull()
    expect(model.fiche?.ccMark).toBeNull()
  })
})

describe('Grade detail opens the row Notes shows', () => {
  const s1 = text('Semestre 1', 'السداسي 1')
  const s2 = text('Semestre 2', 'السداسي 2')
  const twoSittings: NotesData = {
    enrollments: [],
    currentYearCode: null,
    periods: [period(1, 'Semestre 1', 'السداسي 1'), period(2, 'Semestre 2', 'السداسي 2')],
    exam: [
      examRow(101, 'Algorithmique', 'الخوارزميات', { score: 7, period: s1 }),
      examRow(101, 'Algorithmique', 'الخوارزميات', { score: 14, period: s2 }),
    ],
    cc: [ccRow('Algorithmique', 'الخوارزميات', { score: 11, period: s2 })],
  }

  it('opens the second sitting of a module sat in two periods, with that period\'s marks', () => {
    const notes = notesModel({
      query: { status: 'success', data: twoSittings, dataUpdatedAt: NOW },
      session: 'live',
      online: true,
      now: NOW,
      staleTime: STALE_TIME,
      gate: null,
      locale: 'fr',
      periodKey: '2',
    })
    const key = notes.rows[0]?.key
    expect(key).toBe('101.semestre-2')

    const fiche = input({ data: twoSittings, moduleKey: key }).fiche
    expect(fiche?.examScore).toBe('14')
    expect(fiche?.ccScore).toBe('11')
    expect(fiche?.period).toBe('Semestre 2')
  })

  it('still opens a link made with the bare module id', () => {
    expect(input({ data: twoSittings, moduleKey: '101' }).fiche?.examScore).toBe('7')
  })
})
