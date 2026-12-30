import type { StudentUuid } from '@progres/client'
import { interpolate, type Locale } from '@progres/i18n'
import { messages } from '../copy'
import { YearPicker } from './YearPicker'
import type { YearSelection } from '@progres/hooks/selection'

/** One enrollment as the picker shows it: the year, and the student's own filière label. */
export interface YearBarEnrollment {
  readonly diaId: number
  readonly yearCode: string | null
  readonly label: string
}

export interface YearBarProps {
  locale: Locale
  uuid: StudentUuid
  /** Current year first, then the past years newest first (see `orderEnrollments`). */
  enrollments: readonly YearBarEnrollment[]
  /** `AnneeAcademiqueEncours.code`; `null` until that query has resolved. */
  currentYearCode: string | null
  selected: YearSelection | null
  /** Writes the selection: every academic key is built from it, so this is a cache miss. */
  onSelect: (selection: YearSelection) => void
  /** Where "Choisir une inscription" goes: Mes inscriptions. */
  enrollmentsHref: string
}

/**
 * The year picker every year-dependent screen carries, under its title and in the same place:
 * the selected year is always on screen, past years included (a past year is read like any other,
 * it just never refetches). One enrollment is a fixed label, never a control. A student with no
 * enrollment has no year to show, so the bar names why and offers the one way out (ADR 0006).
 */
export function YearBar(props: YearBarProps) {
  const copy = messages[props.locale]

  if (props.enrollments.length === 0) {
    return (
      <section data-gate="no-enrollment">
        <p>
          {props.currentYearCode === null
            ? copy.gates.noEnrollmentNoYear
            : interpolate(copy.gates.noEnrollment, { year: props.currentYearCode })}
        </p>
        <a href={props.enrollmentsHref}>{copy.gates.noEnrollmentAction}</a>
      </section>
    )
  }

  return (
    <div class="year-bar" data-year-bar="true">
      {/* The control that changes every figure on the screen names itself on the screen. */}
      <span class="year-bar-label" aria-hidden="true">
        {messages[props.locale].yearSelector.short}
      </span>
      <YearPicker
        locale={props.locale}
        uuid={props.uuid}
        enrollments={props.enrollments}
        currentYearCode={props.currentYearCode}
        selected={props.selected}
        onSelect={props.onSelect}
      />
    </div>
  )
}
