import { displayScore, gradeResult } from '@progres/hooks/grades'
import { formatScore, messages, type Locale } from '@progres/i18n'

/** A grade or an average out of 20 with its verdict: the colour never carries pass or fail alone. */
export interface Mark {
  readonly figure: string
  readonly result: 'pass' | 'fail'
  readonly word: string
}

export function markOf(locale: Locale, score: number): Mark {
  const result = gradeResult(score)
  return {
    figure: formatScore(locale, displayScore(score)),
    result,
    word: messages[locale].grades[result],
  }
}

/** The mark of a figure MESRS may not have sent. */
export const knownMark = (locale: Locale, score: number | null | undefined): Mark | null =>
  score === null || score === undefined || !Number.isFinite(score) ? null : markOf(locale, score)
