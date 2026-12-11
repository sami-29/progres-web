import { direction, messages, type Locale } from '@progres/i18n'
import type { ReactNode } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import type { ScreenKind } from '../screens/academic'
import { COLORS, RADIUS, SPACING } from './theme'

export interface ScreenFrameProps {
  readonly locale: Locale
  readonly title: string
  readonly kind: ScreenKind
  /** Every state the screen declares, in the contract's order (`testID` names them). */
  readonly states: readonly ScreenKind[]
  /** The dated Cached banner; a Saved copy is dated by the shell's banner instead. */
  readonly banner: string | null
  /** The Empty, Error or Gated wording; `null` when the screen has content to show. */
  readonly message: string | null
  readonly onRetry?: () => void
  /** The year line, under the title and above the content. */
  readonly header?: ReactNode
  readonly children?: ReactNode
}

/** Arabic reads right to left; every text of a screen follows its own language. */
export const textDirection = (locale: Locale): 'rtl' | 'ltr' => direction(locale)

/**
 * The frame every pushed mobile screen shares: the title, the dated banner, and one placeholder
 * per declared state. Loading never takes the screen over and never replaces content, the Empty
 * state offers no retry, and only an Error does (inventory, "The state contract").
 */
export function ScreenFrame({
  locale,
  title,
  kind,
  states,
  banner,
  message,
  onRetry,
  header,
  children,
}: ScreenFrameProps) {
  const copy = messages[locale]
  const busy = kind === 'loading'
  const showsContent = kind === 'ready' || kind === 'cached' || kind === 'saved-copy'

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={styles.body}
      accessibilityLabel={title}
      // The declared state set travels with the screen, as the web `data-states` attribute does.
      testID={`screen:${kind}:${states.join(' ')}`}
    >
      <Text accessibilityRole="header" style={[styles.title, { writingDirection: direction(locale) }]}>
        {title}
      </Text>
      {header}

      {banner === null ? null : (
        <Text accessibilityRole="alert" style={styles.banner}>
          {banner}
        </Text>
      )}

      {busy ? (
        <View accessibilityLabel={copy.state.loading} accessibilityRole="progressbar" style={styles.skeleton}>
          <View style={styles.placeholder} />
          <View style={styles.placeholder} />
          <View style={styles.placeholder} />
        </View>
      ) : null}

      {kind === 'error' ? (
        <Text accessibilityRole="alert" style={styles.message}>
          {copy.state.error}
        </Text>
      ) : message === null ? null : (
        <Text style={styles.message}>{message}</Text>
      )}

      {kind === 'error' && onRetry !== undefined ? (
        <Pressable
          accessibilityRole="button"
          onPress={onRetry}
          style={styles.action}
          testID="screen:retry"
        >
          <Text style={styles.actionLabel}>{copy.state.retry}</Text>
        </Pressable>
      ) : null}

      {showsContent ? children : null}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  page: {
    backgroundColor: COLORS.page,
    flex: 1,
  },
  body: {
    gap: SPACING.medium,
    padding: SPACING.large,
    paddingBottom: SPACING.section,
  },
  title: {
    color: COLORS.ink,
    fontSize: 24,
    fontWeight: '700',
  },
  banner: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.gold,
    borderRadius: RADIUS.card,
    borderWidth: 1,
    color: COLORS.ink,
    fontSize: 14,
    padding: SPACING.medium,
  },
  skeleton: {
    gap: SPACING.small,
  },
  placeholder: {
    backgroundColor: COLORS.placeholder,
    borderRadius: RADIUS.card,
    height: SPACING.tap,
  },
  message: {
    color: COLORS.ink,
    fontSize: 16,
    lineHeight: 22,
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
