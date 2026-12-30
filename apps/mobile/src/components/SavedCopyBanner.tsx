import { DEFAULT_LOCALE, messages, type Locale } from '@progres/i18n'
import { Pressable, View } from 'react-native'
import { Text } from './Text'
import { SafeAreaView } from 'react-native-safe-area-context'
import { savedCopyBannerText } from '../cache/savedCopy'
import { radius, space, themedStyles, type } from '../theme'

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
  const styles = useStyles()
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

const useStyles = themedStyles((colours) => ({
  safe: {
    backgroundColor: colours.bar,
  },
  banner: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space.sm,
    justifyContent: 'space-between',
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  message: {
    ...type.label,
    color: colours['on-bar'],
    flexShrink: 1,
  },
  action: {
    backgroundColor: colours.surface,
    borderRadius: radius.control,
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: space.sm,
  },
  actionLabel: {
    ...type.control,
    color: colours.ink,
  },
}))
