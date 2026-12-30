import type {
  Wire,
  WireAnnualReport,
  WireBanner,
  WireDia,
  WireDischarge,
  WireExam,
  WireIndividu,
  WireNoteCc,
  WireNoteExamen,
  WirePeriod,
  WireSubjectSchedule,
} from '../wire'
import type { SessionIdentity } from '../session'
import {
  asAcademicYearId,
  asEnrollmentId,
  asEnrollmentUuid,
  asLevelId,
  asModuleId,
  asOfferId,
  asStudentUuid,
} from './ids'
import type {
  Accommodation,
  AcademicYear,
  Announcement,
  AnnualReport,
  CcGrade,
  Discharge,
  DischargeLevel,
  DischargeStatus,
  Enrollment,
  ExamGrade,
  ExamScheduleEntry,
  Group,
  LocalizedText,
  Period,
  PeriodReport,
  ReportModule,
  ReportUnit,
  SetramCard,
  Student,
  TimetableSession,
  TransportRequest,
  UncapturedPayload,
  UncapturedRows,
} from './types'

const emptyToNull = (value: unknown): string | null =>
  typeof value === 'string' && value.length > 0 ? value : null

/** One bilingual label: upstream is inconsistent (`nomLatin`/`nomArabe`, `libelleLongLt`, `*Fr`). */
const text = (fr: unknown, ar: unknown): LocalizedText => ({
  fr: emptyToNull(fr),
  ar: emptyToNull(ar),
})

/** An array endpoint the app has to unwrap. `/annuel/bilan` and `/quitus` answer zero or one row. */
export const single = <T>(rows: readonly T[] | null | undefined): T | null =>
  Array.isArray(rows) ? (rows[0] ?? null) : null

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export function toStudent(w: WireIndividu, uuid: string): Student {
  return {
    id: w.id ?? null,
    uuid: asStudentUuid(uuid),
    name: text(w.nomLatin, w.nomArabe),
    firstName: text(w.prenomLatin, w.prenomArabe),
    birth: {
      date: emptyToNull(w.dateNaissance),
      place: text(w.lieuNaissance, w.lieuNaissanceArabe),
    },
    nationalId: emptyToNull(w.nss),
    termsAccepted: w.accepter_cgu ?? false,
  }
}

/** The login body without its Credential: on web the proxy has already moved the token. */
export function toSessionIdentity(
  w: Partial<Wire['LoginResponse']>,
  uuid: string,
  expiresAt: number | null,
): SessionIdentity {
  return {
    uuid: asStudentUuid(uuid),
    individualId: w.idIndividu ?? null,
    establishmentId: w.etablissementId ?? null,
    userId: w.userId ?? null,
    userName: emptyToNull(w.userName),
    expiresAt,
  }
}

export function toEnrollment(w: WireDia): Enrollment {
  return {
    id: asEnrollmentId(w.id ?? 0),
    // Never fall back to the numeric id: the QR contract needs the uuid.
    uuid: w.uuid ? asEnrollmentUuid(w.uuid) : null,
    yearCode: emptyToNull(w.anneeAcademiqueCode),
    level: text(w.niveauLibelleLongLt, w.niveauLibelleLongAr),
    offer: {
      id:
        w.ouvertureOffreFormationId === undefined || w.ouvertureOffreFormationId === null
          ? null
          : asOfferId(w.ouvertureOffreFormationId),
      levelId: w.niveauId === undefined || w.niveauId === null ? null : asLevelId(w.niveauId),
    },
    program: {
      domain: text(w.ofLlDomaine, w.ofLlDomaineArabe),
      field: text(w.ofLlFiliere, w.ofLlFiliereArabe),
      speciality:
        w.ofLlSpecialite || w.ofLlSpecialiteArabe
          ? text(w.ofLlSpecialite, w.ofLlSpecialiteArabe)
          : null,
    },
    institution: text(w.llEtablissementLatin, w.llEtablissementArabe),
    establishmentId: typeof w.etablissementId === 'number' ? w.etablissementId : null,
    registrationNumber: emptyToNull(w.numeroInscription),
  }
}

/** A payload that is not an array is no enrollment at all, never one invented row. */
export function toEnrollments(rows: readonly WireDia[] | null | undefined): Enrollment[] {
  if (!Array.isArray(rows)) return []
  return rows.filter(isRecord).map((row) => toEnrollment(row))
}

