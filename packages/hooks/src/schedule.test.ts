import type { TimetableSession } from '@progres/client'
import { describe, expect, it } from 'vitest'
import {
  ALGIERS_OFFSET_MS,
  clockMinutes,
  formatSpan,
  sessionProgress,
  sessionStatuses,
  weekLead,
} from './schedule'

/** An instant on the campus clock: `day` 0 is Sunday, 4 January 2026. */
const campus = (day: number, time: string): number =>
  Date.parse(`2026-01-0${4 + day}T${time}:00Z`) - ALGIERS_OFFSET_MS

const session = (day: number | null, startsAt: string | null, endsAt: string | null) =>
  ({ day, startsAt, endsAt }) as TimetableSession

describe('clockMinutes', () => {
  it('reads a clean campus time and refuses anything else', () => {
    expect(clockMinutes('08:30')).toBe(510)
    expect(clockMinutes('23:59')).toBe(1439)
    for (const bad of [null, '8:30', '24:00', '08:60', '08h30', '']) {
      expect(clockMinutes(bad), String(bad)).toBeNull()
    }
  })
})

describe('sessionProgress', () => {
  it('gives a running class its share done and the minutes left', () => {
    expect(sessionProgress(session(0, '08:00', '09:30'), 'now', campus(0, '08:30'))).toEqual({
      kind: 'running',
      share: 1 / 3,
      minutesLeft: 60,
    })
  })

  it('counts down to the next class today', () => {
    expect(sessionProgress(session(0, '10:00', '11:30'), 'next', campus(0, '08:45'))).toEqual({
      kind: 'until',
      minutes: 75,
    })
  })

  it('says nothing for a malformed time, an ended class or a start already passed', () => {
    const at = campus(0, '08:30')
    expect(sessionProgress(session(0, '8:00', '09:30'), 'now', at)).toBeNull()
    expect(sessionProgress(session(0, '08:00', 'later'), 'now', at)).toBeNull()
    expect(sessionProgress(session(0, '07:00', '08:30'), 'now', at)).toBeNull()
    expect(sessionProgress(session(0, '09:00', '08:00'), 'now', at)).toBeNull()
    expect(sessionProgress(session(0, '08:00', '09:00'), 'next', at)).toBeNull()
  })
})

describe('formatSpan', () => {
  const units = { hours: 'h', minutes: 'min' }
  it('writes minutes alone, whole hours alone, and hours with their minutes', () => {
    expect(formatSpan(32, units)).toBe('32 min')
    expect(formatSpan(120, units)).toBe('2 h')
    expect(formatSpan(80, units)).toBe('1 h 20')
  })
})

describe('weekLead', () => {
  it('leads with the class in progress', () => {
    const now = session(0, '08:00', '09:30')
    const sessions = [session(0, '10:00', '11:00'), now]
    const at = campus(0, '08:30')
    expect(weekLead(sessions, sessionStatuses(sessions, at), at)).toEqual({
      session: now,
      status: 'now',
    })
  })

  it('leads with the next class later this week, but never one that wraps to next week', () => {
    const tuesday = session(2, '10:00', '11:00')
    const at = campus(1, '18:00')
    expect(weekLead([tuesday], sessionStatuses([tuesday], at), at)).toEqual({
      session: tuesday,
      status: 'next',
    })
    const sunday = session(0, '08:00', '09:00')
    const thursday = campus(4, '18:00')
    expect(weekLead([sunday], sessionStatuses([sunday], thursday), thursday)).toBeUndefined()
  })
})
