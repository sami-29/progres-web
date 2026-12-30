import { direction, type Locale } from '@progres/i18n'
import type { ReactNode } from 'react'
import { ScrollView, View } from 'react-native'
import { GuideField, useGuideFrameStyles } from './GuideFrame'
import { StateEmpty, StateError, StateLoading } from './ScreenStates'
import { Text } from './Text'
import type { ScreenKind } from '../screens/academic'
import { radius, space, themedStyles, type } from '../theme'

export interface ScreenFrameProps {
  readonly locale: Locale
  readonly title: string
  readonly kind: ScreenKind
  /** Every state the screen declares, in the contract's order (`testID` names them). */
  readonly states: readonly ScreenKind[]
  /** The dated Cached banner; a Saved copy is dated by the shell's banner instead. */
  readonly banner: string | null
  /** The Empty, Error or Gated wording; `null` when there is content, or the field says it. */
  readonly message: string | null
  readonly onRetry?: () => void
  /** The year line, above the field's fact. */
  readonly header?: ReactNode
  /** The screen's key fact, on the field. */
  readonly field: ReactNode
  /** Draws the title as the field's display type, while the screen has no fact to set there. */
  readonly drawTitle?: boolean
  readonly children?: ReactNode
}

/** Arabic reads right to left; every text of a screen follows its own language. */
export const textDirection = (locale: Locale): 'rtl' | 'ltr' => direction(locale)

/**
 * The frame every pushed mobile screen shares: the field with the key fact, the dated banner, and
 * one placeholder per declared state. Loading never takes the screen over and never replaces
 * content, the Empty state offers no retry, and only an Error does (inventory, "The state
 * contract").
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
  field,
  drawTitle = false,
  children,
}: ScreenFrameProps) {
  const styles = useStyles()
  const guide = useGuideFrameStyles()
  const busy = kind === 'loading'
  const showsContent = kind === 'ready' || kind === 'cached' || kind === 'saved-copy'

  const heading = (
    <Text
      accessibilityRole="header"
      // The field's key fact is the display type, so the title is usually read, not drawn.
      style={[drawTitle ? guide.display : guide.hiddenTitle, { writingDirection: direction(locale) }]}
    >
      {title}
    </Text>
  )

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={guide.page}
      accessibilityLabel={title}
      // The declared state set travels with the screen, as the web `data-states` attribute does.
      testID={`screen:${kind}:${states.join(' ')}`}
    >
      <View style={{ direction: direction(locale) }}>
        {drawTitle ? null : heading}
        <GuideField locale={locale}>
          {header}
          {drawTitle ? heading : null}
          {field}
        </GuideField>
        <View style={guide.content}>
          {banner === null ? null : (
            <Text accessibilityRole="alert" style={styles.banner}>
              {banner}
            </Text>
          )}

          {busy ? <StateLoading locale={locale} /> : null}

          {kind === 'error' ? (
            <StateError locale={locale} {...(onRetry === undefined ? {} : { onRetry })} />
          ) : message === null ? null : (
            <StateEmpty message={message} />
          )}

          {showsContent ? children : null}
        </View>
      </View>
    </ScrollView>
  )
}

const useStyles = themedStyles((colours) => ({
  page: {
    backgroundColor: colours.ground,
    flex: 1,
  },
  banner: {
    ...type.label,
    alignSelf: 'flex-start',
    backgroundColor: colours.surface,
    borderRadius: radius.capsule,
    color: colours.ink,
    overflow: 'hidden',
    padding: space.sm,
  },
}))
