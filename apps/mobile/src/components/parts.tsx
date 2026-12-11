import { direction, type Locale } from '@progres/i18n'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { COLORS, RADIUS, SPACING } from './theme'

export interface SectionProps {
  readonly locale: Locale
  readonly title: string
  readonly children?: ReactNode
}

/** One titled block of a screen: a section header and its rows. */
export function Section({ locale, title, children }: SectionProps) {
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
}

/** One label and its value. A value MESRS did not send is named by the screen, never blank. */
export function Field({ locale, label, value, latin = false }: FieldProps) {
  return (
    <View style={styles.field}>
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

/** The fiche card every list of records is drawn in. */
export function Card({ children }: CardProps) {
  return <View style={styles.card}>{children}</View>
}

export interface RowActionProps {
  readonly label: string
  readonly onPress: () => void
  readonly testID?: string
}

/** The one action a gate or a retry offers: never a disabled control without a reason. */
export function RowAction({ label, onPress, testID }: RowActionProps) {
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

const styles = StyleSheet.create({
  section: {
    gap: SPACING.small,
  },
  sectionTitle: {
    color: COLORS.ink,
    fontSize: 18,
    fontWeight: '600',
  },
  field: {
    alignItems: 'flex-start',
    borderBottomColor: COLORS.line,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: SPACING.small,
    justifyContent: 'space-between',
    paddingVertical: SPACING.small,
  },
  label: {
    color: COLORS.muted,
    flexShrink: 1,
    fontSize: 14,
  },
  value: {
    color: COLORS.ink,
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '500',
  },
  latin: {
    fontVariant: ['tabular-nums'],
  },
  card: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.line,
    borderRadius: RADIUS.card,
    borderWidth: StyleSheet.hairlineWidth,
    gap: SPACING.tight,
    padding: SPACING.medium,
  },
  action: {
    alignItems: 'center',
    backgroundColor: COLORS.green,
    borderRadius: RADIUS.control,
    justifyContent: 'center',
    minHeight: SPACING.tap,
    paddingHorizontal: SPACING.large,
  },
  actionLabel: {
    color: COLORS.surface,
    fontSize: 16,
    fontWeight: '600',
  },
})
