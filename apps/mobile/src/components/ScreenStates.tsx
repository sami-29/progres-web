import { messages, type Locale } from '@progres/i18n'
import { Component, type ReactNode } from 'react'
import { Pressable, View } from 'react-native'
import { radius, space, themedStyles, type } from '../theme'
import { Text } from './Text'

/**
 * The one loading, empty and error view every phone screen draws (spec 2026-12-09, item 11), so
 * each state looks and reads the same wherever it appears. Loading is the layout's own shape and
 * never takes the screen over; Empty offers no retry; only Error does (ADR 0006).
 */
export function StateLoading({ locale, rows = 3 }: { readonly locale: Locale; readonly rows?: number }) {
  const styles = useStyles()
  return (
    <View
      accessibilityLabel={messages[locale].state.loading}
      accessibilityRole="progressbar"
      style={styles.loading}
      testID="state:loading"
    >
      {Array.from({ length: rows }, (_unused, index) => (
        <View key={index} style={styles.placeholder} />
      ))}
    </View>
  )
}

/** What the screen has nothing of, in the screen's own words; at most one way onward. */
export function StateEmpty({
  message,
  action,
  onAction,
}: {
  readonly message: string
  readonly action?: string | null
  readonly onAction?: () => void
}) {
  const styles = useStyles()
  return (
    <View style={styles.empty} testID="state:empty">
      <Text style={styles.emptyText}>{message}</Text>
      {action == null || onAction === undefined ? null : (
        <Pressable accessibilityRole="button" onPress={onAction} style={styles.action}>
          <Text style={styles.actionLabel}>{action}</Text>
        </Pressable>
      )}
    </View>
  )
}

/** A failure, named plainly, and the one retry. */
export function StateError({
  locale,
  message,
  onRetry,
}: {
  readonly locale: Locale
  /** The cause; the shared error sentence when the screen has no better one. */
  readonly message?: string | null
  readonly onRetry?: () => void
}) {
  const styles = useStyles()
  const copy = messages[locale].state
  return (
    <View style={styles.error} testID="state:error">
      <Text accessibilityRole="alert" style={styles.errorText}>
        {message ?? copy.error}
      </Text>
      {onRetry === undefined ? null : (
        <Pressable accessibilityRole="button" onPress={onRetry} style={styles.action} testID="screen:retry">
          <Text style={styles.actionLabel}>{copy.retry}</Text>
        </Pressable>
      )}
    </View>
  )
}

interface BoundaryProps {
  readonly locale: Locale
  readonly children: ReactNode
}

interface BoundaryState {
  readonly failed: boolean
  /** Bumped by a retry, so the screen mounts again from scratch. */
  readonly attempt: number
}

/**
 * A screen that throws while it renders shows the error state with a retry, instead of a
 * skeleton forever or a blank app. The retry mounts the screen again.
 */
export class ScreenErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { failed: false, attempt: 0 }

  static getDerivedStateFromError(): Partial<BoundaryState> {
    return { failed: true }
  }

  override render() {
    if (this.state.failed) {
      return (
        <View style={{ padding: space.lg }}>
          <StateError
            locale={this.props.locale}
            onRetry={() => this.setState((state) => ({ failed: false, attempt: state.attempt + 1 }))}
          />
        </View>
      )
    }
    return <View key={this.state.attempt} style={{ flex: 1 }}>{this.props.children}</View>
  }
}

const useStyles = themedStyles((colours) => ({
  loading: {
    gap: space.xs,
  },
  placeholder: {
    backgroundColor: colours.disabled,
    borderRadius: radius.sheetPhone,
    height: 56,
  },
  empty: {
    backgroundColor: colours.locator,
    borderRadius: radius.sheetPhone,
    gap: space.sm,
    padding: space.md,
  },
  emptyText: {
    ...type.body,
    color: colours['locator-ink'],
  },
  error: {
    backgroundColor: colours.error,
    borderRadius: radius.sheetPhone,
    gap: space.sm,
    padding: space.md,
  },
  errorText: {
    ...type.body,
    color: colours['error-ink'],
    fontWeight: '700',
  },
  action: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: colours.action,
    borderRadius: radius.capsule,
    justifyContent: 'center',
    minHeight: space.tap,
    paddingHorizontal: space.lg,
  },
  actionLabel: {
    ...type.control,
    color: colours['on-action'],
  },
}))
