import { DEFAULT_LOCALE, messages, type Locale } from '@progres/i18n'

/** The three destinations, in the order the shell shows them on both platforms. */
export const TAB_ROUTES = ['home', 'cards', 'profile'] as const

export type TabRoute = (typeof TAB_ROUTES)[number]

/** The tab navigator is one route of the root stack; pushed screens open above it. */
export const ROOT_ROUTE = 'destinations' as const

/** Sign-in has no tab; it is the root stack's only screen while signed out. */
export const SIGN_IN_ROUTE = 'signIn' as const

/** Mes inscriptions is pushed above the tabs and returns to the tab it came from (#51). */
export const ENROLLMENTS_ROUTE = 'enrollments' as const

/**
 * The administrative and service screens (#50). Each one is pushed on the root stack above the
 * tabs, so it covers the tab bar and returns to the tab it was opened from (ADR 0006).
 */
export const SCREEN_ROUTES = [
  'releve',
  'situation',
  'quitus',
  'transport',
  'hebergement',
] as const

export type ScreenRoute = (typeof SCREEN_ROUTES)[number]

/**
 * The academic screens (#49), pushed over the tabs. They are routes of the root stack, never
 * tabs: the tab navigator stays mounted underneath, so a back returns to the tab the screen was
 * opened from.
 */
export const ACADEMIC_ROUTES = [
  'timetable',
  'examSchedule',
  'notes',
  'gradeDetail',
  'appeal',
] as const

export type AcademicRoute = (typeof ACADEMIC_ROUTES)[number]

/**
 * Each academic screen's parent: what a back action returns to. A grade detail is only ever
 * opened from the notes list, and an appeal only from the grade detail it contests.
 */
export const ACADEMIC_PARENT: Record<AcademicRoute, AcademicRoute | typeof ROOT_ROUTE> = {
  timetable: ROOT_ROUTE,
  examSchedule: ROOT_ROUTE,
  notes: ROOT_ROUTE,
  gradeDetail: 'notes',
  appeal: 'gradeDetail',
}

export const academicParent = (
  route: AcademicRoute,
): AcademicRoute | typeof ROOT_ROUTE => ACADEMIC_PARENT[route]

/**
 * Every destination a screen can name: the tabs, the pushed screens and the academic screens.
 * Two-factor authentication has no screen yet, so it is named but not built.
 */
export const MOBILE_ROUTES = [
  ...TAB_ROUTES,
  ENROLLMENTS_ROUTE,
  ...SCREEN_ROUTES,
  ...ACADEMIC_ROUTES,
  'twoFactor',
] as const

export type MobileRoute = (typeof MOBILE_ROUTES)[number]

/** The routes this app can open today. */
export const BUILT_ROUTES = [
  ...TAB_ROUTES,
  ENROLLMENTS_ROUTE,
  ...SCREEN_ROUTES,
  ...ACADEMIC_ROUTES,
] as const

export type BuiltRoute = (typeof BUILT_ROUTES)[number]

export const isBuiltRoute = (route: MobileRoute): route is BuiltRoute =>
  (BUILT_ROUTES as readonly string[]).includes(route)

export function tabTitle(route: TabRoute, locale: Locale = DEFAULT_LOCALE): string {
  return messages[locale].destinations[route]
}

/** The administrative screens' own titles, from the catalogue keys the web screens read. */
export function screenTitle(route: ScreenRoute, locale: Locale = DEFAULT_LOCALE): string {
  const copy = messages[locale]
  return route === 'quitus' ? copy.discharge.title : copy[route].title
}

/** Every academic title is the catalogue's, in the student's language. */
export function academicTitle(route: AcademicRoute, locale: Locale = DEFAULT_LOCALE): string {
  const copy = messages[locale]
  switch (route) {
    case 'timetable':
      return copy.timetable.title
    case 'examSchedule':
      return copy.examSchedule.title
    case 'notes':
      return copy.notes.title
    case 'gradeDetail':
      return copy.gradeDetail.title
    case 'appeal':
      return copy.gradeDetail.appealTitle
  }
}

/** The route parameters a pushed screen takes: only a grade detail and an appeal name a module. */
export interface AcademicParams {
  readonly moduleId?: string
}

export function academicParams(
  route: AcademicRoute,
  moduleId?: string,
): AcademicParams | undefined {
  if (route !== 'gradeDetail' && route !== 'appeal') return undefined
  return moduleId === undefined ? {} : { moduleId }
}
