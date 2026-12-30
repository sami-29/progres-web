import {
  asAcademicYearId,
  asEnrollmentId,
  asEnrollmentUuid,
  asStudentUuid,
  type AcademicYear,
  type AnnualReport,
  type Enrollment,
  type PeriodReport,
  type SessionIdentity,
} from '@progres/client'
import {
  createYearSelectionStore,
  YEAR_SELECTION_STORAGE_KEY,
  type KeyValueStore,
  type YearSelectionStore,
} from '@progres/hooks'

export const UUID = asStudentUuid('3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a')
export const CURRENT = '2026-2027'

export const identity: SessionIdentity = {
  uuid: UUID,
  individualId: 1,
  establishmentId: 2,
  userId: 3,
  userName: 'Student',
  expiresAt: null,
}

export const enrollment = (id: number, yearCode: string): Enrollment => ({
  id: asEnrollmentId(id),
  uuid: asEnrollmentUuid(`enrollment-${id}`),
  yearCode,
  level: { fr: 'Licence 2', ar: 'ليسانس 2' },
  offer: { id: null, levelId: null },
  program: {
    domain: { fr: 'Sciences', ar: 'العلوم' },
    field: { fr: 'Informatique', ar: 'الإعلام الآلي' },
    speciality: null,
  },
  institution: { fr: 'Université', ar: 'الجامعة' },
})

export const current = enrollment(12, CURRENT)
export const previous = enrollment(11, '2025-2026')

export const academicYear = (code: string = CURRENT): AcademicYear => ({
  id: asAcademicYearId(4),
  code,
})

export interface AcademicFake {
  restore(): Promise<SessionIdentity | null>
  getEnrollments(uuid: typeof UUID): Promise<Enrollment[]>
  getCurrentYear(): Promise<AcademicYear | null>
}

export const fakeAcademic = (overrides: Partial<AcademicFake> = {}): AcademicFake => ({
  restore: async () => identity,
  getEnrollments: async () => [current, previous],
  getCurrentYear: async () => academicYear(),
  ...overrides,
})

export const memoryStorage = (
  entries = new Map<string, string>(),
): KeyValueStore & { readonly entries: Map<string, string> } => ({
  entries,
  getItem: (key) => entries.get(key) ?? null,
  setItem: (key, value) => {
    entries.set(key, value)
  },
  removeItem: (key) => {
    entries.delete(key)
  },
})

/** A store holding the past year, which makes an academic screen read-only (t35). */
export const selectionStore = (selection: {
  diaId: number
  yearCode: string
}): YearSelectionStore => {
  const storage = memoryStorage()
  storage.entries.set(
    YEAR_SELECTION_STORAGE_KEY,
    JSON.stringify({ uuid: UUID, diaId: selection.diaId, yearCode: selection.yearCode }),
  )
  return createYearSelectionStore({ store: storage })
}

export const annualReport = (overrides: Partial<AnnualReport> = {}): AnnualReport => ({
  average: 11.5,
  creditsEarned: 60,
  decision: { fr: 'Admis', ar: 'ناجح' },
  ...overrides,
})

export const periodReport = (label: string, average = 12.4): PeriodReport => ({
  period: { fr: label, ar: label },
  level: { fr: 'Licence 2', ar: 'ليسانس 2' },
  average,
  creditsEarned: 24,
  units: [
    {
      unit: { fr: 'UEF1', ar: 'و ح 1' },
      nature: { fr: 'Fondamentale', ar: 'أساسية' },
      average: 13,
      credits: 18,
      creditsEarned: 18,
      modules: [
        {
          module: { fr: 'Algorithmique', ar: 'الخوارزميات' },
          coefficient: 3,
          average: 14,
          credits: 6,
        },
      ],
    },
  ],
})
