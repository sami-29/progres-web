import { messages, type Locale } from '@progres/i18n'
import { describe, expect, it } from 'vitest'
import { NOW, STALE_TIME, session } from './fixtures'
import { timetableModel, type TimetableModel } from './timetableModel'

const input = (
  overrides: {
    readonly data?: readonly ReturnType<typeof session>[] | null
    readonly status?: 'pending' | 'success' | 'error'
    readonly error?: unknown
    readonly online?: boolean
    readonly session?: 'live' | 'saved'
    readonly dataUpdatedAt?: number
    readonly gate?: { readonly reason: string } | null
    readonly locale?: Locale
    readonly currentYear?: boolean
    readonly now?: number
  } = {},
): TimetableModel => {
  const status = overrides.status ?? 'success'
  // A first read has nothing on screen yet; a retry keeps whatever was already there.
  const noData = overrides.data === undefined && status !== 'success'
  return timetableModel({
    query: {
      status,
      ...(noData
        ? {}
        : {
            data:
              overrides.data === undefined
                ? [session(1, 1, '08:00', '09:30', 'Algorithmique', 'B12')]
                : overrides.data,
            dataUpdatedAt: overrides.dataUpdatedAt ?? NOW,
          }),
      ...(status === 'error' ? { error: overrides.error ?? new TypeError('Network request failed') } : {}),
    },
    session: overrides.session ?? 'live',
    online: overrides.online ?? true,
    now: overrides.now ?? NOW,
    staleTime: STALE_TIME,
    gate: overrides.gate ?? null,
    locale: overrides.locale ?? 'fr',
    currentYear: overrides.currentYear ?? true,
  })
}

const dayName = (locale: Locale, day: number): string =>
  new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(
    new Date(Date.UTC(2024, 0, 7) + day * 24 * 60 * 60 * 1000),
  )

