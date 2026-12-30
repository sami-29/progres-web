import { direction, type Locale } from '@progres/i18n'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Text } from './Text'
import { radius, space, themedStyles, type } from '../theme'

export interface SectionProps {
  readonly locale: Locale
  readonly title: string
  readonly children?: ReactNode
}

/** One titled block of a screen: a section header and its rows. */
export function Section({ locale, title, children }: SectionProps) {
  const styles = useStyles()
  return (
    <View style={styles.section} testID={`section:${title}`}>
      <Text
        accessibilityRole="header"
        style={[styles.sectionTitle, { writingDirection: direction(locale) }]}
      >
        {title}
      </Text>
      {children}
    </View>
  )
}

export interface FieldProps {
  readonly locale: Locale
  readonly label: string
  readonly value: string
  /** Latin identifiers (a QR payload, a wilaya code) keep their own direction inside Arabic. */
  readonly latin?: boolean
  /** The first row of a sheet carries no rule above it. */
  readonly first?: boolean
}

/** One label and its value. A value MESRS did not send is named by the screen, never blank. */
export function Field({ locale, label, value, latin = false, first = false }: FieldProps) {
  const styles = useStyles()
  return (
    <View style={[styles.field, first ? null : styles.ruled]}>
      <Text style={[styles.label, { writingDirection: direction(locale) }]}>{label}</Text>
      <Text
        style={[
          styles.value,
          { writingDirection: latin ? 'ltr' : direction(locale) },
          // RN has no logical text align: the value sits on the far side of its own direction.
          { textAlign: direction(locale) === 'rtl' ? 'left' : 'right' },
          latin ? styles.latin : null,
        ]}
      >
        {value}
      </Text>
    </View>
  )
}

export interface CardProps {
  readonly children?: ReactNode
}

/** The sheet a record is drawn on. */
export function Card({ children }: CardProps) {
  const styles = useStyles()
  return <View style={styles.card}>{children}</View>
}

export interface RowActionProps {
  readonly label: string
  readonly onPress: () => void
  readonly testID?: string
}

/** The one action a gate or a retry offers: never a disabled control without a reason. */
export function RowAction({ label, onPress, testID }: RowActionProps) {
  const styles = useStyles()
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={styles.action}
      {...(testID === undefined ? {} : { testID })}
    >
      <Text style={styles.actionLabel}>{label}</Text>
    </Pressable>
  )
}

const useStyles = themedStyles((colours) => ({
  section: {
    gap: space.xs,
  },
  sectionTitle: {
    ...type.section,
    color: colours.ink,
  },
  field: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space.sm,
    justifyContent: 'space-between',
    minHeight: 52,
    paddingVertical: space.xs,
  },
  ruled: {
    borderTopColor: colours.rule,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  label: {
    ...type.label,
    color: colours.secondary,
    flexShrink: 1,
  },
  value: {
    ...type.body,
    color: colours.ink,
    flexShrink: 1,
    fontWeight: '800',
  },
  latin: {
    fontVariant: ['tabular-nums'],
  },
  card: {
    backgroundColor: colours.surface,
    borderRadius: radius.sheetPhone,
    gap: space.xs,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  action: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: colours.action,
    borderRadius: radius.control,
    justifyContent: 'center',
    minHeight: space.tap,
    paddingHorizontal: space.lg,
  },
  actionLabel: {
    ...type.control,
    color: colours['on-action'],
  },
}))
