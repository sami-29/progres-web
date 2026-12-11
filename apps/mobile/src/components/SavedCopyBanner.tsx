import { DEFAULT_LOCALE, messages, type Locale } from '@progres/i18n'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { savedCopyBannerText } from '../cache/savedCopy'

export interface SavedCopyBannerProps {
  /** The cache's last successful write, shown as the banner date. */
  readonly updatedAt: number
  readonly onSignIn: () => void
  readonly locale?: Locale
}

/**
 * The Saved copy banner: "signed out, data from ⟨date⟩" plus the one action that leaves it.
 * It is mounted above the tabs, so every screen renders it read-only under the same wording.
 */
export function SavedCopyBanner({
  updatedAt,
  onSignIn,
  locale = DEFAULT_LOCALE,
}: SavedCopyBannerProps) {
  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <View style={styles.banner}>
        <Text accessibilityRole="alert" style={styles.message}>
          {savedCopyBannerText(locale, updatedAt)}
        </Text>
        <Pressable accessibilityRole="button" onPress={onSignIn} style={styles.action}>
          <Text style={styles.actionLabel}>{messages[locale].savedCopy.signIn}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safe: {
    backgroundColor: '#0e6b3d',
  },
  banner: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  message: {
    color: '#ffffff',
    flexShrink: 1,
    fontSize: 14,
    lineHeight: 20,
  },
  action: {
    backgroundColor: '#ffffff',
    borderRadius: 8,
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  actionLabel: {
    color: '#0e6b3d',
    fontSize: 14,
    fontWeight: '600',
  },
})
