/** @vitest-environment happy-dom */
import { cookieAuth, createProgresClient } from '@progres/client'
import { examStartsOf } from '@progres/hooks/schedule'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEMO_SESSION_IDENTITY, demoFetch } from './demoTransport'

const DAY_MS = 24 * 60 * 60 * 1000

const demoClient = async () => {
  const client = createProgresClient({
    baseUrls: { progres: '' },
    auth: cookieAuth(),
    fetch: demoFetch,
    store: {
      load: async () => DEMO_SESSION_IDENTITY,
      save: async () => undefined,
      clear: async () => undefined,
    },
  })
  await client.restore()
  return client
}

const examsAt = async (instant: string) => {
  vi.setSystemTime(new Date(instant))
  return (await demoClient()).getExamSchedule(9 as never, 3 as never)
}

const announcementAt = async (instant: string, lang: string) => {
  vi.setSystemTime(new Date(instant))
  document.documentElement.lang = lang
  const [announcement] = await (await demoClient()).listAnnouncements()
  return announcement?.description
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
})

afterEach(() => {
  vi.useRealTimers()
  document.documentElement.lang = ''
})

describe('the dates of the demo', () => {
  it('starts the exams the first Wednesday at least three days away, and skips the weekend', async () => {
    const exams = await examsAt('2026-12-30T12:00:00+01:00')

    expect(exams.map(({ date, startsAt }) => `${date} ${startsAt}`)).toEqual([
      '2027-01-06 09:00',
      '2027-01-07 09:00',
      '2027-01-10 10:00',
      '2027-01-11 14:00',
    ])
  })

  it('keeps every exam ahead, longer than a cached answer is served, on any day', async () => {
    const start = Date.parse('2026-12-01T00:30:00+01:00')
    for (let day = 0; day < 400; day += 1) {
      const now = start + day * DAY_MS
      const starts = examStartsOf(await examsAt(new Date(now).toISOString()))
      expect(starts).toHaveLength(4)
      expect(starts[0]?.at).toBeGreaterThan(now + 2 * DAY_MS)
      expect(starts[0]?.at).toBeLessThan(now + 11 * DAY_MS)
      const weekdays = starts.map(({ at }) => new Date(at).getUTCDay())
      expect(weekdays).toEqual([3, 4, 0, 1])
    }
  })

  it('reads the day on the Algiers clock, not in UTC', async () => {
    // Monday 4 January on the campus, still Sunday 3 January in UTC.
    const exams = await examsAt('2027-01-03T23:30:00Z')
    expect(exams[0]?.date).toBe('2027-01-13')
  })

  it.each([
    ['fr', 'fr', 'Les demandes pour le second semestre sont ouvertes jusqu’au 17 janvier.'],
    ['en', 'fr', 'Requests for the second semester are open until January 17.'],
    ['ar', 'ar', 'طلبات السداسي الثاني مفتوحة إلى غاية 17 يناير.'],
  ] as const)('closes the announcement on a day still to come, on the %s page', async (lang, pair, text) => {
    expect((await announcementAt('2026-12-30T12:00:00+01:00', lang))?.[pair]).toBe(text)
  })
})
