import { formatDate, formatLongDate, type Locale } from '@progres/i18n'

/** A date with no time is a calendar day: read at local noon so no time zone moves it a day. */
const instantOf = (value: string): number => {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  return day === null
    ? Date.parse(value)
    : new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]), 12).getTime()
}

/**
 * A date MESRS sent as a string, written the way every screen writes that kind of date: the full
 * date for a date that stands alone, the numeric one on a card. A string that is not a date is
 * shown as it was sent.
 */
export const readableDate = (
  value: string,
  locale: Locale,
  form: 'full' | 'numeric' = 'full',
): string => {
  const at = instantOf(value)
  if (!Number.isFinite(at)) return value
  return form === 'full' ? formatLongDate(locale, at) : formatDate(locale, at)
}
