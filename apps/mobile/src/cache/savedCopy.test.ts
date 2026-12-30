import { asEnrollmentId, asEnrollmentUuid, type Enrollment } from '@progres/client'
import {
  CACHE_OWNER_KEY,
  canWriteInState,
  createQueryClient,
  createStudentKeys,
  noStudentKey,
  resolveScreenState,
} from '@progres/hooks'
import { LOCALES, messages } from '@progres/i18n'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  cachedStudent,
  readSavedCards,
  savedCopyBannerText,
  savedCopyUpdatedAt,
} from './savedCopy'

const UUID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
const OTHER_UUID = '11111111-2222-3333-4444-555555555555'
const ENROLLMENT_UUID = '4f2a6b0c-1111-2222-3333-444455556666'
const DIA_ID = 42
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const NOW = Date.parse('2026-10-29T12:00:00Z')
const keys = createStudentKeys(UUID)
const otherKeys = createStudentKeys(OTHER_UUID)

const enrollment: Enrollment = {
  id: asEnrollmentId(DIA_ID),
  uuid: asEnrollmentUuid(ENROLLMENT_UUID),
  yearCode: '2026-2027',
  level: { fr: null, ar: null },
  offer: { id: null, levelId: null },
  program: {
    domain: { fr: null, ar: null },
    field: { fr: null, ar: null },
    speciality: null,
  },
  institution: { fr: null, ar: null },
}

afterEach(() => {
  vi.useRealTimers()
})

describe('Saved copy date', () => {
  it('is the latest successful write in the cache it belongs to', () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
    const queryClient = createQueryClient()

    vi.setSystemTime(NOW - 2 * DAY)
    queryClient.setQueryData(keys.profile(), 'Amina')
    vi.setSystemTime(NOW - HOUR)
    queryClient.setQueryData(keys.enrollments(), [enrollment])

    expect(cachedStudent(queryClient)).toBe(UUID)
    expect(savedCopyUpdatedAt(queryClient)).toBe(NOW - HOUR)
  })

  it('is null when nothing was ever written', () => {
    expect(cachedStudent(createQueryClient())).toBeNull()
    expect(savedCopyUpdatedAt(createQueryClient())).toBeNull()
  })

  it('names no student for a cache holding two, so nothing is shown', () => {
    // A screen cannot ask for a student: the identity comes from the cache, and a cache that
    // holds two identities is unattributable (fail closed).
    const queryClient = createQueryClient()
    queryClient.setQueryData(keys.profile(), 'Amina')
    queryClient.setQueryData(otherKeys.profile(), 'Bilal')

    expect(cachedStudent(queryClient)).toBeNull()
    expect(savedCopyUpdatedAt(queryClient)).toBeNull()
    expect(readSavedCards(queryClient, DIA_ID)).toEqual({
      enrollment: null,
      inscription: null,
      transport: null,
      accommodation: null,
    })
  })

  it('ignores a disabled placeholder key instead of calling the cache mixed', () => {
    const queryClient = createQueryClient()
    queryClient.setQueryData(keys.profile(), 'Amina')
    queryClient.setQueryData(noStudentKey('enrollments'), [])

    expect(cachedStudent(queryClient)).toBe(UUID)
    expect(savedCopyUpdatedAt(queryClient)).toBeGreaterThan(0)
  })

  it('ignores a key that is not a student key', () => {
    const queryClient = createQueryClient()
    queryClient.setQueryData(['ui', 'somewhere'], 'not student data')
    queryClient.setQueryData(keys.profile(), 'Amina')

    expect(cachedStudent(queryClient)).toBeNull()
  })

  it('words the banner and the sign-in action in all three languages', () => {
    for (const locale of LOCALES) {
      const copy = messages[locale].savedCopy
      expect(copy.banner, locale).toContain('{{date}}')
      expect(copy.signIn.length, locale).toBeGreaterThan(0)
    }
  })

  it('fills the banner date in the student’s own language', () => {
    for (const locale of LOCALES) {
      const text = savedCopyBannerText(locale, NOW)
      expect(text, locale).not.toContain('{{')
      expect(text.length, locale).toBeGreaterThan(10)
    }
  })
})

describe('Cartes in the Saved copy', () => {
  it('builds the QR payloads from the cached enrollment, with no request to make', () => {
    const queryClient = createQueryClient()
    queryClient.setQueryData(keys.enrollments(), [enrollment])
    queryClient.setQueryData(keys.accommodation(DIA_ID), [])

    const cards = readSavedCards(queryClient, DIA_ID)

    expect(cards.enrollment?.id).toBe(DIA_ID)
    expect(cards.inscription).toBe(`/checkInscription/${ENROLLMENT_UUID}`)
    expect(cards.transport).toBe(`/checkTransport/${ENROLLMENT_UUID}`)
    // An empty accommodation record is the "no hébergement record" gate, never an invented code.
    expect(cards.accommodation).toBeNull()
  })

  it('adds the accommodation payload when the cached record exists', () => {
    const queryClient = createQueryClient()
    queryClient.setQueryData(keys.enrollments(), [enrollment])
    queryClient.setQueryData(keys.accommodation(DIA_ID), [{ id: 1 }])

    expect(readSavedCards(queryClient, DIA_ID).accommodation).toBe(
      `checkHebergement/${ENROLLMENT_UUID}`,
    )
  })

  it('has no payload when nothing is cached', () => {
    const queryClient = createQueryClient()
    queryClient.setQueryData(keys.enrollments(), [enrollment])

    expect(readSavedCards(queryClient, 7)).toEqual({
      enrollment: null,
      inscription: null,
      transport: null,
      accommodation: null,
    })
    expect(readSavedCards(queryClient).inscription).toBe(
      `/checkInscription/${ENROLLMENT_UUID}`,
    )
  })
})

describe('Saved copy is read-only', () => {
  it('keeps every write hidden or disabled', () => {
    const state = resolveScreenState({
      query: { status: 'success', data: 'Amina', dataUpdatedAt: NOW - DAY },
      session: 'saved',
      online: true,
      now: NOW,
      staleTime: 6 * HOUR,
      platform: 'mobile',
    })

    expect(state.kind).toBe('saved-copy')
    expect(canWriteInState(state)).toBe(false)
  })

  it('names the owner marker the wipe uses', () => {
    expect(CACHE_OWNER_KEY).toBe('progres.query-cache.owner')
  })
})
