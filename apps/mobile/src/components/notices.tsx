import { Pressable, StyleSheet, Text, View } from 'react-native'
import { colours, radius, space, type } from '../theme'

export interface NoticeProps {
  readonly message: string
  readonly action?: string | null
  readonly onAction?: (() => void) | null
  readonly tone?: 'error' | 'empty' | 'info'
}

/** Error, empty, offline and Saved-copy wording: one plain sentence, one action at most. */
export function Notice({ message, action, onAction, tone = 'info' }: NoticeProps) {
  return (
    <View
      accessibilityRole={tone === 'error' ? 'alert' : 'summary'}
      style={[styles.notice, tone === 'error' ? styles.error : null, tone === 'empty' ? styles.empty : null]}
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
  return <View style={[styles.skeleton, { height, width }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
}

const styles = StyleSheet.create({
  notice: {
    backgroundColor: colours.white,
    borderColor: colours.ring,
    borderRadius: radius.panel,
    borderWidth: 1,
    gap: space.sm,
    padding: space.lg,
  },
  error: {
    borderColor: 'rgba(200, 16, 46, 0.35)',
  },
  empty: {
    backgroundColor: colours.cream,
    borderColor: 'rgba(168, 101, 42, 0.3)',
  },
  message: {
    ...type.body,
    color: colours.ink,
  },
  errorText: {
    color: colours.alert,
    fontWeight: '700',
  },
  action: {
    alignSelf: 'flex-start',
    paddingVertical: space.sm,
  },
  actionLabel: {
    ...type.body,
    color: colours.green,
    fontWeight: '800',
  },
  gate: {
    backgroundColor: colours.white,
    borderColor: colours.ring,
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
    backgroundColor: 'rgba(11, 93, 54, 0.1)',
    borderRadius: radius.control,
  },
})
