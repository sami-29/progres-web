import type { AcademicYear, Enrollment, CcGrade, ExamGrade, LocalizedText, Period } from '@progres/client'
import { interpolate, messages, pickLocalized, type Locale } from '@progres/i18n'
import { screenChrome, type ScreenChrome } from './chrome'
import { ccModuleKeys, withCcPeriod } from '@progres/hooks'
import { resolveState, stateData, type QueryInput } from './model'

/** The two segments the Notes screen reads one module's results under. */
export type NotesSegment = 'exam' | 'cc'

/** One enrolment's year, and the grades of the enrolment the student is reading. */
export interface NotesData {
  readonly enrollments: readonly Enrollment[]
  readonly currentYearCode: string | null
  readonly periods: readonly Period[]
  readonly exam: readonly ExamGrade[]
  readonly cc: readonly CcGrade[]
}

export interface NotesSegmentView {
  readonly id: NotesSegment
  readonly label: string
}

export interface PeriodOption {
  readonly key: string
  readonly label: LocalizedText
}

export interface PeriodOptionView {
  readonly key: string
  readonly label: string
}

/** One module's row: its name, its score and the visible way into its grade detail. */
export interface NotesRow {
  readonly key: string
  readonly module: string
  readonly score: string
  readonly period: string | null
  readonly open: string
}

export interface NotesModel extends ScreenChrome {
  readonly segments: readonly NotesSegmentView[]
  readonly segment: NotesSegment
  readonly periodOptions: readonly PeriodOptionView[]
  readonly showsPeriodSelector: boolean
  readonly activePeriodKey: string | null
  readonly rows: readonly NotesRow[]
  readonly segmentEmpty: string | null
}

export type NotesInput = QueryInput<NotesData> & {
  readonly locale: Locale
  readonly segment: NotesSegment
  readonly periodKey: string | null
}

/** The current-year empty shape: no enrolment selected, so there is nothing to read. */
export const emptyNotes = (currentYearCode: string | null): NotesData => ({
  enrollments: [],
  currentYearCode,
  periods: [],
  exam: [],
  cc: [],
})

/**
 * The periods the selector offers. The level's list is authoritative; when MESRS publishes no
 * list, the labels the rows themselves carry are the only periods there are.
 */
export function periodOptions(
  periods: readonly Period[],
  exam: readonly ExamGrade[],
  cc: readonly CcGrade[],
  locale: Locale,
): readonly PeriodOption[] {
  if (periods.length > 0) {
    return periods.flatMap((period, index) => {
      // A period with no label would render as an empty period; it is not offered at all.
      if (pickLocalized(period.label, locale) === null) return []
      return [
        {
          key: period.id !== null ? String(period.id) : `at:${index}`,
          label: period.label,
        },
      ]
    })
  }
  const seen = new Set<string>()
  const derived: PeriodOption[] = []
  for (const label of [...exam.map((row) => row.period), ...cc.map((row) => row.period)]) {
    const text = pickLocalized(label, locale)
    if (label === null || text === null || seen.has(text)) continue
    seen.add(text)
    derived.push({ key: `label:${text}`, label })
  }
  return derived
}

const scoreText = (row: ExamGrade | CcGrade, locale: Locale): string => {
  const self = messages[locale].notes
  if ('absent' in row && row.absent) return self.absent
  if (row.score === null) return self.notGraded
  return interpolate(self.score, { score: String(row.score) })
}

/**
 * Notes: one year's module results in two segments, Examens and Contrôle continu, one row per
 * module. The period selector exists only when the year has more than one period, and every row
 * carries a visible way into its grade detail — no hidden gesture, no double tap.
 */
export function notesModel(input: NotesInput): NotesModel {
  const self = messages[input.locale].notes
  const state = resolveState(input)
  const data = stateData(state)
  const examRows = data === null ? [] : withCcPeriod(data.exam, data.cc)
  const ccRows = data === null ? [] : data.cc
  const hasGrades = data !== null && (data.exam.length > 0 || data.cc.length > 0)
  const kind =
    (state.kind === 'ready' || state.kind === 'cached') && data !== null && !hasGrades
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

  const segments: NotesSegmentView[] = [
    { id: 'exam', label: self.examens },
    { id: 'cc', label: self.controleContinu },
  ]
  const optionViews: PeriodOptionView[] =
    data === null
      ? []
      : periodOptions(data.periods, data.exam, data.cc, input.locale).map((option) => ({
          key: option.key,
          label: pickLocalized(option.label, input.locale) ?? '',
        }))
  const active = optionViews.find((option) => option.key === input.periodKey) ?? optionViews[0] ?? null
  // No selector, no filtering: a single period is a fixed label and every row stays readable.
  const filterBy = optionViews.length > 1 ? active : null

  const visible = <T extends { readonly period: LocalizedText | null }>(
    rows: readonly T[],
  ): readonly T[] => {
    if (filterBy === null) return rows
    return rows.filter((row) => {
      const text = pickLocalized(row.period, input.locale)
      // A row with no period on the wire cannot be attributed, so hiding it would lose a grade.
      return text === null || text === filterBy.label
    })
  }

  const moduleName = (module: LocalizedText): string =>
    pickLocalized(module, input.locale) ?? self.unnamedModule

  const keys = ccModuleKeys(examRows, ccRows)
  const rows: NotesRow[] =
    input.segment === 'cc'
      ? visible(ccRows).map((row) => {
          const index = ccRows.indexOf(row)
          return {
            key: keys[index] ?? `cc-${index + 1}`,
            module: moduleName(row.module),
            score: scoreText(row, input.locale),
            period: pickLocalized(row.period, input.locale),
            open: self.open,
          }
        })
      : visible(examRows).map((row) => ({
          key: String(row.moduleId),
          module: moduleName(row.module),
          score: scoreText(row, input.locale),
          period: pickLocalized(row.period, input.locale),
          open: self.open,
        }))

  return {
    ...chrome,
    segments,
    segment: input.segment,
    periodOptions: optionViews,
    showsPeriodSelector: optionViews.length > 1,
    activePeriodKey: active?.key ?? null,
    rows,
    segmentEmpty: hasGrades && rows.length === 0 ? self.emptySegment : null,
  }
}

/** The year bar's own content: the enrolments the cache or MESRS holds, as options. */
export type NotesEnrollments = readonly Enrollment[]
export type NotesYear = AcademicYear | null
