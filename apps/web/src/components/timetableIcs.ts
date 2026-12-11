import type { TimetableSession } from '@progres/client'
import { pickLocalized, type Locale } from '@progres/i18n'

/** Algeria is UTC+01:00 year-round (no DST). */
const ALGIERS_OFFSET_MS = 60 * 60 * 1000
const CLOCK = /^(\d{2}):(\d{2})$/
const ICS_DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const

const pad2 = (n: number): string => String(n).padStart(2, '0')

/** Escapes text values per RFC 5545 §3.3.11. */
const escapeIcsText = (value: string): string =>
  value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')

/** Formats a UTC timestamp in Algiers local time as `YYYYMMDD`. */
const algiersDateParts = (utcMs: number): { year: number; month: number; day: number; dow: number } => {
  const shifted = new Date(utcMs + ALGIERS_OFFSET_MS)
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    dow: shifted.getUTCDay(),
  }
}

const formatStampUtc = (utcMs: number): string => {
  const d = new Date(utcMs)
  return (
    `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}` +
    `T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`
  )
}

export interface TimetableIcsOptions {
  readonly locale: Locale
  /** Reference epoch ms; defaults to `Date.now()`. */
  readonly now?: number
  /** Weekly recurrence count (default 16 weeks, one semester). */
  readonly weeks?: number
  readonly yearCode?: string | null
}

/**
 * Generates an RFC 5545 `.ics` calendar for the student's weekly timetable in `Africa/Algiers`.
 * Pure and dependency-free; dynamically imported on export click to keep first-load JS unchanged.
 */
export function buildTimetableIcs(
  sessions: readonly TimetableSession[],
  options: TimetableIcsOptions,
): string {
  const now = options.now ?? Date.now()
  const weeks = Math.max(1, Math.min(52, Math.round(options.weeks ?? 16)))
  const stamp = formatStampUtc(now)
  const today = algiersDateParts(now)
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Progres 2.0//Timetable Export//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-TIMEZONE:Africa/Algiers',
    'BEGIN:VTIMEZONE',
    'TZID:Africa/Algiers',
    'BEGIN:STANDARD',
    'DTSTART:19810501T000000',
    'TZOFFSETFROM:+0100',
    'TZOFFSETTO:+0100',
    'TZNAME:CET',
    'END:STANDARD',
    'END:VTIMEZONE',
  ]

  let index = 0
  for (const session of sessions) {
    if (session.day === null || session.day < 0 || session.day > 6) continue
    const startMatch = session.startsAt === null ? null : CLOCK.exec(session.startsAt)
    const endMatch = session.endsAt === null ? null : CLOCK.exec(session.endsAt)
    if (startMatch === null || endMatch === null) continue

    const dayOffset = (session.day - today.dow + 7) % 7
    const target = algiersDateParts(now + dayOffset * 86_400_000)
    const dateStr = `${target.year}${pad2(target.month)}${pad2(target.day)}`
    const startTime = `${startMatch[1]}${startMatch[2]}00`
    const endTime = `${endMatch[1]}${endMatch[2]}00`
    const byDay = ICS_DAYS[session.day]

    const moduleName = pickLocalized(session.module, options.locale) ?? 'Session'
    const code = session.apCode?.trim()
    const summary = code ? `[${code}] ${moduleName}` : moduleName
    const periodLabel = session.period ? pickLocalized(session.period, options.locale) : null
    const uid = `progres-${session.id ?? index}-${session.day}-${startMatch[1]}${startMatch[2]}@progres.local`
    index += 1

    lines.push('BEGIN:VEVENT')
    lines.push(`UID:${uid}`)
    lines.push(`DTSTAMP:${stamp}`)
    lines.push(`DTSTART;TZID=Africa/Algiers:${dateStr}T${startTime}`)
    lines.push(`DTEND;TZID=Africa/Algiers:${dateStr}T${endTime}`)
    lines.push(`RRULE:FREQ=WEEKLY;BYDAY=${byDay};COUNT=${weeks}`)
    lines.push(`SUMMARY:${escapeIcsText(summary)}`)
    if (session.room) lines.push(`LOCATION:${escapeIcsText(session.room)}`)
    if (periodLabel) lines.push(`DESCRIPTION:${escapeIcsText(periodLabel)}`)
    lines.push('END:VEVENT')
  }

  lines.push('END:VCALENDAR')
  return `${lines.join('\r\n')}\r\n`
}

/** Triggers a browser download for a generated `.ics` calendar string. */
export function downloadTimetableIcs(ics: string, filename = 'progres-timetable.ics'): void {
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
