import type { Locale } from '@progres/i18n'

/**
 * The web app's route tree: one canonical slug per screen (inventory, ADR 0006). A page or a
 * link names a screen and lets `href` build the path, so a slug is written here and nowhere else.
 * `docs/specs/routes.md` records which ticket owns each page and which are still owed.
 */
export const SCREEN_SLUGS = {
  home: '',
  signIn: 'connexion',
  terms: 'cgu',
  profile: 'profil',
  twoFactor: 'deux-facteurs',
  timetable: 'emploi-du-temps',
  examSchedule: 'planning-examens',
  notes: 'notes',
  gradeDetail: 'notes-detail',
  transcript: 'releve',
  situation: 'situation-administrative',
  discharge: 'quitus',
  enrollments: 'inscriptions',
  transport: 'transport',
  accommodation: 'hebergement',
  cards: 'cartes',
} as const

/** A screen's name in the table: what a page or a link asks `href` for. */
export type ScreenName = keyof typeof SCREEN_SLUGS

/** The query parameter that names a module on the grade-detail route. */
export const MODULE_QUERY_KEY = 'module'

/** The screens whose URL carries a query parameter; every other screen's path is its slug alone. */
interface ScreenParams {
  readonly gradeDetail: { readonly [MODULE_QUERY_KEY]: string }
}

type HrefArgs<S extends ScreenName> = S extends keyof ScreenParams
  ? readonly [params: ScreenParams[S]]
  : readonly []

/**
 * One screen's URL in one locale: `/{locale}/{slug}`, `/{locale}/` for Accueil, and a screen's
 * parameters in the query string (`/{locale}/notes-detail?module={moduleId}`). Every route is a
 * static page, so no host needs a rewrite.
 */
export function href<S extends ScreenName>(locale: Locale, screen: S, ...args: HrefArgs<S>): string {
  const [params] = args as readonly [Readonly<Record<string, string>>?]
  const path = `/${locale}/${SCREEN_SLUGS[screen]}`
  const query = new URLSearchParams(params).toString()
  return query === '' ? path : `${path}?${query}`
}
