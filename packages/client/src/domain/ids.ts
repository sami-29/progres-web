/**
 * Four upstream key spaces are all called "id". Branding them keeps an enrollment id
 * from being passed where a student uuid is expected.
 */
declare const brand: unique symbol
type Brand<T, B extends string> = T & {readonly [brand]: B}

export type StudentUuid = Brand<string, 'StudentUuid'>
export type EnrollmentId = Brand<number, 'EnrollmentId'>
export type EnrollmentUuid = Brand<string, 'EnrollmentUuid'>
export type AcademicYearId = Brand<number, 'AcademicYearId'>
export type LevelId = Brand<number, 'LevelId'>
export type OfferId = Brand<number, 'OfferId'>
export type ModuleId = Brand<number, 'ModuleId'>

/** MESRS student uuids are canonical RFC 4122 strings; `asStudentUuid` alone only brands. */
const STUDENT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const isStudentUuid = (value: string): boolean => STUDENT_UUID.test(value)

export const asStudentUuid = (value: string) => value as StudentUuid
export const asEnrollmentId = (value: number) => value as EnrollmentId
export const asEnrollmentUuid = (value: string) => value as EnrollmentUuid
export const asAcademicYearId = (value: number) => value as AcademicYearId
export const asLevelId = (value: number) => value as LevelId
export const asOfferId = (value: number) => value as OfferId
export const asModuleId = (value: number) => value as ModuleId
