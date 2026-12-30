import { guideTints } from '@progres/guide-map'
import type { Locale } from '@progres/i18n'
import type { ReactNode } from 'react'
import { View } from 'react-native'
import type { Mark } from '../screens/mark'
import { radius, space, themedStyles, type, wash } from '../theme'
import { GuideCapsule, GuideFigure, useGuideFrameStyles } from './GuideFrame'
import { Text } from './Text'

/**
 * A mark on a sheet, with its word: a wash for one mark of a module, the solid capsule for an
 * average. `figure` overrides the bare number ("13,5 / 20"); `label` names it to a screen reader.
 */
export function MarkCapsule({
  locale,
  mark,
  figure = mark.figure,
  solid = false,
  label,
}: {
  readonly locale: Locale
  readonly mark: Mark
  readonly figure?: string
  readonly solid?: boolean
  readonly label?: string
}) {
  const guide = useGuideFrameStyles()
  const styles = useStyles()
  const ink = solid ? guide.brightInk : guide.ink
  const tone = solid
    ? guide[mark.result]
    : mark.result === 'pass'
      ? styles.passWash
      : styles.failWash
  return (
    <View
      style={[styles.mark, tone]}
      {...(label === undefined
        ? {}
        : { accessible: true, accessibilityLabel: `${label} ${figure} ${mark.word}` })}
    >
      <GuideFigure locale={locale} style={[styles.markFigure, ink]}>
        {figure}
      </GuideFigure>
      <Text style={[styles.markWord, ink]}>{mark.word}</Text>
    </View>
  )
}

/** The one ink block an average sits in: the figure and its verdict in the colour that says it. */
export function AverageBlock({
  locale,
  title,
  period = null,
  mark,
  header = false,
  children,
}: {
  readonly locale: Locale
  readonly title: string
  readonly period?: string | null
  /** Reads the title as a section header. */
  readonly header?: boolean
  readonly mark: Mark
  readonly children?: ReactNode
}) {
  const guide = useGuideFrameStyles()
  const styles = useStyles()
  return (
    <View style={styles.average}>
      <View style={guide.meta}>
        <Text {...(header ? { accessibilityRole: 'header' as const } : {})} style={styles.averageHeading}>
          {title}
        </Text>
        {period === null ? null : <Text style={styles.averageText}>{period}</Text>}
      </View>
      <View style={styles.averageDetails}>
        <GuideFigure
          locale={locale}
          style={[type.average, mark.result === 'pass' ? styles.passInk : styles.failInk]}
        >
          {mark.figure}
        </GuideFigure>
        <GuideCapsule tone={mark.result} style={styles.verdict}>
          {mark.word}
        </GuideCapsule>
        {children}
      </View>
    </View>
  )
}

const useStyles = themedStyles((colours) => ({
  mark: {
    alignItems: 'baseline',
    alignSelf: 'flex-start',
    borderRadius: radius.row,
    columnGap: 6,
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: space.sm,
    paddingVertical: 4,
  },
  passWash: { backgroundColor: wash(colours.surface, colours.land, guideTints.current) },
  failWash: { backgroundColor: wash(colours.surface, colours.coral, guideTints.fail) },
  markFigure: { ...type.control, fontWeight: '800', fontVariant: ['tabular-nums'] },
  markWord: { ...type.small, fontWeight: '700' },
  average: {
    backgroundColor: colours.bar,
    borderColor: colours.rule,
    // At night the bar is near the ground's own tone, so a rule gives the block its edge.
    borderWidth: colours.ink === colours['on-bright'] ? 0 : 1,
    borderRadius: radius.blockPhone,
    borderTopEndRadius: radius.tuck,
    gap: space.xs,
    padding: space.lg,
  },
  averageHeading: { ...type.subheading, color: colours['on-bar'] },
  averageText: { ...type.body, color: colours['on-bar'] },
  averageDetails: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  // The capsule hugs its row's start by default; beside the figure it sits on the figure's middle.
  verdict: { alignSelf: 'center' },
  passInk: { color: colours['land-bright'], fontVariant: ['tabular-nums'] },
  failInk: { color: colours.coral, fontVariant: ['tabular-nums'] },
}))
