import {
  APPEAL_MOTIVES,
  type AppealMotive,
  type CcGrade,
  type ExamGrade,
  type LocalizedText,
  type ModuleId,
} from '@progres/client'
import { appealWindowText, formatScore, interpolate, messages, pickLocalized, type Locale } from '@progres/i18n'
import { appealBlockedReason } from './appealWrite'
import type { AppealStage } from './appealWrite'
import { screenChrome, type ScreenChrome } from './chrome'
import { knownMark, type Mark } from './mark'
import { findModuleGrades, joinModuleGrades, moduleHue } from '@progres/hooks'
import { resolveState, stateData, type QueryInput } from './model'
import type { NotesData } from './notesModel'

/** Which grade row an appeal is filed against; the wire operation differs, the motive does not. */
export type AppealTarget = 'exam' | 'cc'

/** The two rows of one module: an exam row, a CC row, or only one of them. */
export interface ModuleRows {
  readonly exam: ExamGrade | null
  readonly cc: CcGrade | null
  readonly period: LocalizedText | null
}

/** The deposit window as MESRS sent it; shown when present, never used as the gate. */
export interface AppealWindow {
  readonly opens: string | null
  readonly closes: string | null
}

/** The four states of the appeal card, before the local write's own two outcomes. */
export type AppealView =
  | { readonly kind: 'allowed'; readonly window: AppealWindow | null }
  | { readonly kind: 'filed'; readonly window: AppealWindow | null }
  | { readonly kind: 'not-allowed'; readonly window: AppealWindow | null }
  | { readonly kind: 'closed'; readonly window: AppealWindow | null }

export type AppealCardKind = AppealView['kind'] | 'sent' | 'unconfirmed'

/** What the screen holds while the student fills the appeal in. */
export interface GradeDetailWrite {
  readonly stage: AppealStage
  /** The local "appeal sent" marker, kept until the next grades read supplies `recoursDemande`. */
  readonly sentLocally: boolean
  readonly confirming: boolean
  readonly motive: AppealMotive | null
  readonly target: AppealTarget
  /**
   * The screen holds the motive picker itself (the appeal write screen) rather than opening it:
   * only then is "choose a motive first" the reason its action is disabled.
   */
  readonly choosing: boolean
}

export interface GradeFiche {
  readonly code: string | null
  /** The id the appeal's POST carries; `null` for a CC-only module, which has no exam row. */
  readonly moduleId: ModuleId | null
  readonly codeLabel: string
  readonly title: string
  /** The module's hue in the colour key; `null` for a module with no name. */
  readonly hue: number | null
  readonly period: string | null
  readonly examLabel: string
  readonly ccLabel: string
  readonly examScore: string
  readonly ccScore: string
  /** Each score's verdict; `null` for an absent or ungraded mark. */
  readonly examMark: Mark | null
  readonly ccMark: Mark | null
  readonly coefficientLabel: string
  readonly coefficient: string
  readonly outOf: string
}

export interface AppealReason {
  readonly wire: AppealMotive
  readonly label: string
}

export interface AppealTargetChoice {
  readonly id: AppealTarget
  readonly label: string
}

export interface AppealCard {
  readonly kind: AppealCardKind
  /** Which grade row the appeal is filed against; the wire operation follows it. */
  readonly target: AppealTarget
  readonly heading: string
  readonly prompt: string | null
  readonly gateCopy: string | null
  readonly window: string | null
  readonly reasonLabel: string
  readonly reasons: readonly AppealReason[]
  readonly targetLabel: string
  readonly targetsVisible: boolean
  readonly targets: readonly AppealTargetChoice[]
  readonly action: string | null
  readonly actionEnabled: boolean
  readonly blockedReason: string | null
  readonly sentText: string | null
  readonly unconfirmedText: string | null
  readonly unconfirmedWarning: string | null
  readonly confirmBody: string | null
  readonly confirmAction: string | null
  readonly cancel: string
}

export interface GradeDetailModel extends ScreenChrome {
  readonly back: string
  readonly fiche: GradeFiche | null
  readonly appeal: AppealCard | null
}

