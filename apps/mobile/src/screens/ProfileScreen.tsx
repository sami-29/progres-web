import { LOCALES, messages } from '@progres/i18n'
import { useEffect, useMemo, useState } from 'react'
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useAppServices } from '../appContext'
import { Notice, SkeletonBlock } from '../components/notices'
import { createProfileController, type ProfileModel } from '../screens/profile'
import { colours, radius, space, type } from '../theme'

/**
 * Profil: identity, photo or initials, establishment, the language switch and the two-factor
 * entry point. Signing out is behind a confirmation and goes through `shell.logout()`, because
 * only that also wipes the Saved copy (#48).
 */
export function ProfileScreen() {
  const app = useAppServices()
  const locale = app.language.state().locale
  const session = app.status === 'saved' ? 'saved' : 'live'
  const uuid = app.client.session()?.uuid ?? null

  const controller = useMemo(
    () =>
      createProfileController({
        client: app.client,
        uuid,
        session,
        queryClient: app.queryClient,
        language: app.language,
        signOut: () => app.shell.logout(),
      }),
    [app.client, app.queryClient, app.language, app.shell, uuid, session],
  )
  const [model, setModel] = useState<ProfileModel>(() => controller.model())

  useEffect(() => {
    const unsubscribe = controller.subscribe(setModel)
    setModel(controller.model())
    void controller.load()
    return () => {
      unsubscribe()
      controller.dispose()
    }
  }, [controller])

  const copy = messages[locale]

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>{model.title}</Text>

        {model.state === 'loading' ? (
          <View style={styles.card}>
            <SkeletonBlock height={72} width={72} />
            <SkeletonBlock height={22} width="60%" />
            <SkeletonBlock height={16} width="40%" />
          </View>
        ) : null}

        {model.error === null ? null : (
          <Notice
            message={model.error}
            action={model.retry}
            onAction={() => void controller.load()}
            tone="error"
          />
        )}

        {model.banner === null ? null : <Notice message={model.banner} />}

        {model.state === 'loading' ? null : (
          <View style={styles.card} accessibilityLabel={model.name ?? model.labels.noName}>
            <View style={styles.identityRow}>
              {model.photo === null ? (
                model.showInitials ? (
                  <View style={[styles.avatar, styles.avatarInitials]} accessibilityRole="image">
                    <Text style={styles.initials}>{model.initials}</Text>
                  </View>
                ) : (
                  <View style={styles.avatar} />
                )
              ) : (
                <Image
                  source={{ uri: model.photo }}
                  style={styles.avatar}
                  resizeMode="cover"
                  accessibilityLabel={model.name ?? model.title}
                />
              )}
              <View style={styles.identity}>
                <Text style={styles.name}>{model.name ?? model.labels.noName}</Text>
                <Text style={styles.label}>{model.labels.establishment}</Text>
                <Text style={styles.value}>{model.establishment ?? model.labels.noEstablishment}</Text>
              </View>
            </View>
            {model.showInitials ? <Text style={styles.note}>{model.labels.noPhoto}</Text> : null}
          </View>
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !model.twoFactor.available }}
          disabled={!model.twoFactor.available}
          style={[styles.row, model.twoFactor.available ? null : styles.rowDisabled]}
        >
          <Text style={styles.rowLabel}>{model.twoFactor.label}</Text>
        </Pressable>

        <View style={styles.card}>
          <Text style={styles.label}>{model.labels.language}</Text>
          <View style={styles.languages} accessibilityRole="radiogroup">
            {LOCALES.map((value) => {
              const active = model.locale === value
              return (
                <Pressable
                  key={value}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: active }}
                  onPress={() => controller.changeLanguage(value)}
                  style={[styles.language, active ? styles.languageActive : null]}
                >
                  <Text style={[styles.languageLabel, active ? styles.languageLabelActive : null]}>
                    {model.languages.find((entry) => entry.value === value)?.label ??
                      copy.languages[value]}
                  </Text>
                </Pressable>
              )
            })}
          </View>
        </View>

        {model.canSignOut ? (
          model.confirming ? (
            <View style={styles.confirm} accessibilityRole="alert">
              <Text style={styles.confirmQuestion}>{model.labels.signOutQuestion}</Text>
              <Text style={styles.note}>{model.labels.signOutDetail}</Text>
              <Pressable
                accessibilityRole="button"
                disabled={model.signingOut}
                onPress={() => void controller.confirmSignOut()}
                style={[styles.signOut, model.signingOut ? styles.rowDisabled : null]}
              >
                <Text style={styles.signOutLabel}>{model.labels.signOut}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={model.signingOut}
                onPress={() => controller.cancelSignOut()}
                style={styles.cancel}
              >
                <Text style={styles.cancelLabel}>{model.labels.cancel}</Text>
              </Pressable>
              {model.signingOut ? <Text style={styles.note}>{model.labels.signingOut}</Text> : null}
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={() => controller.askSignOut()}
              style={styles.signOut}
            >
              <Text style={styles.signOutLabel}>{model.labels.signOut}</Text>
            </Pressable>
          )
        ) : null}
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
  title: {
    ...type.title,
    color: colours.green,
  },
  card: {
    backgroundColor: colours.white,
    borderColor: colours.ring,
    borderRadius: radius.panel,
    borderWidth: 1,
    gap: space.sm,
    padding: space.lg,
  },
  identityRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space.lg,
  },
  avatar: {
    backgroundColor: '#e7e5e4',
    borderRadius: 36,
    height: 72,
    width: 72,
  },
  avatarInitials: {
    alignItems: 'center',
    backgroundColor: colours.green,
    justifyContent: 'center',
  },
  initials: {
    color: colours.white,
    fontSize: 24,
    fontWeight: '800',
  },
  identity: {
    flexShrink: 1,
    gap: 2,
  },
  name: {
    ...type.heading,
    color: colours.ink,
  },
  label: {
    ...type.label,
    color: colours.muted,
    textTransform: 'uppercase',
  },
  value: {
    ...type.body,
    color: colours.ink,
    fontWeight: '700',
  },
  note: {
    ...type.small,
    color: colours.muted,
  },
  row: {
    backgroundColor: colours.white,
    borderColor: colours.ring,
    borderRadius: radius.panel,
    borderWidth: 1,
    minHeight: 52,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  rowDisabled: {
    opacity: 0.5,
  },
  rowLabel: {
    ...type.body,
    color: colours.ink,
    fontWeight: '700',
  },
  languages: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  language: {
    borderColor: colours.ring,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  languageActive: {
    backgroundColor: colours.green,
    borderColor: colours.green,
  },
  languageLabel: {
    ...type.small,
    color: colours.green,
    fontWeight: '700',
  },
  languageLabelActive: {
    color: colours.white,
  },
  signOut: {
    alignItems: 'center',
    backgroundColor: colours.alert,
    borderRadius: radius.control,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: space.lg,
  },
  signOutLabel: {
    ...type.body,
    color: colours.white,
    fontWeight: '800',
  },
  cancel: {
    alignItems: 'center',
    minHeight: 44,
    justifyContent: 'center',
  },
  cancelLabel: {
    ...type.body,
    color: colours.muted,
    fontWeight: '700',
  },
  confirm: {
    borderColor: 'rgba(200, 16, 46, 0.4)',
    borderRadius: radius.panel,
    borderWidth: 1,
    gap: space.sm,
    padding: space.lg,
  },
  confirmQuestion: {
    ...type.heading,
    color: colours.ink,
  },
})
