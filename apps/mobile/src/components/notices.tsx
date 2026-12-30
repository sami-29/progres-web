import { Pressable, View } from 'react-native'
import { Text } from './Text'
import { radius, space, themedStyles, type } from '../theme'

export interface NoticeProps {
  readonly message: string
  readonly action?: string | null
  readonly onAction?: (() => void) | null
  readonly tone?: 'error' | 'empty' | 'info'
  /** Inside a panel that already frames it: no second box. */
  readonly nested?: boolean
}

/** Error, empty, offline and Saved-copy wording: one plain sentence, one action at most. */
export function Notice({ message, action, onAction, tone = 'info', nested = false }: NoticeProps) {
  const styles = useStyles()
  return (
    <View
      accessibilityRole={tone === 'error' ? 'alert' : 'summary'}
      style={[
        styles.notice,
        tone === 'error' ? styles.error : null,
        tone === 'empty' ? styles.empty : null,
        nested ? styles.nested : null,
      ]}
    >
      <Text style={[styles.message, tone === 'error' ? styles.errorText : null]}>{message}</Text>
      {action === undefined || action === null || onAction === undefined || onAction === null ? null : (
        <Pressable accessibilityRole="button" onPress={onAction} style={styles.action}>
          <Text style={styles.actionLabel}>{action}</Text>
        </Pressable>
      )}
    </View>
  )
}

export interface GateProps {
  readonly message: string
  readonly action: string
  readonly onAction: () => void
}

/** A gate names the reason and offers exactly one action; never a bare disabled control. */
export function Gate({ message, action, onAction }: GateProps) {
  const styles = useStyles()
  return (
    <View style={styles.gate}>
      <Text style={styles.gateText}>{message}</Text>
      <Pressable accessibilityRole="button" onPress={onAction} style={styles.action}>
        <Text style={styles.actionLabel}>{action}</Text>
      </Pressable>
    </View>
  )
}

/** The skeleton is the layout's own shape, never a full-screen spinner. */
export function SkeletonBlock({ height, width = '100%' }: { readonly height: number; readonly width?: number | `${number}%` }) {
  const styles = useStyles()
  return <View style={[styles.skeleton, { height, width }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
}

const useStyles = themedStyles((colours) => ({
  notice: {
    backgroundColor: colours.surface,
    borderColor: colours.rule,
    borderRadius: radius.panel,
    borderWidth: 1,
    gap: space.sm,
    padding: space.lg,
  },
  error: {
    backgroundColor: colours.error,
    borderColor: colours['error-rule'],
  },
  empty: {
    backgroundColor: colours.locator,
    borderColor: colours.rule,
  },
  message: {
    ...type.body,
    color: colours.ink,
  },
  errorText: {
    color: colours['error-ink'],
    fontWeight: '700',
  },
  nested: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    padding: 0,
  },
  action: {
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
  gate: {
    backgroundColor: colours.surface,
    borderColor: colours.rule,
    borderRadius: radius.panel,
    borderWidth: 1,
    gap: space.sm,
    padding: space.lg,
  },
  gateText: {
    ...type.body,
    color: colours.ink,
    fontWeight: '700',
  },
  skeleton: {
    backgroundColor: colours.disabled,
    // A short block stays a capsule; a tall one takes the sheet's corners instead of an oval.
    borderRadius: radius.sheetPhone,
  },
}))
