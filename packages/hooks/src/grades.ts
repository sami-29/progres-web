import type { CcGrade, ExamGrade, LocalizedText } from '@progres/client'

/**
 * A module or period label reduced to what identifies it: no trailing " -" (MESRS ends some
 * labels with one), no case, no accents, single spaces. `null` when nothing is left.
 */
export const subjectKey = (label: string | null | undefined): string | null => {
  const subject = label?.replace(/\s*-\s*$/u, '').trim()
  if (subject === undefined || subject === '') return null
  return subject
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/gu, ' ')
}

/**
 * The one rule that says two rows name the same module, on web and mobile alike: their French
 * subjects agree, or, when either row lacks a French label, their Arabic ones do. MESRS ships the
 * same module in the exam and continuous-assessment lists with no shared id and differently
 * typed labels, so the normalised subject is the join.
 */
export const sameModule = (a: LocalizedText, b: LocalizedText): boolean => {
  const french = subjectKey(a.fr)
  if (french !== null && french === subjectKey(b.fr)) return true
  if (a.fr !== null && b.fr !== null) return false
  const arabic = subjectKey(a.ar)
  return arabic !== null && arabic === subjectKey(b.ar)
}

/**
 * `NoteExamen` never carries its period label (it has `idPeriode` only). The level's `periodes`
 * list is the first source; when a row still has no label, the matching CC row's `llPeriode` is
 * the second, so a row never renders an empty period.
 */
export const withCcPeriod = (
  exam: readonly ExamGrade[],
  cc: readonly CcGrade[],
): ExamGrade[] =>
  exam.map((row) => {
    if (row.period !== null) return row
    const match = cc.find((candidate) => sameModule(candidate.module, row.module))
    return match === undefined || match.period === null ? row : { ...row, period: match.period }
  })

/**
 * The module key each CC row links to. An exam row carries `rattachementMcId` and links to it
 * directly; a CC row carries no module id, so it follows its module's exam row, and a CC-only
 * module falls back to its position. The same key is what a cold grade-detail visit (#41)
 * resolves from the notes read.
 */
export const ccModuleKeys = (
  exam: readonly ExamGrade[],
  cc: readonly CcGrade[],
): readonly string[] =>
  cc.map((row, index) => {
    const match = exam.find((candidate) => sameModule(candidate.module, row.module))
    return match === undefined ? `cc-${index + 1}` : String(match.moduleId)
  })

/** The mark out of 20 a grade or an average needs to pass. */
const PASS_MARK = 10

/** Whether a score out of 20 passes: 10 or more does. */
export const passes = (score: number): boolean => score >= PASS_MARK
