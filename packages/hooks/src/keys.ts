import { asStudentUuid, isStudentUuid, type StudentUuid } from '@progres/client'

/**
 * Every query key begins with this prefix, then the student's uuid (ADR 0004).
 * Web and mobile share the prefix so one cache contract serves both clients.
 */
export const QUERY_KEY_PREFIX = 'progres'

export type QueryKey = readonly [typeof QUERY_KEY_PREFIX, string, ...string[]]

/** `login` accepts any non-empty upstream uuid, so the key factory is the gate that rejects one. */
export class InvalidStudentUuidError extends Error {
  readonly value: string

  constructor(value: string) {
    super(`Not a student uuid: ${value}`)
    this.name = 'InvalidStudentUuidError'
    this.value = value
  }
}

/**
 * The uuid slot of a query that cannot run yet: no session, or no enrollment. The sentinel is
 * deliberately not a uuid, so `createStudentKeys` refuses it and no request can be built under
 * it. The isolation layer knows to ignore it when it decides whose cache this is.
 */
export const NO_STUDENT = 'no-student'

/** True for the disabled placeholder key: the prefix and the sentinel, nothing else. */
export const isNoStudentKey = (key: readonly unknown[]): boolean =>
  key[0] === QUERY_KEY_PREFIX && key[1] === NO_STUDENT

/**
 * The key of a query a screen cannot read yet (no session, no enrollment). It never matches a
 * live student's key, so `createProgresQueryOptions` keeps it disabled and nothing is fetched.
 */
export const noStudentKey = (resource: string): QueryKey => [
  QUERY_KEY_PREFIX,
  NO_STUDENT,
  resource,
]

/** Uppercase uuids arrive upstream; one canonical form keeps a case difference from splitting a key. */
export function normaliseStudentUuid(value: string): StudentUuid {
  const normalised = value.toLowerCase()
  if (!isStudentUuid(normalised)) throw new InvalidStudentUuidError(value)
  return asStudentUuid(normalised)
}

/** The year and enrollment a screen is reading; both are part of every academic key (ADR 0006). */
export interface AcademicScope {
  readonly yearCode: string | null
  readonly diaId: number
  readonly periodId?: number | null
}

const segment = (value: string | number | null | undefined): string =>
  value === null || value === undefined ? '' : String(value)

export interface StudentKeys {
  readonly uuid: StudentUuid
  /** The prefix every key below extends; use it to remove one student's cache. */
  readonly all: readonly [typeof QUERY_KEY_PREFIX, StudentUuid]
  profile(): QueryKey
  photo(): QueryKey
  /** The logo of one establishment, read through the student's own session. */
  logo(establishmentId: number): QueryKey
  enrollments(): QueryKey
  currentYear(): QueryKey
  periods(diaId: number): QueryKey
  groups(diaId: number): QueryKey
  timetable(diaId: number): QueryKey
  coefficients(diaId: number, periodId?: number | null): QueryKey
  /**
   * The Transport screen's three reads for one enrollment, in one entry both apps store and Cartes
   * reads: the transport request, the SETRAM card and the wilaya of registration (`TransportFacts`).
   */
  transportFacts(diaId: number): QueryKey
  accommodation(diaId: number): QueryKey
  discharge(): QueryKey
  situation(scope: AcademicScope): QueryKey
  announcements(): QueryKey
  absences(diaId: number): QueryKey
  exclusions(diaId: number): QueryKey
  conges(diaId: number): QueryKey
  debts(diaId: number): QueryKey
  examSchedule(scope: AcademicScope): QueryKey
  examGrades(scope: AcademicScope): QueryKey
  ccGrades(scope: AcademicScope): QueryKey
  bilan(scope: AcademicScope): QueryKey
  annualReport(scope: AcademicScope): QueryKey
}

/** The one factory every screen builds its keys with; no inline arrays elsewhere. */
export function createStudentKeys(uuid: string): StudentKeys {
  const student = normaliseStudentUuid(uuid)
  const base = [QUERY_KEY_PREFIX, student] as const
  const key = (...parts: readonly (string | number | null | undefined)[]): QueryKey => [
    ...base,
    ...parts.map(segment),
  ]
  const academic = (resource: string, scope: AcademicScope): QueryKey =>
    key(resource, scope.yearCode, scope.diaId, scope.periodId)

  return {
    uuid: student,
    all: base,
    profile: () => key('profile'),
    photo: () => key('photo'),
    logo: (establishmentId) => key('logo', establishmentId),
    enrollments: () => key('enrollments'),
    currentYear: () => key('current-year'),
    periods: (diaId) => key('periods', diaId),
    groups: (diaId) => key('groups', diaId),
    timetable: (diaId) => key('timetable', diaId),
    coefficients: (diaId, periodId) => key('coefficients', diaId, periodId),
    transportFacts: (diaId) => key('transport-facts', diaId),
    accommodation: (diaId) => key('accommodation', diaId),
    discharge: () => key('discharge'),
    situation: (scope) => academic('situation', scope),
    announcements: () => key('announcements'),
    absences: (diaId) => key('absences', diaId),
    exclusions: (diaId) => key('exclusions', diaId),
    conges: (diaId) => key('conges', diaId),
    debts: (diaId) => key('debts', diaId),
    examSchedule: (scope) => academic('exam-schedule', scope),
    examGrades: (scope) => academic('grades-exam', scope),
    ccGrades: (scope) => academic('grades-cc', scope),
    bilan: (scope) => academic('bilan', scope),
    annualReport: (scope) => academic('annual-report', scope),
  }
}
