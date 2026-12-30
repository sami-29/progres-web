import { interpolate } from './interpolate'
import { type Locale } from './messages'

/** A label MESRS ships in more than one language; French is the Latin-script upstream pair. */
export interface LocalizedText {
  readonly fr: string | null
  readonly ar: string | null
}

/**
 * An upstream label is data, not copy: show it in the script of the screen, else in the other
 * one. Arabic prefers the Arabic pair; every other locale prefers the French one.
 */
export function pickLocalized(
  text: LocalizedText | null | undefined,
  locale: Locale,
): string | null {
  if (text === null || text === undefined) return null
  return locale === 'ar' ? (text.ar ?? text.fr) : (text.fr ?? text.ar)
}

/**
 * The dated banner's date. Numeric so the day stays the day in every locale, with no month
 * name: the same string on every screen that shows a Cached or Saved-copy banner.
 */
export function formatDate(locale: Locale, at: number): string {
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at)
}

/** A date heading starts a sentence: capital first in the scripts that have case. */
const capitalised = (locale: Locale, text: string): string =>
  text.charAt(0).toLocaleUpperCase(locale) + text.slice(1)

/**
 * The full date: weekday, day, month and year, "Jeudi 10 décembre 2026". The one form every
 * screen uses for a date that stands alone, so a student reads the same words everywhere.
 */
export function formatLongDate(locale: Locale, at: number, timeZone?: string): string {
  return capitalised(
    locale,
    new Intl.DateTimeFormat(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      ...(timeZone === undefined ? {} : { timeZone }),
    }).format(at),
  )
}

/**
 * A day heading: weekday, day and month, "Mercredi 9 décembre", with the year only when the day
 * falls outside the year it is now, so a heading is never longer than it needs to be.
 */
export function formatDayHeading(
  locale: Locale,
  at: number,
  options: { readonly now?: number; readonly timeZone?: string } = {},
): string {
  const zone = options.timeZone === undefined ? {} : { timeZone: options.timeZone }
  const year = (instant: number): string =>
    new Intl.DateTimeFormat('en', { year: 'numeric', ...zone }).format(instant)
  const sameYear = year(at) === year(options.now ?? Date.now())
  return capitalised(
    locale,
    new Intl.DateTimeFormat(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      ...(sameYear ? {} : { year: 'numeric' }),
      ...zone,
    }).format(at),
  )
}

/** A known Sunday, so weekday 0 formats as Sunday in every locale (MESRS numbers 0 = Sunday). */
const A_SUNDAY = Date.UTC(2024, 0, 7)
const DAY_MS = 24 * 60 * 60 * 1000

/**
 * The weekday name of an MESRS day number, 0 = Sunday, in the language of the screen. The
 * reference day is a UTC date, so it is named in UTC: the device's own time zone never shifts it.
 */
export function formatWeekday(locale: Locale, day: number, width: 'long' | 'short' = 'long'): string {
  return new Intl.DateTimeFormat(locale, { weekday: width, timeZone: 'UTC' }).format(
    new Date(A_SUNDAY + day * DAY_MS),
  )
}

/**
 * The number format a grade is written in. The catalogs write every number in Latin digits, so
 * the format does too; Arabic takes Algeria's separators (`ar-DZ`), the comma French also writes,
 * because bare `ar` writes a dot in one runtime and Arabic-Indic digits in another.
 */
const SCORE_LOCALE: Record<Locale, string> = { fr: 'fr', en: 'en', ar: 'ar-DZ' }

/** A grade or an average out of 20 as the screen's locale writes it: "13,5" in French. */
export function formatScore(locale: Locale, score: number): string {
  return new Intl.NumberFormat(SCORE_LOCALE[locale], {
    numberingSystem: 'latn',
    maximumFractionDigits: 2,
    useGrouping: false,
  }).format(score)
}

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

/** The three ways the grade detail writes an appeal window; each app passes its own copy. */
export interface AppealWindowTemplates {
  readonly window: string
  readonly windowUntil: string
  readonly windowFrom: string
}

/**
 * An appeal window as a sentence. A deadline is a date a student reads and acts on, so each end is
 * written out on the Algiers calendar, never as the wire's ISO string; a string that is not a date
 * is shown as it was sent. `null` when MESRS gave no window.
 */
export function appealWindowText(
  window: { readonly opens: string | null; readonly closes: string | null } | null,
  locale: Locale,
  templates: AppealWindowTemplates,
): string | null {
  if (window === null) return null
  const when = (raw: string | null): string => {
    if (raw === null) return ''
    const at = Date.parse(raw)
    return Number.isFinite(at) ? formatLongDate(locale, at, 'Africa/Algiers') : raw
  }
  if (window.opens !== null && window.closes !== null) {
    return interpolate(templates.window, { from: when(window.opens), to: when(window.closes) })
  }
  if (window.closes !== null) return interpolate(templates.windowUntil, { to: when(window.closes) })
  return interpolate(templates.windowFrom, { from: when(window.opens) })
}

const KNOWN_GROUP_PREFIX = /^(?:groupe?|section|الفوج|القسم)(?:\s|$)/iu

/** A group or section name with its word before it, unless MESRS already wrote one. */
const labelledPart = (label: string, value: string | null): string | null => {
  const trimmed = value?.trim() ?? ''
  if (trimmed === '') return null
  if (KNOWN_GROUP_PREFIX.test(trimmed)) return trimmed
  if (trimmed.toLowerCase().startsWith(label.toLowerCase())) {
    const rest = trimmed.slice(label.length)
    if (rest === '' || /^\s/u.test(rest)) return trimmed
  }
  return `${label} ${trimmed}`
}

/**
 * One enrollment group as one line: "Groupe 1 Section A". MESRS writes the word itself in some
 * names ("Groupe 1"), so a name that already says it is never labelled twice. `null` when the
 * group has neither name nor section.
 */
export function groupLine(
  group: { readonly name: string | null; readonly section: string | null },
  labels: { readonly group: string; readonly section: string },
): string | null {
  const parts = [labelledPart(labels.group, group.name), labelledPart(labels.section, group.section)].filter(
    (part): part is string => part !== null,
  )
  return parts.length === 0 ? null : parts.join(' ')
}