export type GradeDetailInput = QueryInput<NotesData> & {
  readonly locale: Locale
  readonly moduleKey: string
  readonly write: GradeDetailWrite
}

/**
 * The module a Notes row links to, by the key `joinModuleGrades` gives it, so a row opens exactly
 * the marks it shows: a module sat in two periods opens each period's own. A link made with the
 * bare module id, or with `cc-N`, still lands on the module that holds the mark.
 */
export function findModule(data: NotesData, moduleKey: string): ModuleRows | null {
  const row = findModuleGrades(joinModuleGrades(data.exam, data.cc), moduleKey)
  if (row === null) return null
  const exam = row.exam[0] ?? null
  const cc = row.cc[0] ?? null
  return { exam, cc, period: row.period ?? exam?.period ?? cc?.period ?? null }
}

const depositWindow = (exam: ExamGrade | null): AppealWindow | null => {
  if (exam === null) return null
  const { opens, closes } = exam.appeal
  return opens === null && closes === null ? null : { opens, closes }
}

const isPast = (date: string, now: number): boolean => {
  const at = Date.parse(date)
  return Number.isFinite(at) && at < now
}

/**
 * The appeal card's state, from the grade rows' own flags. `recoursDemande` wins, then
 * `autorisationDemandeRecours`; the deposit dates only close the window when both are present
 * and the deadline has passed, and they are never the primary gate (ADR 0005).
 */
export function appealOf(rows: ModuleRows, now: number): AppealView {
  const window = depositWindow(rows.exam)
  const present = [rows.exam, rows.cc].flatMap((row) => (row === null ? [] : [row]))
  if (present.some((row) => row.appeal.requested)) return { kind: 'filed', window }
  if (present.some((row) => !row.appeal.allowed)) return { kind: 'not-allowed', window }
  const closes = rows.exam?.appeal.closes ?? null
  if (closes !== null && isPast(closes, now)) return { kind: 'closed', window }
  return { kind: 'allowed', window }
}

const markOfRow = (row: ExamGrade | CcGrade | null, locale: Locale): Mark | null =>
  row === null || ('absent' in row && row.absent) ? null : knownMark(locale, row.score)

const scoreText = (row: ExamGrade | CcGrade | null, locale: Locale): string => {
  const self = messages[locale].gradeDetail
  if (row !== null && 'absent' in row && row.absent) return self.absent
  return markOfRow(row, locale)?.figure ?? self.notGraded
}

const windowText = (window: AppealWindow | null, locale: Locale): string | null =>
  appealWindowText(window, locale, messages[locale].gradeDetail)

const gateCopyOf = (kind: AppealView['kind'], locale: Locale): string | null => {
  const self = messages[locale].gradeDetail
  if (kind === 'not-allowed') return self.notAllowed
  if (kind === 'closed') return self.windowClosed
  if (kind === 'filed') return self.filed
  return null
}

/**
 * Grade detail: one module's exam note, continuous-assessment note, coefficient and period on
 * one fiche, then the shared appeal card. The card's own gates come first; only a live, fresh
 * fiche with a module id may file an appeal, and the write's stages are the student's own.
 */
