import { messages } from '@progres/i18n'
import type { ReactElement, ReactNode } from 'react'
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import type { ScreenChrome } from '../screens/chrome'

/** The mobile app's one palette, matching the sign-in screen's light and dark tokens. */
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

export const LIGHT: Palette = {
  background: '#ffffff',
  surface: '#f4f7f2',
  text: '#11181c',
  muted: '#5c6670',
  field: '#f4f6f7',
  border: '#d6dde1',
  accent: '#0b5d36',
  onAccent: '#ffffff',
  danger: '#a3231b',
  warning: '#8a5a12',
}

export const DARK: Palette = {
  background: '#0f1417',
  surface: '#141c1f',
  text: '#f2f5f6',
  muted: '#a3adb4',
  field: '#1a2226',
  border: '#2c383e',
  accent: '#4ac585',
  onAccent: '#062516',
  danger: '#ff8a80',
  warning: '#f0c070',
}

export const usePalette = (): Palette => (useColorScheme() === 'dark' ? DARK : LIGHT)

export function Screen({
  title,
  chrome,
  palette,
  onRetry,
  gateAction,
  onGateAction,
  children,
}: {
  readonly title: string
  readonly chrome: ScreenChrome
  readonly palette: Palette
  readonly onRetry?: () => void
  readonly gateAction?: string | null
  readonly onGateAction?: () => void
  readonly children?: ReactNode
}) {
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.title, { color: palette.text }]}>{title}</Text>
        <Chrome
          chrome={chrome}
          palette={palette}
          {...(onRetry === undefined ? {} : { onRetry })}
          gateAction={gateAction ?? null}
          {...(onGateAction === undefined ? {} : { onGateAction })}
        />
        {children}
      </ScrollView>
    </SafeAreaView>
  )
}

/**
 * The states every screen shares: the dated banner of Cached data, an Error's plain cause with
 * its retry, a gate's reason with its one action, and what an Empty names. Nothing here renders
 * an upstream body (ADR 0006).
 */
export function Chrome({
  chrome,
  palette,
  onRetry,
  gateAction,
  onGateAction,
}: {
  readonly chrome: ScreenChrome
  readonly palette: Palette
  readonly onRetry?: () => void
  readonly gateAction: string | null
  readonly onGateAction?: () => void
}) {
  return (
    <>
      {chrome.banner === null ? null : (
        <Text
          accessibilityRole="alert"
          style={[styles.banner, { backgroundColor: palette.surface, color: palette.warning }]}
        >
          {chrome.banner}
        </Text>
      )}
      {chrome.cause === null ? null : (
        <View style={styles.stack}>
          <Text accessibilityRole="alert" style={[styles.body, { color: palette.danger }]}>
            {chrome.cause}
          </Text>
          {chrome.retry === null || onRetry === undefined ? null : (
            <PrimaryButton label={chrome.retry} palette={palette} onPress={onRetry} />
          )}
        </View>
      )}
      {chrome.gate === null ? null : (
        <View style={[styles.card, { borderColor: palette.border }]}>
          <Text style={[styles.body, { color: palette.text }]}>{chrome.gate}</Text>
          {gateAction !== null && onGateAction !== undefined ? (
            <PrimaryButton label={gateAction} palette={palette} onPress={onGateAction} />
          ) : null}
        </View>
      )}
      {chrome.empty === null ? null : (
        <Text style={[styles.body, { color: palette.muted }]}>{chrome.empty}</Text>
      )}
    </>
  )
}

/** The Loading state: a skeleton matching the layout, never a full-page spinner. */
export function Skeleton({ rows, palette }: { readonly rows: number; readonly palette: Palette }) {
  return (
    <View accessibilityLabel={messages.fr.state.loading} style={styles.stack}>
      {Array.from({ length: rows }, (_unused, index) => (
        <View
          key={index}
          style={[styles.skeleton, { backgroundColor: palette.field }]}
        />
      ))}
    </View>
  )
}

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
  selected,
  palette,
  onPress,
}: {
  readonly label: string
  readonly selected: boolean
  readonly palette: Palette
  readonly onPress: () => void
}) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      onPress={onPress}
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
  safe: {
    flex: 1,
  },
  content: {
    gap: 12,
    paddingBottom: 32,
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  heading: {
    fontSize: 17,
    fontWeight: '600',
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
  },
  ltr: {
    writingDirection: 'ltr',
  },
  banner: {
    borderRadius: 10,
    fontSize: 14,
    lineHeight: 20,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  stack: {
    gap: 8,
  },
  card: {
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
    padding: 14,
  },
  row: {
    borderRadius: 12,
    borderWidth: 1,
    gap: 4,
    padding: 12,
  },
  skeleton: {
    borderRadius: 10,
    height: 56,
  },
  button: {
    alignItems: 'center',
    borderRadius: 12,
    justifyContent: 'center',
    marginTop: 4,
    minHeight: 48,
    paddingHorizontal: 16,
  },
  buttonLabel: {
    fontSize: 16,
    fontWeight: '600',
  },
  secondary: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
  },
  secondaryLabel: {
    fontSize: 15,
  },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  chipLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
})
