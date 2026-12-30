import type { Locale } from '@progres/i18n'
import type { ReactElement, ReactNode } from 'react'
import {
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import { StateEmpty, StateError } from './ScreenStates'
import { Text } from './Text'
import type { ScreenChrome } from '../screens/chrome'
import { radius, space, themedStyles, type, useGuideColours } from '../theme'

/** Colour roles used by shared controls and screen states. */
export interface Palette {
  readonly background: string
  readonly surface: string
  readonly text: string
  readonly muted: string
  readonly field: string
  readonly border: string
  readonly accent: string
  readonly onAccent: string
  readonly danger: string
  readonly warning: string
}

export function usePalette(): Palette {
  const colours = useGuideColours()
  return {
    background: colours.ground,
    surface: colours.surface,
    text: colours.ink,
    muted: colours.secondary,
    field: colours.locator,
    border: colours['control-border'],
    accent: colours.action,
    onAccent: colours['on-action'],
    danger: colours['error-ink'],
    warning: colours.secondary,
  }
}

/**
 * The states every screen shares: the dated banner of Cached data, an Error's plain cause with
 * its retry, a gate's reason with its one action, and what an Empty names. Nothing here renders
 * an upstream body (ADR 0006).
 */
export function Chrome({
  locale,
  chrome,
  palette,
  onRetry,
  gateAction,
  onGateAction,
  guide = false,
}: {
  readonly locale: Locale
  readonly chrome: ScreenChrome
  readonly palette: Palette
  readonly onRetry?: () => void
  readonly gateAction: string | null
  readonly onGateAction?: () => void
  readonly guide?: boolean
}) {
  const guideStyles = useGuideChromeStyles()
  return (
    <>
      {chrome.banner === null ? null : (
        <Text
          accessibilityRole="alert"
          style={[styles.banner, { backgroundColor: palette.surface, color: palette.warning }, guide && guideStyles.banner]}
        >
          {chrome.banner}
        </Text>
      )}
      {chrome.cause === null ? null : (
        <StateError
          locale={locale}
          message={chrome.cause}
          {...(chrome.retry === null || onRetry === undefined ? {} : { onRetry })}
        />
      )}
      {chrome.gate === null ? null : (
        <View style={[styles.card, { borderColor: palette.border }]}>
          <Text style={[styles.body, { color: palette.text }]}>{chrome.gate}</Text>
          {gateAction !== null && onGateAction !== undefined ? (
            <PrimaryButton label={gateAction} palette={palette} onPress={onGateAction} />
          ) : null}
        </View>
      )}
      {chrome.empty === null ? null : <StateEmpty message={chrome.empty} />}
    </>
  )
}

const useGuideChromeStyles = themedStyles((colours) => ({
  banner: { alignSelf: 'flex-start', borderRadius: radius.capsule, color: colours.ink },
}))

export function Section({
  heading,
  palette,
  children,
}: {
  readonly heading: string
  readonly palette: Palette
  readonly children?: ReactNode
}) {
  return (
    <View style={styles.stack}>
      <Text style={[styles.heading, { color: palette.text }]}>{heading}</Text>
      {children}
    </View>
  )
}

export function Body({
  children,
  palette,
  tone = 'text',
  isolate = false,
  style,
}: {
  readonly children: ReactNode
  readonly palette: Palette
  readonly tone?: 'text' | 'muted' | 'danger' | 'warning'
  readonly isolate?: boolean
  readonly style?: StyleProp<TextStyle>
}) {
  return (
    <Text
      style={[
        styles.body,
        { color: tone === 'muted' ? palette.muted : tone === 'danger' ? palette.danger : tone === 'warning' ? palette.warning : palette.text },
        isolate ? styles.ltr : null,
        style,
      ]}
    >
      {children}
    </Text>
  )
}

/** An identifier or a number MESRS sent: isolated so Arabic bidi cannot reorder it. */
export const ltrIsolate = (text: string): string => `\u2066${text}\u2069`

export function PrimaryButton({
  label,
  palette,
  onPress,
  disabled = false,
}: {
  readonly label: string
  readonly palette: Palette
  readonly onPress: () => void
  readonly disabled?: boolean
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: palette.accent, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
      ]}
    >
      <Text style={[styles.buttonLabel, { color: palette.onAccent }]}>{label}</Text>
    </Pressable>
  )
}

export function SecondaryButton({
  label,
  palette,
  onPress,
}: {
  readonly label: string
  readonly palette: Palette
  readonly onPress: () => void
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.secondary}>
      <Text style={[styles.secondaryLabel, { color: palette.muted }]}>{label}</Text>
    </Pressable>
  )
}

/** A segment or a period: the one control the Notes screen and both views use. */
export function Chip({
  label,
  accessibilityLabel,
  selected,
  palette,
  onPress,
}: {
  readonly label: string
  readonly accessibilityLabel?: string
  readonly selected: boolean
  readonly palette: Palette
  readonly onPress: () => void
}) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected }}
      onPress={onPress}
      // The chip is drawn 36 high; the slop makes it a 44 high target.
      hitSlop={4}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? palette.accent : palette.field,
          borderColor: selected ? palette.accent : palette.border,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <Text style={[styles.chipLabel, { color: selected ? palette.onAccent : palette.text }]}>
        {label}
      </Text>
    </Pressable>
  )
}

export function Row({
  children,
  palette,
  style,
}: {
  readonly children: ReactNode
  readonly palette: Palette
  readonly style?: StyleProp<ViewStyle>
}) {
  return (
    <View
      style={[
        styles.row,
        { backgroundColor: palette.surface, borderColor: palette.border },
        style,
      ]}
    >
      {children}
    </View>
  )
}

/** A list that says what it holds: `accessibilityRole` keeps each line one item. */
export function List({ children }: { readonly children: ReactNode }): ReactElement {
  return <View accessibilityRole="list">{children}</View>
}

const styles = StyleSheet.create({
  heading: type.heading,
  body: type.body,
  ltr: {
    writingDirection: 'ltr',
  },
  banner: {
    ...type.label,
    borderRadius: radius.row,
    paddingHorizontal: space.sm,
    paddingVertical: space.xs,
  },
  stack: {
    gap: space.xs,
  },
  card: {
    borderRadius: radius.panel,
    borderWidth: 1,
    gap: space.xs,
    padding: space.md,
  },
  row: {
    borderRadius: radius.row,
    borderWidth: 1,
    gap: space.xs,
    padding: space.sm,
  },
  button: {
    alignItems: 'center',
    borderRadius: radius.control,
    justifyContent: 'center',
    marginTop: 4,
    minHeight: 48,
    paddingHorizontal: space.md,
  },
  buttonLabel: type.control,
  secondary: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: space.tap,
  },
  secondaryLabel: type.control,
  chip: {
    borderRadius: radius.capsule,
    borderWidth: 1,
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: space.md,
  },
  chipLabel: type.label,
})
