import type {
  AcademicYearId,
  EnrollmentId,
  EnrollmentUuid,
  LevelId,
  ModuleId,
  OfferId,
  StudentUuid,
} from './ids'

/** A label MESRS ships in more than one language. `lt`/`Fr` is Latin-script French upstream. */
export interface LocalizedText {
  readonly fr: string | null
  readonly ar: string | null
}

export interface Student {
  readonly id: number | null
  readonly uuid: StudentUuid
  /** The family name (upstream `nom*`); the card shows it as « Nom ». */
  readonly name: LocalizedText
  /** The given name (upstream `prenom*`), kept apart from the family name for the card. */
  readonly firstName: LocalizedText
  readonly birth: {readonly date: string | null; readonly place: LocalizedText}
  readonly nationalId: string | null
  readonly termsAccepted: boolean
}

export interface AcademicYear {
  readonly id: AcademicYearId | null
  readonly code: string | null
}

/** One teaching period of a level (upstream: `Periode`); the grade rows point at it by id. */
export interface Period {
  readonly id: number | null
  readonly rank: number | null
  readonly label: LocalizedText
}

/** One enrollment (upstream: DIA). */
export interface Enrollment {
  readonly id: EnrollmentId
  readonly uuid: EnrollmentUuid | null
  readonly yearCode: string | null
  readonly level: LocalizedText
  readonly offer: {readonly id: OfferId | null; readonly levelId: LevelId | null}
  readonly program: {
    readonly domain: LocalizedText
    readonly field: LocalizedText
    readonly speciality: LocalizedText | null
  }
  readonly institution: LocalizedText
  /**
   * The establishment's id (`etablissementId`); the logo route is addressed by it. Absent on a
   * copy cached before the field existed.
   */
  readonly establishmentId?: number | null
  /**
   * The Registration number (`numeroInscription`), exactly as MESRS sent it; `null` when it sent
   * none. It is not the matricule. Absent on a copy cached before the field existed.
   */
  readonly registrationNumber?: string | null
}

/**
 * One pedagogical group of an enrollment. Mes inscriptions shows the group and the section of
 * each enrollment; no screen of its own (inventory, "Dropped and merged").
 */
export interface Group {
  readonly id: number | null
  readonly name: string | null
  readonly section: string | null
  /** The period the group belongs to, when MESRS names one. */
  readonly period: string | null
}

export type DischargeStatus = 'cleared' | 'blocked' | 'unknown'

export interface DischargeLevel {
  readonly status: DischargeStatus
  readonly rejectionReason: string | null
}

/** The five levels keep the upstream `sit_*` keys as their names. */
export type Discharge = {
  readonly department: DischargeLevel
  readonly faculty: DischargeLevel
  readonly library: DischargeLevel
  readonly residence: DischargeLevel
  readonly scholarship: DischargeLevel
}

/**
 * The two motives MESRS accepts, exactly as the official app ships them: the fixed French
 * labels, trailing space removed. The wire value never changes with the student's language;
 * screens show their own wording and send one of these (ADR 0005).
 */
export const APPEAL_MOTIVES = [
  "Absence de la note de l'examen",
  'erreur de notation',
] as const

export type AppealMotive = (typeof APPEAL_MOTIVES)[number]

export interface AppealFlags {
  /** `autorisationDemandeRecours`: MESRS allows an appeal on this row. */
  readonly allowed: boolean
  /** `recoursDemande`: an appeal is already on file. */
  readonly requested: boolean
  /** `recoursAccorde`: the appeal was granted. */
  readonly granted: boolean
}

export interface ExamGrade {
  readonly moduleId: ModuleId
  readonly module: LocalizedText
  readonly period: LocalizedText | null
  readonly score: number | null
  readonly coefficient: number | null
  readonly appeal: AppealFlags & {readonly opens: string | null; readonly closes: string | null}
}

export interface CcGrade {
  readonly module: LocalizedText
  readonly period: LocalizedText | null
  readonly score: number | null
  readonly absent: boolean
  readonly observation: string | null
  readonly appeal: AppealFlags
}

export interface AnnualReport {
  readonly average: number | null
  readonly creditsEarned: number | null
  readonly decision: LocalizedText
}

/**
 * One weekly class session (upstream `SubjectSchedule`). MESRS numbers the day 0 = Sunday;
 * `day` stays inside the week so a screen can place it, and is `null` when it cannot.
 */
export interface TimetableSession {
  readonly id: number | null
  /** 0 = Sunday … 6 = Saturday, or `null` when MESRS sent no readable day. */
  readonly day: number | null
  /** `HH:MM` when MESRS sent a clock time, otherwise the text as sent. */
  readonly startsAt: string | null
  readonly endsAt: string | null
  readonly room: string | null
  /** Activity code as sent by MESRS (e.g. CM, TD, TP), or `null`. */
  readonly apCode?: string | null
  readonly module: LocalizedText
  readonly period: LocalizedText | null
}

/** One exam sitting (upstream `Exam`); the schedule is addressed by offer and level. */
export interface ExamScheduleEntry {
  /** The exam date as MESRS sent it; the screen formats it per locale. */
  readonly date: string | null
  readonly startsAt: string | null
  readonly durationMinutes: number | null
  readonly room: string | null
  readonly module: LocalizedText
  readonly period: LocalizedText | null
}

/** One home-screen announcement; the title and the description each arrive in three scripts. */
export interface Announcement {
  readonly id: number | null
  readonly title: LocalizedText
  readonly description: LocalizedText | null
  readonly url: string | null
  readonly image: string | null
}

/** One module inside a period report's teaching unit. */
export interface ReportModule {
  readonly module: LocalizedText
  readonly coefficient: number | null
  readonly average: number | null
  readonly credits: number | null
}

/** One teaching unit (UE) of a period report, with the modules it contains. */
export interface ReportUnit {
  readonly unit: LocalizedText
  readonly nature: LocalizedText
  readonly average: number | null
  readonly credits: number | null
  readonly creditsEarned: number | null
  readonly modules: readonly ReportModule[]
}

/** One period's bilan: the label, the level, the figures and the units. */
export interface PeriodReport {
  readonly period: LocalizedText
  readonly level: LocalizedText
  readonly average: number | null
  readonly creditsEarned: number | null
  readonly units: readonly ReportUnit[]
}

/**
 * `demandeTransport`: the only transport payload with a declared shape. `paid` is
 * `transportPayed`, the field the official app gates the bus feature on; `null` when MESRS
 * did not answer a boolean.
 */
export interface TransportRequest {
  readonly id: number | null
  readonly requestedAt: string | null
  readonly cardExpiresAt: string | null
  readonly qrCode: string | null
  readonly paid: boolean | null
}

/**
 * The SETRAM card. Its shape is inferred from the transport request, so only the two fields
 * those responses share are read; anything else stays unrendered.
 */
export interface SetramCard {
  readonly qrCode: string | null
  readonly expiresAt: string | null
}

/** One residence record. Only the declared contract fields; nothing is invented. */
export interface Accommodation {
  readonly year: string | null
  readonly provider: string | null
  readonly residence: string | null
  readonly pavilion: string | null
}

/**
 * An endpoint whose non-empty row shape was never captured. The screen may know that rows
 * exist, never what is inside them; `null` is the captured empty (`[]` or `null`).
 */
export type UncapturedRows = readonly Readonly<Record<string, unknown>>[]

/** An endpoint whose non-empty object shape was never captured. `null` is no payload. */
export type UncapturedPayload = Readonly<Record<string, unknown>>
