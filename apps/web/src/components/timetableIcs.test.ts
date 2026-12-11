import type { TimetableSession } from '@progres/client'
import { describe, expect, it } from 'vitest'
import { buildTimetableIcs } from './timetableIcs'

const SESSIONS: readonly TimetableSession[] = [
  {
    id: 1,
    day: 0, // Sunday
    startsAt: '08:30',
    endsAt: '10:00',
    room: 'Amphi 3',
    apCode: 'CM',
    module: { fr: 'Algorithmique, structures; test', ar: 'الخوارزميات' },
    period: { fr: 'Cours magistral', ar: 'محاضرة' },
  },
  {
    id: 2,
    day: 3, // Wednesday
    startsAt: '10:15',
    endsAt: '11:45',
    room: 'Labo 2',
    apCode: 'TP',
    module: { fr: 'Bases de données', ar: 'قواعد البيانات' },
    period: { fr: 'Travaux pratiques', ar: 'أعمال تطبيقية' },
  },
  {
    // Unparseable session should be skipped cleanly.
    id: 3,
    day: null,
    startsAt: '08:30',
    endsAt: '10:00',
    room: null,
    apCode: null,
    module: { fr: 'Skipped', ar: null },
    period: null,
  },
]

describe('buildTimetableIcs', () => {
  it('emits valid RFC 5545 VCALENDAR with Africa/Algiers timezone, apCode summary and escaped text', () => {
    // Wednesday 2026-12-02 07:00 UTC+1
    const now = Date.parse('2026-12-02T07:00:00+01:00')
    const ics = buildTimetableIcs(SESSIONS, { locale: 'fr', now, weeks: 16 })

    expect(ics).toContain('BEGIN:VCALENDAR\r\n')
    expect(ics).toContain('TZID:Africa/Algiers\r\n')
    expect(ics).toContain('TZOFFSETTO:+0100\r\n')
    // Wednesday (day 3) is today -> 20261202
    expect(ics).toContain('DTSTART;TZID=Africa/Algiers:20261202T101500\r\n')
    expect(ics).toContain('DTEND;TZID=Africa/Algiers:20261202T114500\r\n')
    expect(ics).toContain('RRULE:FREQ=WEEKLY;BYDAY=WE;COUNT=16\r\n')
    // Next Sunday (day 0) from Wed Dec 2 is Sun Dec 6 -> 20261206
    expect(ics).toContain('DTSTART;TZID=Africa/Algiers:20261206T083000\r\n')
    expect(ics).toContain('RRULE:FREQ=WEEKLY;BYDAY=SU;COUNT=16\r\n')
    // Escaped comma and semicolon + apCode prefix
    expect(ics).toContain('SUMMARY:[CM] Algorithmique\\, structures\\; test\r\n')
    expect(ics).toContain('LOCATION:Amphi 3\r\n')
    expect(ics).not.toContain('Skipped')
    expect(ics).toContain('END:VCALENDAR\r\n')
  })

  it('uses Arabic labels when locale is ar', () => {
    const now = Date.parse('2026-12-02T07:00:00+01:00')
    const ics = buildTimetableIcs(SESSIONS, { locale: 'ar', now })
    expect(ics).toContain('SUMMARY:[TP] قواعد البيانات\r\n')
    expect(ics).toContain('DESCRIPTION:أعمال تطبيقية\r\n')
  })
})