export function gradeDetailModel(input: GradeDetailInput): GradeDetailModel {
  const self = messages[input.locale].gradeDetail
  const write = messages[input.locale].appealWrite
  const state = resolveState(input)
  const data = stateData(state)
  const rows = data === null ? null : findModule(data, input.moduleKey)
  const kind =
    (state.kind === 'ready' || state.kind === 'cached') && data !== null && rows === null
      ? 'empty'
      : state.kind

  const chrome = screenChrome({
    state,
    kind,
    locale: input.locale,
    online: input.online,
    copy: {
      title: self.title,
      errorDetail: self.errorDetail,
      offlineDetail: self.offlineDetail,
      cachedStale: self.cachedStale,
    },
    emptyText: self.empty,
  })

  const back = self.back
  if (rows === null) return { ...chrome, back, fiche: null, appeal: null }

  const moduleName = pickLocalized(rows.exam?.module ?? rows.cc?.module ?? null, input.locale) ?? self.unnamedModule
  const fiche: GradeFiche = {
    code: rows.exam !== null ? String(rows.exam.moduleId) : null,
    moduleId: rows.exam?.moduleId ?? null,
    codeLabel: self.code,
    title: moduleName,
    hue: moduleHue(rows.exam?.module ?? rows.cc?.module),
    period: pickLocalized(rows.period, input.locale),
    examLabel: self.exam,
    ccLabel: self.controleContinu,
    examScore: scoreText(rows.exam, input.locale),
    ccScore: scoreText(rows.cc, input.locale),
    examMark: markOfRow(rows.exam, input.locale),
    ccMark: markOfRow(rows.cc, input.locale),
    coefficientLabel: self.coefficient,
    coefficient:
      rows.exam === null || rows.exam.coefficient === null
        ? self.notProvided
        : formatScore(input.locale, rows.exam.coefficient),
    outOf: self.outOf,
  }

  const view = appealOf(rows, input.now)
  const bothRows = rows.exam !== null && rows.cc !== null
  /** A CC-only module has no exam row to take its module id from, so its write is blocked. */
  const effectiveTarget: AppealTarget =
    rows.exam === null ? 'cc' : rows.cc === null ? 'exam' : input.write.target
  const moduleIdForWrite = rows.exam?.moduleId ?? null
  const writeBlocked = appealBlockedReason({
    state,
    online: input.online,
    hasModule: moduleIdForWrite !== null,
    locale: input.locale,
  })
  const cardKind: AppealCardKind =
    view.kind !== 'allowed'
      ? view.kind
      : input.write.sentLocally || input.write.stage === 'sent'
        ? 'sent'
        : input.write.stage === 'unconfirmed'
          ? 'unconfirmed'
          : 'allowed'

  const reasons: readonly AppealReason[] = [
    { wire: APPEAL_MOTIVES[0], label: self.reasons.missingExam },
    { wire: APPEAL_MOTIVES[1], label: self.reasons.markingError },
  ]
  const chosen = reasons.find((reason) => reason.wire === input.write.motive) ?? null
  const gradeLabel = effectiveTarget === 'cc' ? self.controleContinu : self.exam
  const allowed = cardKind === 'allowed'
  const blockedReason = allowed
    ? (writeBlocked ??
      (input.write.choosing && input.write.motive === null ? self.chooseReason : null))
    : null
  const canFile =
    allowed &&
    writeBlocked === null &&
    (!input.write.choosing || input.write.motive !== null)
  const submitting = input.write.stage === 'submitting'

  const appeal: AppealCard = {
    kind: cardKind,
    target: effectiveTarget,
    heading: self.appealTitle,
    prompt: allowed ? self.appealPrompt : null,
    gateCopy: gateCopyOf(view.kind, input.locale),
    window: windowText(view.window, input.locale),
    reasonLabel: self.reasonLabel,
    reasons,
    targetLabel: write.targetLabel,
    targetsVisible: bothRows,
    targets: [
      { id: 'exam', label: self.exam },
      { id: 'cc', label: self.controleContinu },
    ],
    action:
      cardKind === 'unconfirmed'
        ? write.retry
        : allowed && !input.write.confirming
          ? self.appealAction
          : null,
    actionEnabled: canFile && !submitting,
    blockedReason,
    sentText: cardKind === 'sent' ? write.sent : null,
    unconfirmedText: cardKind === 'unconfirmed' ? write.unconfirmed : null,
    unconfirmedWarning: cardKind === 'unconfirmed' ? write.unconfirmedWarning : null,
    confirmBody:
      allowed && input.write.confirming
        ? interpolate(write.confirmBody, {
            module: moduleName,
            grade: gradeLabel,
            reason: chosen?.label ?? '',
          })
        : null,
    confirmAction: allowed && input.write.confirming
      ? submitting
        ? write.submitting
        : self.confirmAction
      : null,
    cancel: self.cancel,
  }

  return { ...chrome, back, fiche, appeal }
}
