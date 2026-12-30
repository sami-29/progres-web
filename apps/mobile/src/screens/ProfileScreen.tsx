import { LOCALES, messages } from '@progres/i18n'
import { useEffect, useMemo, useState } from 'react'
import { Image, Pressable, View } from 'react-native'
import { StateError } from '../components/ScreenStates'
import { Text } from '../components/Text'
import { useAppServices } from '../appContext'
import { GuideField, GuidePage, useGuideFrameStyles } from '../components/GuideFrame'
import { Notice, SkeletonBlock } from '../components/notices'
import { createProfileController, type ProfileModel } from '../screens/profile'
import { radius, space, themedStyles, type } from '../theme'

/**
 * Profil: identity, photo or initials, establishment, the language switch and the two-factor
 * entry point. Signing out is behind a confirmation and goes through `shell.logout()`, because
 * only that also wipes the Saved copy (#48).
 */
export function ProfileScreen() {
  const styles = useStyles()
  const guide = useGuideFrameStyles()
  const app = useAppServices()
  const locale = app.language.state().locale
  const session = app.status === 'saved' ? 'saved' : 'live'
  const identity = app.client.session()
  const uuid = identity?.uuid ?? null
  const username = identity?.userName ?? identity?.matricule ?? null

  const controller = useMemo(
    () =>
      createProfileController({
        client: app.client,
        uuid,
        username,
        session,
        queryClient: app.queryClient,
        language: app.language,
        signOut: () => app.shell.logout(),
      }),
    [app.client, app.queryClient, app.language, app.shell, uuid, username, session],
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
  // A failed read with nothing held shows the cause alone, never an identity MESRS did not send.
  const identified = model.state !== 'loading' && !(model.state === 'error' && model.name === null)

  return (
    <GuidePage locale={locale} edges={['top']}>
      <Text style={guide.hiddenTitle}>{model.title}</Text>
      <GuideField locale={locale}>
        {model.state === 'loading' ? (
          <>
            <SkeletonBlock height={72} width={72} />
            <SkeletonBlock height={44} width="70%" />
          </>
        ) : null}

        {identified ? (
          <View style={styles.identity} accessibilityLabel={model.name ?? model.labels.noName}>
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
            <Text style={guide.display}>{model.name ?? model.labels.noName}</Text>
            {model.showInitials ? <Text style={guide.fieldText}>{model.labels.noPhoto}</Text> : null}
          </View>
        ) : null}
      </GuideField>

      <View style={guide.content}>
        {model.error === null ? null : (
          <StateError locale={locale} message={model.error} onRetry={() => void controller.load()} />
        )}

        {model.banner === null ? null : <Notice message={model.banner} />}

        {identified ? (
          <View style={[guide.sheet, styles.fact]}>
            <Text style={guide.muted}>{model.labels.establishment}</Text>
            <Text style={styles.value}>{model.establishment ?? model.labels.noEstablishment}</Text>
          </View>
        ) : null}

        <View style={[guide.sheet, styles.settings]}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !model.twoFactor.available }}
            disabled={!model.twoFactor.available}
            style={styles.row}
          >
            <Text style={[styles.value, model.twoFactor.available ? null : styles.unavailable]}>
              {model.twoFactor.label}
            </Text>
            {model.twoFactor.status === null ? null : (
              <Text style={guide.muted} testID="profile:two-factor">
                {model.twoFactor.status}
              </Text>
            )}
          </Pressable>
          <View style={guide.rule} />
          <View style={styles.fact}>
            <Text style={guide.muted}>{model.labels.language}</Text>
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
        </View>

        {model.canSignOut ? (
          model.confirming ? (
            <View style={[guide.sheet, styles.confirm]} accessibilityRole="alert">
              <Text style={styles.confirmQuestion}>{model.labels.signOutQuestion}</Text>
              <Text style={guide.muted}>{model.labels.signOutDetail}</Text>
              <Pressable
                accessibilityRole="button"
                disabled={model.signingOut}
                onPress={() => void controller.confirmSignOut()}
                style={[styles.signOut, model.signingOut ? styles.disabled : null]}
              >
                <Text style={[styles.signOutLabel, model.signingOut ? styles.unavailable : null]}>
                  {model.labels.signOut}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={model.signingOut}
                onPress={() => controller.cancelSignOut()}
                style={styles.cancel}
              >
                <Text style={styles.value}>{model.labels.cancel}</Text>
              </Pressable>
              {model.signingOut ? <Text style={guide.muted}>{model.labels.signingOut}</Text> : null}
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
      </View>
    </GuidePage>
  )
}

const useStyles = themedStyles((colours) => ({
  identity: {
    alignItems: 'flex-start',
    gap: space.sm,
  },
  avatar: {
    backgroundColor: colours.surface,
    borderRadius: 36,
    height: 72,
    width: 72,
  },
  avatarInitials: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    ...type.heading,
    color: colours.ink,
    fontSize: 24,
  },
  fact: {
    gap: space.xs,
    padding: space.sm,
  },
  value: {
    ...type.body,
    color: colours.ink,
    fontWeight: '800',
  },
  settings: {
    gap: space.xs,
  },
  row: {
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: space.sm,
  },
  unavailable: {
    color: colours.secondary,
  },
  languages: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.xs,
  },
  language: {
    backgroundColor: colours.ground,
    borderRadius: radius.capsule,
    justifyContent: 'center',
    minHeight: space.tap,
    paddingHorizontal: space.md,
  },
  languageActive: {
    backgroundColor: colours.action,
  },
  languageLabel: {
    ...type.control,
    color: colours.ink,
  },
  languageLabelActive: {
    color: colours['on-action'],
  },
  signOut: {
    alignItems: 'center',
    backgroundColor: colours.action,
    borderRadius: radius.capsule,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: space.lg,
  },
  signOutLabel: {
    ...type.control,
    color: colours['on-action'],
  },
  disabled: {
    backgroundColor: colours.disabled,
  },
  cancel: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: space.tap,
  },
  confirm: {
    gap: space.sm,
    padding: space.md,
  },
  confirmQuestion: {
    ...type.heading,
    color: colours.ink,
  },
}))
