import { DEFAULT_LOCALE, direction, messages, type Locale } from '@progres/i18n'
import type { ProgresClient } from '@progres/client'
import { useEffect, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  View,
} from 'react-native'
import { useAppServices } from '../appContext'
import { LanguageChoice } from '../components/LanguageChoice'
import { Text, TextInput } from '../components/Text'
import { SafeAreaView } from 'react-native-safe-area-context'
import sticker from '../../assets/sticker.png'
import darkSticker from '../../assets/sticker-dark.png'
import { GuideField, StatusLand, useGuideFrameStyles } from '../components/GuideFrame'
import { createSignInFlow, type SignInFailure, type SignInState } from '../signin/flow'
import { radius, space, themedStyles, type, useGuideMode } from '../theme'

const failureMessage = {
  invalidCredentials: 'invalidCredentials',
  tooManyAttempts: 'tooManyAttempts',
  upstream: 'upstreamError',
  offline: 'offline',
} as const satisfies Record<SignInFailure, string>

interface Props {
  readonly client: ProgresClient
  readonly onSignedIn: () => void
  readonly locale?: Locale
}

/**
 * One route, fields revealed in steps (screen inventory). The password is component
 * state only and is emptied whenever the flow bumps `passwordEntry`.
 */
export function SignInScreen({ client, onSignedIn, locale = DEFAULT_LOCALE }: Props) {
  const styles = useStyles()
  const guide = useGuideFrameStyles()
  const mode = useGuideMode()
  const { language } = useAppServices()
  const catalog = messages[locale].signIn
  const flow = useMemo(() => createSignInFlow(client), [client])
  const [state, setState] = useState<SignInState>(() => flow.state())
  const [matricule, setMatricule] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')

  useEffect(() => flow.subscribe(setState), [flow])

  useEffect(() => {
    setPassword('')
    setCode('')
  }, [state.passwordEntry])

  useEffect(() => {
    if (state.step === 'signedIn') onSignedIn()
  }, [state.step, onSignedIn])

  const busy = state.step === 'checking' || state.step === 'submitting'
  const canContinue = matricule.trim() !== '' && !busy
  const canSubmit =
    password !== '' && (!state.requiresSecondFactor || /^[0-9]{6}$/.test(code.trim()))

  const submit = () => {
    if (!canSubmit || busy) return
    if (state.requiresSecondFactor) void flow.submitSecondFactor(code.trim(), password)
    else void flow.submitPassword(password)
  }

  const back = () => {
    setPassword('')
    setCode('')
    flow.back()
  }

  return (
    <SafeAreaView style={[styles.safe, { direction: direction(locale) }]} edges={['right', 'bottom', 'left']}>
      <StatusLand />
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={guide.page} keyboardShouldPersistTaps="handled">
          <GuideField locale={locale}>
            <Image
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              source={mode === 'dark' ? darkSticker : sticker}
              style={styles.sticker}
              resizeMode="contain"
            />
            <Text style={styles.name}>{messages[locale].appName}</Text>
          </GuideField>

          <View style={guide.content}>
            <View style={[guide.sheet, styles.sheet]}>
              <LanguageChoice locale={locale} onChoose={(value) => language.choose(value)} />
              <Text style={styles.title}>{catalog.title}</Text>
              <Text style={styles.hint}>{catalog.account}</Text>

              {state.step === 'idle' || state.step === 'checking' ? (
                <View style={styles.field}>
                  <Text style={styles.label}>{catalog.matricule}</Text>
                  <TextInput
                    value={matricule}
                    onChangeText={setMatricule}
                    editable={!busy}
                    autoCapitalize="none"
                    autoCorrect={false}
                    textContentType="username"
                    autoComplete="username"
                    returnKeyType="next"
                    onSubmitEditing={() => {
                      if (canContinue) void flow.begin(matricule)
                    }}
                    style={styles.input}
                  />
                  <Text style={styles.hint}>{catalog.matriculeHint}</Text>
                  <PrimaryButton
                    label={catalog.continue}
                    disabled={!canContinue}
                    busy={state.step === 'checking'}
                    onPress={() => void flow.begin(matricule)}
                  />
                  {state.step === 'checking' ? (
                    <Text style={styles.hint}>{catalog.checking}</Text>
                  ) : null}
                  <Failure failure={state.failure} locale={locale} />
                </View>
              ) : null}

              {state.step === 'password' ||
              state.step === 'secondFactor' ||
              state.step === 'submitting' ? (
                <View style={styles.field}>
                  <Text style={styles.label}>{catalog.password}</Text>
                  <TextInput
                    key={state.passwordEntry}
                    value={password}
                    onChangeText={setPassword}
                    editable={!busy}
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                    textContentType="password"
                    autoComplete="current-password"
                    returnKeyType={state.requiresSecondFactor ? 'next' : 'go'}
                    onSubmitEditing={submit}
                    style={styles.input}
                  />

                  {state.requiresSecondFactor ? (
                    <>
                      <Text style={styles.label}>{catalog.code}</Text>
                      <Text style={styles.hint}>{catalog.codeHint}</Text>
                      <TextInput
                        value={code}
                        onChangeText={setCode}
                        editable={!busy}
                        keyboardType="number-pad"
                        maxLength={6}
                        textContentType="oneTimeCode"
                        autoComplete="one-time-code"
                        returnKeyType="go"
                        onSubmitEditing={submit}
                        style={styles.input}
                      />
                    </>
                  ) : null}

                  <PrimaryButton
                    label={catalog.submit}
                    disabled={!canSubmit || busy}
                    busy={state.step === 'submitting'}
                    onPress={submit}
                  />
                  {state.step === 'submitting' ? (
                    <Text style={styles.hint}>{catalog.submitting}</Text>
                  ) : null}
                  <Failure failure={state.failure} locale={locale} />
                  {busy ? null : <SecondaryButton label={catalog.back} onPress={back} />}
                </View>
              ) : null}
              <Text style={[styles.hint, styles.notice]}>{catalog.phoneNotice}</Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

function Failure({ failure, locale }: { failure: SignInFailure | null; locale: Locale }) {
  const styles = useStyles()
  if (failure === null) return null
  return (
    <Text accessibilityRole="alert" style={styles.failure}>
      {messages[locale].signIn[failureMessage[failure]]}
    </Text>
  )
}

function PrimaryButton({
  label,
  disabled,
  busy,
  onPress,
}: {
  label: string
  disabled: boolean
  busy: boolean
  onPress: () => void
}) {
  const styles = useStyles()
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        disabled ? styles.buttonDisabled : null,
        pressed ? styles.pressed : null,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={styles.hint.color} />
      ) : (
        <Text style={[styles.buttonLabel, disabled ? styles.buttonLabelDisabled : null]}>
          {label}
        </Text>
      )}
    </Pressable>
  )
}

