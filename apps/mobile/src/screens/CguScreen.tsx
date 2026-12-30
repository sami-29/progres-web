import { useEffect, useMemo, useState } from 'react'
import { Image, Pressable, View } from 'react-native'
import { Text } from '../components/Text'
import type { Locale } from '@progres/i18n'
import sticker from '../../assets/sticker.png'
import darkSticker from '../../assets/sticker-dark.png'
import { GuideField, GuidePage, useGuideFrameStyles } from '../components/GuideFrame'
import { Notice, SkeletonBlock } from '../components/notices'
import { radius, space, themedStyles, type, useGuideMode } from '../theme'
import {
  createCguController,
  type CguClient,
  type CguModel,
} from './cgu'

export interface CguScreenProps {
  readonly client: CguClient
  readonly locale: Locale
  /** Releases the destinations in place; the shell re-renders the navigator, no restart. */
  readonly onAccepted: () => void
}

/**
 * Story 16 on the phone: the terms before anything else, and no way to skip them. The states
 * are the web gate's (Loading, Error, Offline, Idle, Submitting, Unconfirmed); accepting
 * releases the destinations in the same app session.
 */
export function CguScreen({ client, locale, onAccepted }: CguScreenProps) {
  const styles = useStyles()
  const guide = useGuideFrameStyles()
  const mode = useGuideMode()
  const controller = useMemo(
    () => createCguController({ client, locale, onAccepted }),
    [client, locale, onAccepted],
  )
  const [model, setModel] = useState<CguModel>(() => controller.model())

  useEffect(() => {
    const unsubscribe = controller.subscribe(setModel)
    setModel(controller.model())
    void controller.load()
    return () => {
      unsubscribe()
      controller.dispose()
    }
  }, [controller])

  const busy = model.busy

  return (
    <GuidePage locale={locale} edges={['top', 'bottom']}>
      <GuideField locale={locale}>
        {model.stage === 'accepted' || model.stage === 'sent' ? null : (
          <>
            <Image
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              source={mode === 'dark' ? darkSticker : sticker}
              style={styles.sticker}
              resizeMode="contain"
            />
            <View style={[guide.sheet, styles.card]}>
              <Text accessibilityRole="header" style={styles.title}>
                {model.title}
              </Text>
              <View style={guide.rule} />

              {model.stage === 'loading' ? (
                <>
                  <SkeletonBlock height={16} />
                  <SkeletonBlock height={16} width="70%" />
                  <SkeletonBlock height={52} />
                  <Text role="status" style={guide.hiddenTitle}>
                    {model.loading}
                  </Text>
                </>
              ) : null}

              {model.stage === 'error' ? (
                <Notice
                  message={model.upstreamError}
                  action={model.retry}
                  onAction={() => void controller.load()}
                  tone="error"
                />
              ) : null}

              {model.stage === 'offline' ? (
                <Notice message={model.offline} tone="error" />
              ) : null}

              {model.stage === 'unconfirmed' ? (
                <Notice message={model.unconfirmed} tone="error" />
              ) : null}

              {model.stage === 'idle' || model.stage === 'submitting' ? (
                <>
                  <Text style={styles.intro}>{model.intro}</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ disabled: busy }}
                    disabled={busy}
                    onPress={() => void controller.accept()}
                    style={[styles.accept, busy ? styles.disabled : null]}
                  >
                    <Text style={[styles.acceptLabel, busy ? styles.disabledLabel : null]}>
                      {model.accept}
                    </Text>
                  </Pressable>
                  {model.stage === 'submitting' ? (
                    <Text role="status" style={guide.muted}>
                      {model.submitting}
                    </Text>
                  ) : null}
                </>
              ) : null}
            </View>
          </>
        )}
      </GuideField>
    </GuidePage>
  )
}

const useStyles = themedStyles((colours) => ({
  sticker: {
    height: 45,
    width: 45,
  },
  card: {
    gap: space.md,
    padding: space.lg,
  },
  title: {
    ...type.title,
    color: colours.ink,
  },
  intro: {
    ...type.body,
    color: colours.ink,
  },
  accept: {
    alignItems: 'center',
    backgroundColor: colours.action,
    borderRadius: radius.capsule,
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: space.lg,
  },
  acceptLabel: {
    ...type.control,
    color: colours['on-action'],
  },
  disabled: {
    backgroundColor: colours.disabled,
  },
  disabledLabel: {
    color: colours.secondary,
  },
}))