describe('Emploi du temps on the phone', () => {
  it('says the week was not saved when a Saved copy never held it', () => {
    const missing = input({ session: 'saved', status: 'pending', locale: 'ar' })
    expect(missing.kind).toBe('gated')
    expect(missing.gate).toBe(messages.ar.savedCopy.notSaved)

    const saved = input({ session: 'saved', data: [] })
    expect(saved.kind).toBe('empty')
    expect(saved.empty).toBe(messages.fr.timetable.empty)
  })

  it('declares the contract states it can reach', () => {
    expect(input({ status: 'pending' }).kind).toBe('loading')
    expect(input({ status: 'error' }).kind).toBe('error')
    expect(input({ data: [] }).kind).toBe('empty')
    expect(input({ session: 'saved' }).kind).toBe('saved-copy')
    expect(input({ gate: { reason: 'no-enrollment' } }).kind).toBe('gated')
    expect(input({ online: false }).kind).toBe('cached')
    expect(input({ dataUpdatedAt: NOW - 2 * STALE_TIME }).kind).toBe('cached')
  })

  it('shows a Loading placeholder without the week under it', () => {
    const model = input({ status: 'pending' })
    expect(model.title).toBe(messages.fr.timetable.title)
    expect(model.days).toEqual([])
    expect(model.list).toEqual([])
  })

  it('says nothing is published on Empty, with no retry', () => {
    const model = input({ data: [] })
    expect(model.empty).toBe(messages.fr.timetable.empty)
    expect(model.retry).toBeNull()
  })

  it('offers a retry on Error, naming the connection when that is the cause', () => {
    const online = input({ status: 'error', error: new Error('500 from upstream') })
    expect(online.cause).toBe(messages.fr.timetable.errorDetail)
    expect(online.retry).toBe(messages.fr.state.retry)

    const offline = input({ status: 'error', online: false })
    expect(offline.cause).toBe(messages.fr.timetable.offlineDetail)
  })

  it('keeps the week readable and dated when the data is Cached or saved', () => {
    const cached = input({ online: false })
    expect(cached.kind).toBe('cached')
    expect(cached.days.length).toBe(7)
    expect(cached.banner).not.toBeNull()

    const saved = input({ session: 'saved' })
    expect(saved.kind).toBe('saved-copy')
    expect(saved.days.length).toBe(7)
    // The Saved copy banner is the shell's, mounted above the tabs.
    expect(saved.banner).toBeNull()
  })

  it('places every session in its weekday, Sunday first and in the order they happen', () => {
    const model = input({
      data: [
        session(1, 3, '10:00', '11:30', 'Systèmes', 'A1'),
        session(2, 0, '08:00', '09:30', 'Mathématiques', 'B2'),
        session(3, 3, '08:00', '09:30', 'Algorithmique', 'C3'),
        session(4, null, '14:00', '15:30', 'Anglais', null),
      ],
    })

    expect(model.days.map((day) => day.day)).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(model.days[0]?.label).toBe(dayName('fr', 0))
    expect(model.days[0]?.rows.map((row) => row.module)).toEqual(['Mathématiques'])
    expect(model.days[3]?.rows.map((row) => row.module)).toEqual(['Algorithmique', 'Systèmes'])
    expect(model.days[3]?.rows[0]?.time).toBe('08:00–09:30')
    expect(model.days[3]?.rows[0]?.room).toBe('C3')
    expect(model.days[1]?.rows).toEqual([])
    expect(model.days[1]?.noSession).toBe(messages.fr.timetable.noSession)
  })

  it('lists the whole week with the day of the unplaced session named as unknown', () => {
    const model = input({
      data: [
        session(1, 3, '10:00', '11:30', 'Systèmes'),
        session(2, null, '14:00', '15:30', 'Anglais'),
      ],
    })
    // A session MESRS could not place sorts after the placed ones, as on web.
    expect(model.list.map((row) => row.module)).toEqual(['Systèmes', 'Anglais'])
    expect(model.list[1]?.day).toBe(messages.fr.timetable.dayUnknown)
    expect(model.list[0]?.day).toBe(dayName('fr', 3))
    expect(model.list[0]?.time).toBe('10:00–11:30')
  })

  it('shows both views only once there is a week to read', () => {
    expect(input().showsViewSwitch).toBe(true)
    // One day at a time, named as the web names it: "Par jour", never "Grille".
    expect(input().dayLabel).toBe('Par jour')
    expect(input({ locale: 'ar' }).dayLabel).toBe(messages.ar.timetable.viewDay)
    expect(input().listLabel).toBe(messages.fr.timetable.viewList)
    expect(input({ data: [] }).showsViewSwitch).toBe(false)
    expect(input({ status: 'pending' }).showsViewSwitch).toBe(false)
  })

  it('keeps upstream rooms as data, not translated copy', () => {
    const model = input()
    expect(model.title).toBe(messages.fr.timetable.title)
    // A room is a Latin identifier the screen isolates, never a translated string.
    expect(model.days[1]?.rows[0]?.room).toBe('B12')
  })

  it('leads with the current class and marks the same rows in both views', () => {
    const at = new Date(NOW + 60 * 60 * 1000)
    const today = at.getUTCDay()
    const hour = at.getUTCHours()
    const time = (hour: number, minutes: string) => `${String(hour).padStart(2, '0')}:${minutes}`
    const data = [
      session(1, today, time(hour - 1, '00'), time(hour, '30'), 'Algorithmique', 'B12'),
      session(2, today, time(hour, '30'), time(hour + 1, '30'), 'Systèmes'),
      session(3, today, time(hour + 2, '00'), time(hour + 3, '00'), 'Anglais'),
    ]
    const model = input({ data })

    expect(model.lead).toMatchObject({ module: 'Algorithmique', status: 'now', room: 'B12' })
    expect(model.days[today]?.rows.map((row) => row.status)).toEqual(['now', 'next', null])
    expect(model.list.map((row) => row.status)).toEqual(['now', 'next', null])
    expect(input({ data, currentYear: false }).list.map((row) => row.status)).toEqual([null, null, null])
  })

  it.each([
    ['Friday', '2026-10-30'],
    ['Saturday', '2026-10-31'],
  ])('still marks Sunday’s first class next on a %s, while the field says the week is over', (_, date) => {
    const data = [
      session(1, 0, '08:30', '10:00', 'Algorithmique', 'B12'),
      session(2, 0, '10:15', '11:45', 'Systèmes'),
    ]
    const model = input({ data, now: Date.parse(`${date}T09:00:00Z`) })

    expect(model.lead).toBeNull()
    expect(model.days[0]?.rows.map((row) => row.status)).toEqual(['next', null])
    expect(model.list.map((row) => row.status)).toEqual(['next', null])
  })

  it('reads the same week in Arabic with Arabic weekday names', () => {
    const model = input({ locale: 'ar' })
    expect(model.title).toBe(messages.ar.timetable.title)
    expect(model.days[1]?.label).toBe(dayName('ar', 1))
    expect(model.list[0]?.day).toBe(dayName('ar', 1))
    expect(model.empty).toBeNull()
  })

  it('reads the gate the year bar answers with instead of a week', () => {
    // No enrollment means nothing was asked of MESRS, so there is no week to place either side.
    const model = input({ gate: { reason: 'no-enrollment' }, data: [] })
    expect(model.days).toEqual([])
    expect(model.list).toEqual([])
    expect(model.showsViewSwitch).toBe(false)
  })
})