/** Group and section arrive as French upstream labels with no Arabic pair; each is its own key. */
export function toGroups(rows: readonly Wire['Group'][] | null | undefined): Group[] {
  if (!Array.isArray(rows)) return []
  return rows.filter(isRecord).map((w) => ({
    id: typeof w.id === 'number' ? w.id : null,
    name: emptyToNull(w.nomGroupePedagogique),
    section: emptyToNull(w.nomSection),
    period: emptyToNull(w.periodeLibelleLongLt),
  }))
}

export const toAcademicYear = (w: Partial<Wire['AcademicYear']>): AcademicYear => ({
  id: w.id === undefined || w.id === null ? null : asAcademicYearId(w.id),
  code: emptyToNull(w.code),
})

export function toAnnualReport(
  rows: readonly WireAnnualReport[] | null | undefined,
): AnnualReport | null {
  const w = single(rows)
  if (!isRecord(w)) return null
  return {
    average: w.moyenne ?? null,
    creditsEarned: w.creditAcquis ?? null,
    decision: text(w.typeDecisionLibelleFr, w.typeDecisionLibelleAr),
  }
}

const periodLabel = (
  periods: readonly Period[] | null | undefined,
  idPeriod: number | undefined,
): LocalizedText | null => {
  if (idPeriod === undefined || !periods) return null
  const period = periods.find((candidate) => candidate?.id === idPeriod)
  return period ? period.label : null
}

export function toExamGrade(
  w: WireNoteExamen,
  periods: readonly Period[] | null | undefined,
): ExamGrade {
  return {
    moduleId: asModuleId(w.rattachementMcId ?? 0),
    module: text(w.mcLibelleFr, w.mcLibelleAr),
    period: periodLabel(periods, w.idPeriode),
    score: w.noteExamen ?? null,
    coefficient: w.rattachementMcCoefficient ?? null,
    appeal: {
      allowed: w.autorisationDemandeRecours ?? false,
      requested: w.recoursDemande ?? false,
      granted: w.recoursAccorde ?? false,
      opens: emptyToNull(w.dateDebutDepotRecours),
      closes: emptyToNull(w.dateLimiteDepotRecours),
    },
  }
}

export function toCcGrade(w: WireNoteCc): CcGrade {
  return {
    module: text(w.rattachementMcMcLibelleFr, w.rattachementMcMcLibelleAr),
    period: text(w.llPeriode, w.llPeriodeAr),
    score: w.note ?? null,
    absent: w.absent ?? false,
    observation: emptyToNull(w.observation),
    appeal: {
      allowed: w.autorisationDemandeRecours ?? false,
      requested: w.recoursDemande ?? false,
      granted: w.recoursAccorde ?? false,
    },
  }
}

/** A period list is never invented: a missing or non-array payload is no period. */
export function toPeriods(rows: readonly WirePeriod[] | null | undefined): Period[] {
  if (!Array.isArray(rows)) return []
  return rows.filter(isRecord).map((w) => ({
    id: typeof w.id === 'number' ? w.id : null,
    rank: typeof w.rang === 'number' ? w.rang : null,
    label: text(w.libelleLongLt, w.libelleLongAr),
  }))
}

/** Grade lists keep the same empty rule as every other array read: a non-array is no rows. */
export function toExamGrades(
  rows: readonly WireNoteExamen[] | null | undefined,
  periods: readonly Period[] | null | undefined,
): ExamGrade[] {
  if (!Array.isArray(rows)) return []
  return rows.filter(isRecord).map((row) => toExamGrade(row, periods))
}

export function toCcGrades(rows: readonly WireNoteCc[] | null | undefined): CcGrade[] {
  if (!Array.isArray(rows)) return []
  return rows.filter(isRecord).map((row) => toCcGrade(row))
}

// The wire allows string | boolean | null per level. The domain does not leak that choice:
// one status, one optional reason.
const DISCHARGE_LEVELS = [
  ['department', 'sit_dep'],
  ['faculty', 'sit_bf'],
  ['library', 'sit_bc'],
  ['residence', 'sit_ru'],
  ['scholarship', 'sit_brs'],
] as const

const dischargeLevel = (value: unknown, reason: unknown): DischargeLevel => {
  let status: DischargeStatus = 'unknown'
  if (value === true || (typeof value === 'string' && value.length > 0)) status = 'cleared'
  else if (value === false) status = 'blocked'
  return {
    status,
    rejectionReason: typeof reason === 'string' && reason.length > 0 ? reason : null,
  }
}

