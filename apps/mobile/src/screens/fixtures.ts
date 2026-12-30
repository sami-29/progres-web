import {
  asAcademicYearId,
  asEnrollmentId,
  asEnrollmentUuid,
  asLevelId,
  asModuleId,
  asOfferId,
  asStudentUuid,
  type AcademicYear,
  type AnnualReport,
  type AppealFlags,
  type CcGrade,
  type Enrollment,
  type ExamGrade,
  type ExamScheduleEntry,
  type LocalizedText,
  type Period,
  type PeriodReport,
  type SessionIdentity,
  type TimetableSession,
} from '@progres/client'

/** One student, one current year and one past year: the shape every screen test reads. */
export const UUID = asStudentUuid('3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a')
export const CURRENT = '2026-2027'
export const PREVIOUS = '2025-2026'

/** The academic screens #49 names the same two years, so both spellings answer one value. */
export const CURRENT_YEAR = CURRENT
export const PREVIOUS_YEAR = PREVIOUS

/** Noon local time, so a dated banner reads the same in every timezone. */
export const NOW = new Date(2026, 9, 27, 12, 0, 0).getTime()
/** The Live tier: grades are current-year data (ADR 0004). */
export const STALE_TIME = 15 * 60 * 1000
export const HOUR = 60 * 60 * 1000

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
  offer: { id: asOfferId(7), levelId: asLevelId(8) },
  program: {
    domain: { fr: 'Sciences', ar: 'العلوم' },
    field: { fr: 'Informatique', ar: 'الإعلام الآلي' },
    speciality: null,
  },
  institution: { fr: 'Université', ar: 'الجامعة' },
})

export const current = enrollment(12, CURRENT)
export const previous = enrollment(11, PREVIOUS)

export const academicYear = (code: string | null = CURRENT): AcademicYear => ({
  id: asAcademicYearId(4),
  code,
})

export const periodReport = (overrides: Partial<PeriodReport> = {}): PeriodReport => ({
  period: { fr: 'Semestre 1', ar: 'السداسي 1' },
  level: { fr: 'Licence 2', ar: 'ليسانس 2' },
  average: 12.5,
  creditsEarned: 30,
  units: [
    {
      unit: { fr: 'UE 1', ar: 'الوحدة 1' },
      nature: { fr: 'Fondamentale', ar: 'أساسية' },
      average: 13,
      credits: 6,
      creditsEarned: 6,
      modules: [
        {
          module: { fr: 'Algorithmique', ar: 'الخوارزميات' },
          coefficient: 3,
          average: 14,
          credits: 4,
        },
      ],
    },
  ],
  ...overrides,
})

export const annualReport = (overrides: Partial<AnnualReport> = {}): AnnualReport => ({
  average: 13.25,
  creditsEarned: 60,
  decision: { fr: 'Admis', ar: 'ناجح' },
  ...overrides,
})

export const text = (fr: string, ar: string): LocalizedText => ({ fr, ar })

export const period = (id: number, fr: string, ar: string): Period => ({
  id,
  rank: id,
  label: text(fr, ar),
})

export const flags = (overrides: Partial<AppealFlags> = {}): AppealFlags => ({
  allowed: true,
  requested: false,
  granted: false,
  ...overrides,
})

export interface ExamRowOptions {
  readonly score?: number | null
  readonly coefficient?: number | null
  readonly period?: LocalizedText | null
  readonly appeal?: Partial<AppealFlags>
  readonly opens?: string | null
  readonly closes?: string | null
}

/** One exam grade row, keyed by the module id the notes list links to. */
export const examRow = (
  moduleId: number,
  fr: string,
  ar: string,
  options: ExamRowOptions = {},
): ExamGrade => ({
  moduleId: asModuleId(moduleId),
  module: text(fr, ar),
  period: options.period ?? null,
  score: options.score === undefined ? 12 : options.score,
  coefficient: options.coefficient === undefined ? 2 : options.coefficient,
  appeal: {
    ...flags(options.appeal),
    opens: options.opens ?? null,
    closes: options.closes ?? null,
  },
})

export interface CcRowOptions {
  readonly score?: number | null
  readonly absent?: boolean
  readonly period?: LocalizedText | null
  readonly appeal?: Partial<AppealFlags>
}

/** One continuous-assessment row; it carries no module id, so the label is the join. */
export const ccRow = (fr: string, ar: string, options: CcRowOptions = {}): CcGrade => ({
  module: text(fr, ar),
  period: options.period ?? null,
  score: options.score === undefined ? 8 : options.score,
  absent: options.absent ?? false,
  observation: null,
  appeal: flags(options.appeal),
})

/** One weekly class session; MESRS numbers the day 0 = Sunday. */
export const session = (
  id: number,
  day: number | null,
  startsAt: string | null,
  endsAt: string | null,
  fr: string,
  room: string | null = null,
): TimetableSession => ({
  id,
  day,
  startsAt,
  endsAt,
  room,
  module: text(fr, 'وحدة'),
  period: text('Semestre 1', 'السداسي 1'),
})

/** One exam sitting, addressed by offer and level rather than by enrollment. */
export const examEntry = (
  date: string | null,
  startsAt: string | null,
  fr: string,
  options: { readonly period?: LocalizedText | null; readonly duration?: number | null } = {},
): ExamScheduleEntry => ({
  date,
  startsAt,
  durationMinutes: options.duration === undefined ? 90 : options.duration,
  room: 'Salle 4',
  module: text(fr, 'وحدة'),
  period: options.period === undefined ? text('Semestre 1', 'السداسي 1') : options.period,
})