function SecondaryButton({ label, onPress }: { label: string; onPress: () => void }) {
  const styles = useStyles()
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.secondary}>
      <Text style={styles.secondaryLabel}>{label}</Text>
    </Pressable>
  )
}

const useStyles = themedStyles((colours) => ({
  safe: {
    backgroundColor: colours.ground,
    flex: 1,
  },
  fill: {
    flex: 1,
  },
  sticker: {
    height: 96,
    width: 96,
  },
  name: {
    ...type.display,
    color: colours.ink,
    fontSize: 56,
    lineHeight: 62,
  },
  sheet: {
    gap: space.xs,
    padding: space.lg,
  },
  title: {
    ...type.title,
    color: colours.ink,
    marginTop: space.sm,
  },
  field: {
    gap: space.xs,
    marginTop: space.md,
  },
  label: {
    ...type.label,
    color: colours.ink,
  },
  input: {
    ...type.body,
    backgroundColor: colours.surface,
    borderColor: colours['control-border'],
    borderRadius: radius.capsule,
    borderWidth: 1,
    color: colours.ink,
    minHeight: 52,
    paddingHorizontal: space.lg,
    paddingVertical: space.xs,
  },
  hint: {
    ...type.small,
    color: colours.secondary,
  },
  notice: {
    marginTop: space.md,
  },
  failure: {
    ...type.label,
    backgroundColor: colours.error,
    borderColor: colours['error-rule'],
    borderRadius: radius.notice,
    borderWidth: 1,
    color: colours['error-ink'],
    overflow: 'hidden',
    padding: space.sm,
  },
  button: {
    alignItems: 'center',
    backgroundColor: colours.action,
    borderRadius: radius.capsule,
    justifyContent: 'center',
    marginTop: space.xs,
    minHeight: 52,
    paddingHorizontal: space.md,
  },
  buttonDisabled: {
    backgroundColor: colours.disabled,
  },
  pressed: {
    opacity: 0.85,
  },
  buttonLabel: {
    ...type.control,
    color: colours['on-action'],
  },
  buttonLabelDisabled: {
    color: colours.secondary,
  },
  secondary: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: space.tap,
  },
  secondaryLabel: {
    ...type.control,
    color: colours.ink,
    textDecorationLine: 'underline',
  },
}))