export function toDischarge(rows: readonly WireDischarge[] | null | undefined): Discharge | null {
  const w = single(rows)
  if (!w) return null
  const levels = Object.fromEntries(
    DISCHARGE_LEVELS.map(([name, key]) => [
      name,
      dischargeLevel(w[key], w[`${key}_motif_rejet` as keyof WireDischarge]),
    ]),
  ) as Record<(typeof DISCHARGE_LEVELS)[number][0], DischargeLevel>
  return levels as Discharge
}

/** A clock time as `HH:MM`; anything MESRS wrote differently is kept exactly as sent. */
const clock = (value: unknown): string | null => {
  const sent = emptyToNull(value)
  if (sent === null) return null
  const match = /^(\d{1,2}):(\d{2})/.exec(sent)
  return match === null ? sent : `${(match[1] as string).padStart(2, '0')}:${match[2] as string}`
}

/** Upstream numbers the day 0 = Sunday. A number outside the week cannot be placed on it. */
const weekday = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 6 ? value : null

/** The timetable is a list of sessions; a payload that is not a list carries none. */
export function toTimetable(
  rows: readonly WireSubjectSchedule[] | null | undefined,
): TimetableSession[] {
  if (!Array.isArray(rows)) return []
  return rows.filter(isRecord).map((w) => ({
    id: typeof w.id === 'number' ? w.id : null,
    day: weekday(w.day),
    startsAt: clock(w.hourlyRangeStart),
    endsAt: clock(w.hourlyRangeEnd),
    room: emptyToNull(w.locationDesignation),
    apCode: emptyToNull(w.apCode),
    module: text(w.mcLibelleFr, w.mcLibelleAr),
    period:
      w.periodeLibelleFr || w.periodeLibelleAr
        ? text(w.periodeLibelleFr, w.periodeLibelleAr)
        : null,
  }))
}

/** The exam schedule is a list of sittings; the date is formatted where it is shown. */
export function toExamSchedule(rows: readonly WireExam[] | null | undefined): ExamScheduleEntry[] {
  if (!Array.isArray(rows)) return []
  return rows.filter(isRecord).map((w) => ({
    date: emptyToNull(w.dateExamen),
    startsAt: clock(w.heureDebut),
    durationMinutes: typeof w.duree === 'number' ? w.duree : null,
    room: emptyToNull(w.libelleSalle),
    module: text(w.mcLibelleFr, w.mcLibelleAr),
    period: w.libellePeriode || w.libellePeriodeAr ? text(w.libellePeriode, w.libellePeriodeAr) : null,
  }))
}

/** Whether a text pair says anything in either language. */
const hasText = (pair: LocalizedText): boolean => pair.fr !== null || pair.ar !== null

/**
 * A payload that is not an array is no announcement at all, never one invented banner. A banner
 * with no words in French or Arabic is dropped: neither client draws a banner's image on its own,
 * so it would be an empty block.
 */
export function toAnnouncements(
  rows: readonly WireBanner[] | null | undefined,
): Announcement[] {
  if (!Array.isArray(rows)) return []
  return rows.filter(isRecord).flatMap((w) => {
    const title = text(w.titleFr, w.titleAr)
    const description = text(w.descriptionFr, w.descriptionAr)
    if (!hasText(title) && !hasText(description)) return []
    return [
      {
        id: typeof w.id === 'number' ? w.id : null,
        title,
        description: hasText(description) ? description : null,
        url: emptyToNull(w.url),
        image: emptyToNull(w.image),
      },
    ]
  })
}

const numberOrNull = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

const hasAny = (value: Record<string, unknown>, keys: readonly string[]): boolean =>
  keys.some((key) => key in value)

const PERIOD_KEYS = [
  'periodeLibelleFr',
  'periodeLibelleAr',
  'moyenneSemestre',
  'creditAcquis',
  'bilanUes',
] as const
const UNIT_KEYS = ['ueLibelleFr', 'ueLibelleAr', 'moyenne', 'credit', 'bilanMcs'] as const
const MODULE_KEYS = ['mcLibelleFr', 'mcLibelleAr', 'coefficient', 'moyenneGenerale'] as const

const toReportModule = (w: Record<string, unknown>): ReportModule => ({
  module: text(w.mcLibelleFr, w.mcLibelleAr),
  coefficient: numberOrNull(w.coefficient),
  average: numberOrNull(w.moyenneGenerale),
  credits: numberOrNull(w.creditObtenu),
})

