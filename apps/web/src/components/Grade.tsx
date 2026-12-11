import type { CcGrade, ExamGrade } from '@progres/client'
import { passes } from '@progres/hooks/grades'
import { formatScore, interpolate, type Locale } from '@progres/i18n'
import { messages } from '../copy'

export interface GradeProps {
  readonly locale: Locale
  /** A grade or an average out of 20. */
  readonly score: number
  /** A catalog template with `{{score}}`, e.g. "{{score}} / 20"; the bare number without one. */
  readonly template?: string
}

/** The highest mark a failing grade can be written as, with the two decimals a grade keeps. */
const HIGHEST_FAIL = 9.99

/**
 * A grade as every screen prints it: in the locale's number format, tinted pass or fail, and
 * saying pass or fail in words for a screen reader, so the colour never carries it alone. A
 * failing mark is never rounded up onto the pass line: 9.999 is written 9,99, not 10.
 */
export function Grade(props: GradeProps) {
  const pass = passes(props.score)
  const result = pass ? 'pass' : 'fail'
  const written = formatScore(props.locale, pass ? props.score : Math.min(props.score, HIGHEST_FAIL))
  return (
    <span data-result={result}>
      {props.template === undefined ? written : interpolate(props.template, { score: written })}
      <span class="sr-only"> {messages[props.locale].grades[result]}</span>
    </span>
  )
}

/**
 * One exam or continuous-assessment mark as Notes and Grade detail both write it: "Absent" for a
 * student marked absent, whatever the score, then "Non noté" quietly for a mark not yet given,
 * then the grade.
 */
export function Mark(props: {
  readonly locale: Locale
  readonly grade: ExamGrade | CcGrade
  readonly template?: string
}) {
  const { grade } = props
  const copy = messages[props.locale].notes
  if ('absent' in grade && grade.absent) return <span data-quiet>{copy.absent}</span>
  if (grade.score === null) return <span data-quiet>{copy.notGraded}</span>
  return (
    <bdi dir="ltr">
      <Grade locale={props.locale} score={grade.score} template={props.template} />
    </bdi>
  )
}
