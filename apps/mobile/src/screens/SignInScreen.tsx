import { DEFAULT_LOCALE, messages } from '@progres/i18n'
import type { ProgresClient } from '@progres/client'
import { useEffect, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { createSignInFlow, type SignInFailure, type SignInState } from '../signin/flow'

const catalog = messages[DEFAULT_LOCALE].signIn

const failureMessage: Record<SignInFailure, string> = {
  invalidCredentials: catalog.invalidCredentials,
  tooManyAttempts: catalog.tooManyAttempts,
  upstream: catalog.upstreamError,
  offline: catalog.offline,
}

interface Props {
  readonly client: ProgresClient
  readonly onSignedIn: () => void
}

/**
 * One route, fields revealed in steps (screen inventory). The password is component
 * state only and is emptied whenever the flow bumps `passwordEntry`.
 */
export function SignInScreen({ client, onSignedIn }: Props) {
  const flow = useMemo(() => createSignInFlow(client), [client])
  const [state, setState] = useState<SignInState>(() => flow.state())
  const [matricule, setMatricule] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const scheme = useColorScheme()
  const dark = scheme === 'dark'
  const palette = dark ? DARK : LIGHT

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
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]}>
      <KeyboardAvoidingView
        style={styles.safe}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={[styles.title, { color: palette.text }]}>
            {messages[DEFAULT_LOCALE].appName}
          </Text>
          <Text style={[styles.subtitle, { color: palette.muted }]}>{catalog.title}</Text>

          {state.step === 'idle' || state.step === 'checking' ? (
            <View style={styles.field}>
              <Text style={[styles.label, { color: palette.muted }]}>{catalog.matricule}</Text>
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
                style={[
                  styles.input,
                  {
                    color: palette.text,
                    backgroundColor: palette.field,
                    borderColor: palette.border,
                  },
                ]}
              />
              <PrimaryButton
                label={catalog.continue}
                palette={palette}
                disabled={!canContinue}
                busy={state.step === 'checking'}
                onPress={() => void flow.begin(matricule)}
              />
              {state.step === 'checking' ? (
                <Text style={[styles.hint, { color: palette.muted }]}>{catalog.checking}</Text>
              ) : null}
              <Failure failure={state.failure} palette={palette} />
            </View>
          ) : null}

          {state.step === 'password' ||
          state.step === 'secondFactor' ||
          state.step === 'submitting' ? (
            <View style={styles.field}>
              <Text style={[styles.label, { color: palette.muted }]}>{catalog.password}</Text>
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
                style={[
                  styles.input,
                  {
                    color: palette.text,
                    backgroundColor: palette.field,
                    borderColor: palette.border,
                  },
                ]}
              />

              {state.requiresSecondFactor ? (
                <>
                  <Text style={[styles.label, { color: palette.muted }]}>{catalog.code}</Text>
                  <Text style={[styles.hint, { color: palette.muted }]}>{catalog.codeHint}</Text>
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
                    style={[
                      styles.input,
                      {
                        color: palette.text,
                        backgroundColor: palette.field,
                        borderColor: palette.border,
                      },
                    ]}
                  />
                </>
              ) : null}

              <PrimaryButton
                label={catalog.submit}
                palette={palette}
                disabled={!canSubmit || busy}
                busy={state.step === 'submitting'}
                onPress={submit}
              />
              {state.step === 'submitting' ? (
                <Text style={[styles.hint, { color: palette.muted }]}>{catalog.submitting}</Text>
              ) : null}
              <Failure failure={state.failure} palette={palette} />
              {busy ? null : (
                <SecondaryButton label={catalog.back} palette={palette} onPress={back} />
              )}
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

interface Palette {
  readonly background: string
  readonly text: string
  readonly muted: string
  readonly field: string
  readonly border: string
  readonly accent: string
  readonly onAccent: string
  readonly danger: string
}

const LIGHT: Palette = {
  background: '#ffffff',
  text: '#11181c',
  muted: '#5c6670',
  field: '#f4f6f7',
  border: '#d6dde1',
  accent: '#0e6b3d',
  onAccent: '#ffffff',
  danger: '#a3231b',
}

const DARK: Palette = {
  background: '#0f1417',
  text: '#f2f5f6',
  muted: '#a3adb4',
  field: '#1a2226',
  border: '#2c383e',
  accent: '#4ac585',
  onAccent: '#062516',
  danger: '#ff8a80',
}

function Failure({ failure, palette }: { failure: SignInFailure | null; palette: Palette }) {
  if (failure === null) return null
  return (
    <Text accessibilityRole="alert" style={[styles.failure, { color: palette.danger }]}>
      {failureMessage[failure]}
    </Text>
  )
}

function PrimaryButton({
  label,
  palette,
  disabled,
  busy,
  onPress,
}: {
  label: string
  palette: Palette
  disabled: boolean
  busy: boolean
  onPress: () => void
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: palette.accent, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
      ]}
    >
      {busy ? (
        <ActivityIndicator color={palette.onAccent} />
      ) : (
        <Text style={[styles.buttonLabel, { color: palette.onAccent }]}>{label}</Text>
      )}
    </Pressable>
  )
}

function SecondaryButton({
  label,
  palette,
  onPress,
}: {
  label: string
  palette: Palette
  onPress: () => void
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.secondary}>
      <Text style={[styles.secondaryLabel, { color: palette.muted }]}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 32,
    gap: 8,
  },
  title: {
    fontSize: 32,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 17,
    marginBottom: 24,
  },
  field: {
    gap: 8,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    fontSize: 17,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  hint: {
    fontSize: 14,
    lineHeight: 20,
  },
  failure: {
    fontSize: 14,
    lineHeight: 20,
  },
  button: {
    alignItems: 'center',
    borderRadius: 12,
    justifyContent: 'center',
    marginTop: 8,
    minHeight: 52,
    paddingHorizontal: 16,
  },
  buttonLabel: {
    fontSize: 17,
    fontWeight: '600',
  },
  secondary: {
    alignItems: 'center',
    minHeight: 44,
    justifyContent: 'center',
  },
  secondaryLabel: {
    fontSize: 16,
  },
})
