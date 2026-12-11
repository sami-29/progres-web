import type { CcGrade, ExamGrade, LocalizedText } from '@progres/client'
import { sameModule, subjectKey } from '@progres/hooks/grades'

/** One module in one period, with every mark either grade list holds for it. */
export interface ModuleGrades {
  /**
   * The `module` value of its grade-detail link. It starts from the module id its exam rows
   * carry, or `cc-N`, the position of its first row in the continuous-assessment list, when it
   * has none; a module sat in more than one period adds the period (`9.semestre-2`), so each
   * row opens its own marks.
   */
  readonly key: string
  readonly module: LocalizedText
  /** `null` while no row of the module carries a period. */
  readonly period: LocalizedText | null
  readonly exam: readonly ExamGrade[]
  readonly cc: readonly CcGrade[]
  /** Where its continuous-assessment marks sit in that list, from 0: what `cc-N` links name. */
  readonly ccPositions: readonly number[]
}

/** A row while the two lists are joined: its key is set once every mark has its row. */
interface JoinRow {
  readonly base: string
  readonly module: LocalizedText
  period: LocalizedText | null
  readonly exam: ExamGrade[]
  readonly cc: CcGrade[]
  readonly ccPositions: number[]
}

/** A period as a key part: "Semestre 2" becomes `semestre-2`. */
const periodPart = (period: LocalizedText | null): string =>
  (subjectKey(period?.fr) ?? subjectKey(period?.ar) ?? 'none').replace(/ /gu, '-')

/**
 * The row of a module a mark belongs in: the one of its own period, else one whose period, or
 * the mark's, is unknown. A module sat in two periods keeps two rows.
 */
const rowFor = (
  rows: readonly JoinRow[],
  period: LocalizedText | null,
  matches: (row: JoinRow) => boolean,
): JoinRow | undefined => {
  const candidates = rows.filter(matches)
  return (
    candidates.find(
      (row) => row.period !== null && period !== null && sameModule(row.period, period),
    ) ?? candidates.find((row) => row.period === null || period === null)
  )
}

/**
 * The exam and continuous-assessment lists as one list of modules, in the exam list's order with
 * the modules it lacks after it. A continuous-assessment row carries no module id, so it joins
 * on the module's name; `NoteExamen` carries no period label when the level's list lacks it, so
 * the joined row supplies it. Notes and Grade detail both read this, so a row opens the marks it
 * shows.
 */
export const joinModuleGrades = (
  exam: readonly ExamGrade[],
  cc: readonly CcGrade[],
): readonly ModuleGrades[] => {
  const rows: JoinRow[] = []
  for (const grade of exam) {
    const base = String(grade.moduleId)
    const row = rowFor(
      rows,
      grade.period,
      (candidate) => candidate.base === base && sameModule(candidate.module, grade.module),
    )
    if (row === undefined) {
      rows.push({ base, module: grade.module, period: grade.period, exam: [grade], cc: [], ccPositions: [] })
    } else {
      row.exam.push(grade)
      row.period ??= grade.period
    }
  }
  cc.forEach((grade, index) => {
    const row = rowFor(rows, grade.period, (candidate) => sameModule(candidate.module, grade.module))
    if (row === undefined) {
      rows.push({
        base: `cc-${index + 1}`,
        module: grade.module,
        period: grade.period,
        exam: [],
        cc: [grade],
        ccPositions: [index],
      })
    } else {
      row.cc.push(grade)
      row.ccPositions.push(index)
      row.period ??= grade.period
    }
  })
  const taken = new Set<string>()
  return rows.map(({ base, ...row }) => {
    const shared = rows.filter((other) => other.base === base).length > 1
    const wanted = shared ? `${base}.${periodPart(row.period)}` : base
    let key = wanted
    for (let copy = 2; taken.has(key); copy += 1) key = `${wanted}~${copy}`
    taken.add(key)
    return { key, ...row }
  })
}

/**
 * The row a grade-detail link opens. A link made before a module's periods were keyed names the
 * module id alone, and one made before continuous-assessment marks were grouped names `cc-N`,
 * the mark's position in that list; both still land on the module that holds the mark.
 */
export const findModuleGrades = (
  rows: readonly ModuleGrades[],
  key: string,
): ModuleGrades | null => {
  const exact = rows.find((row) => row.key === key)
  if (exact !== undefined) return exact
  const position = /^cc-(\d+)$/u.exec(key)
  if (position !== null) {
    const index = Number(position[1]) - 1
    return rows.find((row) => row.ccPositions.includes(index)) ?? null
  }
  if (!/^\d+$/u.test(key)) return null
  return rows.find((row) => row.exam.some((grade) => String(grade.moduleId) === key)) ?? null
}
