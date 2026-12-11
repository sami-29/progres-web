import { useEffect, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import type { Locale } from '@progres/i18n'
import { Notice } from '../components/notices'
import { colours, radius, space, type } from '../theme'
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
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {model.stage === 'loading' ? (
          <View style={styles.loading}>
            <ActivityIndicator />
            <Text role="status" style={styles.note}>
              {model.loading}
            </Text>
          </View>
        ) : null}

        {model.stage === 'accepted' || model.stage === 'sent' ? null : (
          <>
            <Text accessibilityRole="header" style={styles.title}>
              {model.title}
            </Text>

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
                  <Text style={styles.acceptLabel}>{model.accept}</Text>
                </Pressable>
                {model.stage === 'submitting' ? (
                  <Text role="status" style={styles.note}>
                    {model.submitting}
                  </Text>
                ) : null}
              </>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safe: {
    backgroundColor: colours.page,
    flex: 1,
  },
  content: {
    gap: space.lg,
    padding: space.lg,
    paddingBottom: space.xxl,
  },
  loading: {
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.xxl,
  },
  title: {
    ...type.title,
    color: colours.green,
  },
  intro: {
    ...type.body,
    color: colours.ink,
  },
  accept: {
    alignItems: 'center',
    backgroundColor: colours.green,
    borderRadius: radius.control,
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: space.lg,
  },
  acceptLabel: {
    ...type.body,
    color: colours.white,
    fontWeight: '800',
  },
  disabled: {
    opacity: 0.5,
  },
  note: {
    ...type.small,
    color: colours.muted,
  },
})
