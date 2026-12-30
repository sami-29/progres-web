import { LOCALES, messages, type Locale } from '@progres/i18n'
import { Pressable, View } from 'react-native'
import { radius, space, themedStyles, type } from '../theme'
import { Text } from './Text'

/** The app's three languages, each named in itself, for Profil and for the sign-in screen. */
export function LanguageChoice({
  locale,
  onChoose,
}: {
  readonly locale: Locale
  readonly onChoose: (locale: Locale) => void
}) {
  const styles = useStyles()
  const copy = messages[locale]
  return (
    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={copy.profil.language}>
      {LOCALES.map((value) => {
        const active = value === locale
        return (
          <Pressable
            key={value}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            onPress={() => onChoose(value)}
            style={[styles.choice, active ? styles.active : null]}
          >
            <Text style={[styles.label, active ? styles.activeLabel : null]}>{copy.languages[value]}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const useStyles = themedStyles((colours) => ({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.xs,
  },
  choice: {
    backgroundColor: colours.ground,
    borderRadius: radius.capsule,
    justifyContent: 'center',
    minHeight: space.tap,
    paddingHorizontal: space.md,
  },
  active: {
    backgroundColor: colours.action,
  },
  label: {
    ...type.control,
    color: colours.ink,
  },
  activeLabel: {
    color: colours['on-action'],
  },
}))
