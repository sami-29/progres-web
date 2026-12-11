import {
  asAcademicYearId,
  asEnrollmentId,
  asEnrollmentUuid,
  asStudentUuid,
  type AcademicYear,
  type Announcement,
  type Enrollment,
  type Group,
  type SessionIdentity,
  type Student,
} from '@progres/client'
import type { KeyValueStore } from '@progres/hooks'

/**
 * Test support for the four #51 screens. It holds only the client's own domain values, so a
 * failing test never blames a fixture shape the production code does not use.
 */
export const UUID = asStudentUuid('3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a')
export const OTHER_UUID = asStudentUuid('11111111-2222-4333-8444-555555555555')
export const CURRENT = '2026-2027'
export const NOW = Date.parse('2026-10-27T12:00:00Z')
export const PHOTO = 'data:image/png;base64,aGVsbG8='

export const identity = (uuid: string = UUID): SessionIdentity => ({
  uuid: asStudentUuid(uuid),
  individualId: 7,
  establishmentId: 3,
  userId: 42,
  userName: 'Amina',
  matricule: '2026 16 0481742',
  expiresAt: null,
})

export const student: Student = {
  id: 7,
  uuid: UUID,
  name: { fr: 'BEN ALI', ar: 'بن علي' },
  firstName: { fr: 'AMINA', ar: 'أمينة' },
  birth: { date: '12/03/2004', place: { fr: 'Alger', ar: 'الجزائر' } },
  nationalId: null,
  termsAccepted: true,
}

export const enrollmentUuid = (id: number): string =>
  `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`

export const enrollment = (
  id: number,
  yearCode: string,
  institution = 'Université d’Alger',
): Enrollment => ({
  id: asEnrollmentId(id),
  uuid: asEnrollmentUuid(enrollmentUuid(id)),
  yearCode,
  level: { fr: 'Licence 3', ar: 'ليسانس 3' },
  offer: { id: null, levelId: null },
  program: {
    domain: { fr: 'Mathématiques et informatique', ar: 'الرياضيات والإعلام الآلي' },
    field: { fr: 'Informatique', ar: 'الإعلام الآلي' },
    speciality: null,
  },
  institution: { fr: institution, ar: institution },
})

export const current = enrollment(12, CURRENT)
export const previous = enrollment(11, '2025-2026', 'Université d’Oran')

export const academicYear = (code: string = CURRENT): AcademicYear => ({
  id: asAcademicYearId(4),
  code,
})

export const announcement: Announcement = {
  id: 5,
  title: { fr: 'Rentrée universitaire', ar: 'الدخول الجامعي' },
  description: { fr: 'Les cours reprennent le 4 octobre.', ar: 'تعود الدروس في 4 أكتوبر.' },
  url: null,
  image: null,
}

export const group = (id: number, name: string, section: string): Group => ({
  id,
  name,
  section,
  period: null,
})

/** An in-memory key-value store: the phone's store without SQLite. */
export const memoryStore = (): KeyValueStore & { readonly entries: Map<string, string> } => {
  const entries = new Map<string, string>()
  return {
    entries,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => {
      entries.set(key, value)
    },
    removeItem: (key) => {
      entries.delete(key)
    },
  }
}

/** Records every method a screen calls, so "no client call" is an assertion, not a hope. */
export interface Calls {
  readonly all: string[]
}

export const calls = (): Calls => ({ all: [] })