const toReportModules = (rows: unknown): ReportModule[] => {
  if (!Array.isArray(rows)) return []
  return rows
    .filter(isRecord)
    .filter((row) => hasAny(row, MODULE_KEYS))
    .map(toReportModule)
}

const toReportUnit = (w: Record<string, unknown>): ReportUnit => ({
  unit: text(w.ueLibelleFr, w.ueLibelleAr),
  nature: text(w.ueNatureLcFr, w.ueNatureLcAr),
  average: numberOrNull(w.moyenne),
  credits: numberOrNull(w.credit),
  creditsEarned: numberOrNull(w.creditAcquis),
  modules: toReportModules(w.bilanMcs),
})

const toReportUnits = (rows: unknown): ReportUnit[] => {
  if (!Array.isArray(rows)) return []
  return rows
    .filter(isRecord)
    .filter((row) => hasAny(row, UNIT_KEYS))
    .map(toReportUnit)
}

/**
 * `/periode/bilans` is the one captured multi-row academic payload of this group. A row whose
 * declared keys are all absent is dropped rather than rendered as a blank period.
 */
export function toPeriodReports(rows: unknown): PeriodReport[] {
  if (!Array.isArray(rows)) return []
  return rows
    .filter(isRecord)
    .filter((row) => hasAny(row, PERIOD_KEYS))
    .map((w) => ({
      period: text(w.periodeLibelleFr, w.periodeLibelleAr),
      level: text(w.niveauLibelleLongLt, w.niveauLibelleLongAr),
      average: numberOrNull(w.moyenneSemestre),
      creditsEarned: numberOrNull(w.creditAcquis),
      units: toReportUnits(w.bilanUes),
    }))
}

const TRANSPORT_KEYS = [
  'id',
  'dateDemandeTransport',
  'dateExpirationCardSetram',
  'qrCodeCardSetram',
  'transportPayed',
] as const

/**
 * No transport request is `null`, and an object that names none of the declared fields is an
 * unknown payload: both are no request. `transportPayed` stays `null` unless it is a boolean.
 */
export function toTransportRequest(value: unknown): TransportRequest | null {
  if (!isRecord(value) || !hasAny(value, TRANSPORT_KEYS)) return null
  return {
    id: typeof value.id === 'number' ? value.id : null,
    requestedAt: emptyToNull(value.dateDemandeTransport),
    cardExpiresAt: emptyToNull(value.dateExpirationCardSetram),
    qrCode: emptyToNull(value.qrCodeCardSetram),
    paid: typeof value.transportPayed === 'boolean' ? value.transportPayed : null,
  }
}

const SETRAM_KEYS = ['qrCodeCardSetram', 'dateExpirationCardSetram'] as const

/** The card's shape is inferred from the transport request; nothing outside those two fields. */
export function toSetramCard(value: unknown): SetramCard | null {
  if (!isRecord(value) || !hasAny(value, SETRAM_KEYS)) return null
  return {
    qrCode: emptyToNull(value.qrCodeCardSetram),
    expiresAt: emptyToNull(value.dateExpirationCardSetram),
  }
}

const ACCOMMODATION_KEYS = [
  'anneeAcademiqueLibelleFr',
  'llPrestataire',
  'llResidence',
  'pavillonAffecte',
] as const

/** A row that names none of the declared fields is dropped, never shown as an empty record. */
export function toAccommodations(rows: unknown): Accommodation[] {
  if (!Array.isArray(rows)) return []
  return rows
    .filter(isRecord)
    .filter((row) => hasAny(row, ACCOMMODATION_KEYS))
    .map((w) => ({
      year: emptyToNull(w.anneeAcademiqueLibelleFr),
      provider: emptyToNull(w.llPrestataire),
      residence: emptyToNull(w.llResidence),
      pavilion: emptyToNull(w.pavillonAffecte),
    }))
}

/** Rows whose fields were never captured: presence is all the screen may know. */
export function toUncapturedRows(value: unknown): UncapturedRows | null {
  if (!Array.isArray(value)) return null
  const rows = value.filter(isRecord)
  return rows.length === 0 ? null : rows
}

/** An object whose fields were never captured: an empty object is no payload. */
export function toUncapturedPayload(value: unknown): UncapturedPayload | null {
  return isRecord(value) && Object.keys(value).length > 0 ? value : null
}

/** `/wilayaInscription/{diaId}` answers a bare JSON string; anything else is no wilaya. */
export const toRegistrationWilaya = (value: unknown): string | null =>
  typeof value === 'string' ? emptyToNull(value) : null
