import { guideColours, guideRadii, guideSpacing, guideType, printedCardInk } from '@progres/guide-map'
import { StyleSheet, useColorScheme } from 'react-native'

export const useGuideMode = () => (useColorScheme() === 'dark' ? 'dark' : 'light')
export const useGuideColours = () => guideColours[useGuideMode()]

type NativeStyles = Parameters<typeof StyleSheet.create>[0]

export type GuideMode = 'light' | 'dark'

export function themedStyles<T extends NativeStyles>(
  create: (colours: (typeof guideColours)[GuideMode], mode: GuideMode) => T & NativeStyles,
) {
  const styles = {
    light: StyleSheet.create(create(guideColours.light, 'light')),
    dark: StyleSheet.create(create(guideColours.dark, 'dark')),
  }
  return function useStyles() {
    return styles[useGuideMode()]
  }
}

/** Match the web's sRGB colour mix before painting the row, so icons and text stay opaque. */
export function wash(surface: string, accent: string, percent: number): string {
  const channels = [1, 3, 5].map((index) => {
    const base = Number.parseInt(surface.slice(index, index + 2), 16)
    const tint = Number.parseInt(accent.slice(index, index + 2), 16)
    return Math.round(base + ((tint - base) * percent) / 100)
  })
  return `rgb(${channels.join(', ')})`
}

export type GuideFontWeight = 500 | 600 | 700 | 800

const fontFaceNames = { 500: 'Medium', 600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold' } as const

export function guideFontFamily(script: keyof typeof guideType.fonts, weight: GuideFontWeight) {
  return `${guideType.fonts[script].replaceAll(' ', '')}-${fontFaceNames[weight]}`
}

/** The physical student card is 1.59:1. */
export const cardAspectRatio = 1.59

/**
 * The printed MESRS card, the Student card and the Transport card, on the official layout the web
 * prints (`printCardCss`). Positions are fractions of the card's width (`x`) or height (`y`), the
 * web's percentages; type sizes are fractions of the width, the web's `cqw`, with a 9px floor.
 * The geometry is physical, as on the paper card: logo and photo on the right, QR on the left.
 */
export const studentCard = {
  aspectRatio: cardAspectRatio,
  radius: guideRadii.card,
  /** The object's own lift, green rather than black, plus its 1px ring. */
  shadow: '0 24px 44px -18px rgba(7, 63, 37, 0.55), 0 0 0 1px rgba(0, 0, 0, 0.1)',
  ground: printedCardInk.ground,
  ink: printedCardInk.ink,
  muted: printedCardInk.muted,
  photoGround: '#e7e5e4',
  photoRadius: 6,
  photoShadow: '0 4px 6px rgba(0, 0, 0, 0.15), 0 0 0 1px rgba(0, 0, 0, 0.1)',
  qrGround: guideColours.light.surface,
  /** The white mount behind the QR. */
  qrMountRadius: 2,
  /** No text on the card is set below this. */
  minText: 9,
  head: { top: 0.034, inset: 0.2, size: 0.022 },
  logo: { top: 0.03, right: 0.035, width: 0.16 },
  title: { top: 0.155, inset: 0.2, size: 0.045, min: 14 },
  photo: { top: 0.3, right: 0.035, width: 0.2, aspectRatio: 3 / 4 },
  qr: { top: 0.3, left: 0.045, width: 0.165, padding: 0.008 },
  fields: { top: 0.3, right: 0.25, left: 0.215, size: 0.023, rowGap: 0.016, columnGap: 0.018, latinGap: 0.012 },
  foot: { bottom: 0.032, inset: 0.04, size: 0.0255, min: 9.5, gap: 0.04, yearGap: 0.012, tracking: 0.08 },
} as const

export const radius = {
  ...guideRadii,
  panel: guideRadii.sheetPhone,
  control: guideRadii.capsule,
  pill: guideRadii.capsule,
} as const

export const space = {
  ...guideSpacing,
  tap: 44,
} as const

function textStyle({
  size,
  weight,
  lineHeight,
  tracking,
}: {
  size: number
  weight: GuideFontWeight
  lineHeight?: number
  tracking?: number
}) {
  return {
    fontSize: size,
    fontWeight: `${weight}` as const,
    ...(lineHeight === undefined ? {} : { lineHeight: Math.ceil(size * lineHeight) }),
    ...(tracking === undefined ? {} : { letterSpacing: size * tracking }),
  }
}

export const type = {
  display: textStyle({ ...guideType.display, size: guideType.display.size.min, lineHeight: 1.05 }),
  countdown: textStyle({ ...guideType.countdown, size: guideType.countdown.size.min, lineHeight: 1.05 }),
  average: textStyle({ ...guideType.average, size: guideType.average.size.min, lineHeight: 1.05 }),
  title: textStyle({ ...guideType.blockTitle, size: guideType.blockTitle.size.min }),
  /** A display fact written as a sentence on the field: the block title at its largest, set looser. */
  sentence: textStyle({ ...guideType.blockTitle, size: guideType.blockTitle.size.max, lineHeight: 1.25 }),
  heading: textStyle(guideType.name),
  section: textStyle(guideType.section),
  time: textStyle(guideType.time),
  subheading: textStyle(guideType.lead),
  body: textStyle(guideType.body),
  small: textStyle(guideType.meta),
  label: textStyle(guideType.label),
  control: textStyle(guideType.control),
} as const

/** The native coastline image overlaps this rounded edge. */
export const guideFieldCorners = {
  borderBottomLeftRadius: radius.sheetPhone,
  borderBottomRightRadius: radius.sheetPhone,
} as const
