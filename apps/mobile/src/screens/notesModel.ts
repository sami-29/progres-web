import type {
  AcademicYear,
  Enrollment,
  CcGrade,
  ExamGrade,
  LocalizedText,
  Period,
  PeriodReport,
} from '@progres/client'
import { interpolate, messages, pickLocalized, type Locale } from '@progres/i18n'
import { screenChrome, type ScreenChrome } from './chrome'
import { joinModuleGrades, moduleHue, sameModule } from '@progres/hooks'
import { knownMark, type Mark } from './mark'
import { resolveState, stateData, type QueryInput } from './model'

/** One enrollment's year, and the grades of the enrollment the student is reading. */
export interface NotesData {
  readonly enrollments: readonly Enrollment[]
  readonly currentYearCode: string | null
  readonly periods: readonly Period[]
  readonly exam: readonly ExamGrade[]
  readonly cc: readonly CcGrade[]
}

export interface PeriodOption {
  readonly key: string
  readonly label: LocalizedText
}

export interface PeriodOptionView {
  readonly key: string
  readonly label: string
}

/** One mark in a row's column, worded; `mark` is its verdict, `null` for an absent or ungraded one. */
export interface NotesScore {
  readonly score: string
  readonly mark: Mark | null
}

/**
 * One module's row, as the web draws it: its name, its exam marks and its continuous-assessment
 * marks side by side, and the visible way into its grade detail.
 */
export interface NotesRow {
  /** The grade-detail key, `joinModuleGrades`'s, so the row opens exactly the marks it shows. */
  readonly key: string
  readonly module: string
  /** The module's hue in the colour key; `null` for a module with no name. */
  readonly hue: number | null
  /** Empty when MESRS published no mark of that kind; the screen says `notGraded`. */
  readonly exam: readonly NotesScore[]
  readonly cc: readonly NotesScore[]
  /** The module's own average, out of the period's bilan; `null` when MESRS gave none. */
  readonly average: Mark | null
  readonly period: string | null
  readonly open: string
}

export interface NotesModel extends ScreenChrome {
  /** The two columns, named once for the sighted; each mark still names itself to a reader. */
  readonly columns: { readonly exam: string; readonly cc: string }
  /** What an empty column says. */
  readonly notGraded: string
  readonly periodOptions: readonly PeriodOptionView[]
  readonly showsPeriodSelector: boolean
  readonly activePeriodKey: string | null
  readonly rows: readonly NotesRow[]
  /** The period on screen has no mark at all. */
  readonly periodEmpty: string | null
  /** The official average of the period on screen. */
  readonly average: Mark | null
}

export type NotesInput = QueryInput<NotesData> & {
  readonly locale: Locale
  readonly periodKey: string | null
  /** The period bilans the averages come from; a failed read leaves the grades on their own. */
  readonly reports?: readonly PeriodReport[]
}

/** The current-year empty shape: no enrollment selected, so there is nothing to read. */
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

const scoreOf = (row: ExamGrade | CcGrade, locale: Locale): NotesScore => {
  const self = messages[locale].notes
  if ('absent' in row && row.absent) return { score: self.absent, mark: null }
  const mark = knownMark(locale, row.score)
  return mark === null
    ? { score: self.notGraded, mark }
    : { score: interpolate(self.score, { score: mark.figure }), mark }
}

/**
 * Notes: one year's module results, one row per module with its exam and continuous-assessment
 * marks side by side, as the web shows them. The period selector exists only when the year has
 * more than one period, and every row carries a visible way into its grade detail — no hidden
 * gesture, no double tap.
 */
export function notesModel(input: NotesInput): NotesModel {
  const self = messages[input.locale].notes
  const state = resolveState(input)
  const data = stateData(state)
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

  const reports = input.reports ?? []
  /** The bilan of the period on screen; a lone period needs no match by name. */
  const report =
    active === null
      ? undefined
      : (reports.find((entry) => pickLocalized(entry.period, input.locale) === active.label) ??
        (optionViews.length === 1 && reports.length === 1 ? reports[0] : undefined))
  const reportModules = (report?.units ?? []).flatMap((unit) => unit.modules)
  // MESRS publishes each module's average, so none is derived from a weighting it never gave.
  const moduleAverage = (module: LocalizedText): Mark | null =>
    knownMark(
      input.locale,
      reportModules.find((entry) => entry.module !== null && sameModule(entry.module, module))?.average,
    )

  const rows: NotesRow[] = visible(data === null ? [] : joinModuleGrades(data.exam, data.cc)).map(
    (row) => ({
      key: row.key,
      module: moduleName(row.module),
      hue: moduleHue(row.module),
      exam: row.exam.map((grade) => scoreOf(grade, input.locale)),
      cc: row.cc.map((grade) => scoreOf(grade, input.locale)),
      average: moduleAverage(row.module),
      period: pickLocalized(row.period, input.locale),
      open: self.open,
    }),
  )

  return {
    ...chrome,
    columns: { exam: messages[input.locale].gradeDetail.exam, cc: self.controleContinu },
    notGraded: self.notGraded,
    periodOptions: optionViews,
    showsPeriodSelector: optionViews.length > 1,
    activePeriodKey: active?.key ?? null,
    rows,
    periodEmpty: hasGrades && rows.length === 0 ? self.emptySegment : null,
    average: rows.length === 0 ? null : knownMark(input.locale, report?.average),
  }
}

/** The year bar's own content: the enrollments the cache or MESRS holds, as options. */
export type NotesEnrollments = readonly Enrollment[]
export type NotesYear = AcademicYear | null
