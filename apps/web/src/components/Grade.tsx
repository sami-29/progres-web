import type { CcGrade, ExamGrade } from '@progres/client'
import type { ComponentChildren } from 'preact'
import { displayScore, gradeResult } from '@progres/hooks/grades'
import { formatScore, interpolate, type Locale } from '@progres/i18n'
import { messages } from '../copy'

export interface GradeProps {
  readonly locale: Locale
  /** A grade or an average out of 20. */
  readonly score: number
  /** A catalog template with `{{score}}`, e.g. "{{score}} / 20"; the bare number without one. */
  readonly template?: string
  /** Shows the verdict's word beside the figure, instead of saying it to a screen reader only. */
  readonly worded?: boolean
}

/**
 * A grade as every screen prints it: in the locale's number format, tinted pass or fail, and
 * saying pass or fail in words (for a screen reader, or for everyone when `worded`), so the colour
 * never carries it alone. A failing mark is never rounded up onto the pass line: 9.999 is written
 * 9,99, not 10.
 */
export function Grade(props: GradeProps) {
  const result = gradeResult(props.score)
  const written = formatScore(props.locale, displayScore(props.score))
  const figure =
    props.template === undefined ? written : interpolate(props.template, { score: written })
  const word = messages[props.locale].grades[result]
  return (
    <span data-result={result}>
      {/* Beside a visible word the figure keeps its own direction, so Arabic reads figure first. */}
      {props.worded === true ? <bdi dir="ltr">{figure}</bdi> : figure}
      <span class={props.worded === true ? 'grade-word' : 'sr-only'}> {word}</span>
    </span>
  )
}

/**
 * The one ink block an average sits in, on Accueil, Notes and Relevé: the figure, tinted by the
 * shared pass rule, beside its verdict in a capsule. The caller writes the title; a block with a
 * `labelledBy` title is a region of its own, one without adds no landmark.
 */
export function AverageBlock(props: {
  readonly locale: Locale
  readonly average: number
  readonly title: ComponentChildren
  readonly class: string
  readonly labelledBy?: string
  /** A description list of its own: the title is its `dt`, the figure that term's `dd`. */
  readonly list?: boolean
  readonly children?: ComponentChildren
}) {
  const result = gradeResult(props.average)
  const Root = props.list ? 'dl' : props.labelledBy === undefined ? 'div' : 'section'
  const Figure = props.list ? 'dd' : 'p'
  return (
    <Root class={`guide-average ${props.class}`} aria-labelledby={props.labelledBy} data-result={result}>
      {props.title}
      <Figure class="average-figure">
        <bdi dir="ltr">
          <Grade locale={props.locale} score={props.average} />
        </bdi>
        <span class="average-verdict guide-capsule" data-tone={result} aria-hidden="true">
          {messages[props.locale].grades[result]}
        </span>
      </Figure>
      {props.children}
    </Root>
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
  readonly worded?: boolean
}) {
  const { grade } = props
  const copy = messages[props.locale].notes
  if ('absent' in grade && grade.absent) return <span data-quiet>{copy.absent}</span>
  if (grade.score === null) return <span data-quiet>{copy.notGraded}</span>
  const written = (
    <Grade
      locale={props.locale}
      score={grade.score}
      template={props.template}
      worded={props.worded}
    />
  )
  // A worded grade isolates its own figure; the block around it follows the page's direction.
  return props.worded === true ? written : <bdi dir="ltr">{written}</bdi>
}
