import type { LocalizedText, PeriodReport } from '@progres/client'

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
 * How many hues the module colour key spreads modules across. `@progres/guide-map` holds one colour per hue,
 * `module-1` to `module-6`, in light and dark; the web and the phone both read them.
 */
export const MODULE_HUES = 6

/**
 * A module's identity, the same on every screen and in every locale: its French subject (else its
 * Arabic one) as `subjectKey` normalises it, since one module reaches Notes, Emploi du temps and
 * Planning examens with differently typed labels.
 */
export function moduleKey(module: LocalizedText | null | undefined): string | null {
  if (module === null || module === undefined) return null
  return subjectKey(module.fr) ?? subjectKey(module.ar)
}

/** FNV-1a over the key's UTF-16 units: deterministic across loads and engines, and well spread. */
const hash = (key: string): number => {
  let value = 0x811c9dc5
  for (let index = 0; index < key.length; index += 1) {
    value ^= key.charCodeAt(index)
    value = Math.imul(value, 0x01000193)
  }
  return value >>> 0
}

/** The module's hue in the fixed palette, 1 to `MODULE_HUES`, or `null` for a module with no name. */
export function moduleHue(module: LocalizedText | null | undefined): number | null {
  const key = moduleKey(module)
  return key === null ? null : (hash(key) % MODULE_HUES) + 1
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

/** The mark out of 20 a grade or an average needs to pass. */
const PASS_MARK = 10

/** Whether a score out of 20 passes: 10 or more does. */
export const passes = (score: number): boolean => score >= PASS_MARK

/** The verdict word's key and the `data-result` a score out of 20 carries. */
export const gradeResult = (score: number): 'pass' | 'fail' => (passes(score) ? 'pass' : 'fail')

/** A failing mark must still read below the pass mark when formatted to two decimals. */
export const displayScore = (score: number): number => passes(score) ? score : Math.min(score, 9.99)

/** The latest period MESRS has closed with an average, or `null` before the first one. */
export function latestAverage(
  reports: readonly PeriodReport[],
): { readonly period: PeriodReport['period']; readonly average: number } | null {
  for (let index = reports.length - 1; index >= 0; index -= 1) {
    const report = reports[index]
    if (report !== undefined && report.average !== null && Number.isFinite(report.average)) {
      return { period: report.period, average: report.average }
    }
  }
  return null
}
