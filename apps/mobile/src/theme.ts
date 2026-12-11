/**
 * The phone's half of the one visual vocabulary. It reads `components/theme.ts` — the tokens
 * #48/#50 already ship on the phone, themselves lifted from the settled comps — so no screen
 * invents a second palette. Only the names the four #51 screens use are added here.
 */
import { COLORS, RADIUS, SPACING } from './components/theme'

export const colours = {
  ...COLORS,
  white: COLORS.surface,
  /** The comps' cream banner and card ground (web `styles/theme.ts`). */
  cream: '#F1E4CF',
  /** The web student card's ring, reused for the fiche borders. */
  ring: 'rgba(11, 93, 54, 0.15)',
  header: COLORS.green,
  /** White veils over the green header (DESIGN.md, "Accents and veils"). */
  onHeader: {
    badge: 'rgba(255, 255, 255, 0.16)',
    chip: 'rgba(255, 255, 255, 0.12)',
    chipRing: 'rgba(255, 255, 255, 0.6)',
    muted: 'rgba(255, 255, 255, 0.8)',
  },
} as const

/** The physical student card is 1.59:1. */
export const cardAspectRatio = 1.59

/**
 * The student card's print, taken from comp candidate A (`StudentCard.astro`) and the web card's
 * `studentCardCss`. Positions are fractions of the card's width (`x`) or height (`y`), the comp's
 * percentages; type sizes are fractions of the width, the comp's `cqw`. The geometry is physical:
 * crest top-left, QR left, photo right.
 */
export const studentCard = {
  aspectRatio: cardAspectRatio,
  /** `1.1rem`, the radius of every card-shaped object. */
  radius: 17.6,
  /** The object's own lift, green rather than black, plus its 1px ring. */
  shadow: '0 24px 44px -18px rgba(7, 63, 37, 0.55), 0 0 0 1px rgba(0, 0, 0, 0.1)',
  ink: '#1c1917',
  muted: '#57534e',
  photoGround: '#e7e5e4',
  photoRadius: 6,
  photoShadow: '0 4px 6px rgba(0, 0, 0, 0.15), 0 0 0 1px rgba(0, 0, 0, 0.1)',
  qrGround: COLORS.surface,
  /** The white mount behind the QR: 4px (DESIGN.md). The quiet zone's own 2px is never drawn on the phone. */
  qrMountRadius: 4,
  crest: { top: 0.04, left: 0.03, width: 0.16, aspectRatio: 2394 / 2049 },
  photo: { top: 0.29, right: 0.04, width: 0.21, height: 0.42 },
  qr: { top: 0.29, left: 0.04, width: 0.17, padding: 0.01 },
  fields: { top: 0.28, left: 0.25, right: 0.27, gap: 0.016, valueTop: 0.004, pairGap: 0.02 },
  matricule: { bottom: 0.04, left: 0.04, tracking: 0.12 },
  type: { label: 0.02, value: 0.025, latin: 0.021, single: 0.021, matricule: 0.023, noQr: 0.018 },
  /** The web foil at rest (`--fx`/`--fy` 50): two sweeps multiplied over the card. */
  foil: {
    image:
      'linear-gradient(115deg, transparent 40%, rgba(214, 160, 70, 0.6) 46%, rgba(236, 110, 160, 0.5) 50%, rgba(70, 190, 215, 0.55) 54%, transparent 60%), ' +
      'linear-gradient(60deg, rgba(236, 110, 160, 0), rgba(70, 190, 150, 0.35) 30%, rgba(214, 160, 70, 0.4) 60%, rgba(90, 150, 230, 0))',
    size: '260% 260%, 220% 220%',
    position: '50% 50%, -30% 50%',
    opacity: 0.6,
  },
} as const

export const radius = {
  card: RADIUS.card,
  panel: RADIUS.card,
  control: RADIUS.control,
  pill: 999,
} as const

export const space = {
  xs: SPACING.tight,
  sm: SPACING.small,
  md: SPACING.medium,
  lg: SPACING.large,
  xl: SPACING.section,
  xxl: 32,
} as const

export const type = {
  title: { fontSize: 28, fontWeight: '800' as const, letterSpacing: -0.4 },
  heading: { fontSize: 20, fontWeight: '800' as const },
  subheading: { fontSize: 16, fontWeight: '700' as const },
  body: { fontSize: 15, lineHeight: 22 },
  small: { fontSize: 13, lineHeight: 18 },
  label: { fontSize: 11, fontWeight: '700' as const, letterSpacing: 0.6 },
} as const
