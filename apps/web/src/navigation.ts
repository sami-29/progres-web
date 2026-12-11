import { messages, type Locale } from '@progres/i18n'
import { href, type ScreenName } from './routes'

/**
 * The web shell's four destinations, in order (ADR 0006, amended for the web; mobile keeps
 * three): a bar fixed to the bottom of a phone, the header navigation on a wide screen. Each
 * destination is named for the screen it opens.
 */
export const DESTINATIONS = ['home', 'timetable', 'notes', 'cards'] as const

export type Destination = (typeof DESTINATIONS)[number]

/**
 * Which destination a screen belongs under: its own, Notes for a grade detail, and Accueil for
 * every screen Accueil lists without a tab of its own (two-factor authentication is reached from
 * Profil, so it follows it).
 * The auth screens sit outside the shell, so they have no destination and show no navigation.
 */
const DESTINATION_OF: Readonly<Record<ScreenName, Destination | null>> = {
  home: 'home',
  signIn: null,
  terms: null,
  profile: 'home',
  twoFactor: 'home',
  timetable: 'timetable',
  examSchedule: 'home',
  notes: 'notes',
  gradeDetail: 'notes',
  transcript: 'home',
  situation: 'home',
  discharge: 'home',
  enrollments: 'home',
  transport: 'home',
  accommodation: 'home',
  cards: 'cards',
}

export const destinationOf = (screen: ScreenName): Destination | null =>
  DESTINATION_OF[screen]

/** One navigation link: where it goes, what it is called, and whether this page is the destination. */
export interface DestinationLink {
  readonly destination: Destination
  readonly label: string
  readonly href: string
  readonly current: boolean
  /** The tab bar's shorter name, when the label is too long for it; otherwise the label. */
  readonly short: string
}

/**
 * The four links in order, with the page's own destination marked. A screen outside the shell
 * (`active === null`) still gets the four links; the shell decides not to draw them.
 */
export function destinationLinks(
  locale: Locale,
  active: Destination | null,
): readonly DestinationLink[] {
  return DESTINATIONS.map((destination) => ({
    destination,
    label: messages[locale].destinations[destination],
    href: href(locale, destination),
    current: destination === active,
    short:
      destination === 'timetable'
        ? messages[locale].destinations.timetableShort
        : messages[locale].destinations[destination],
  }))
}
