import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import {
  DefaultTheme,
  NavigationContainer,
  type NavigatorScreenParams,
  useNavigation,
} from '@react-navigation/native'
import {
  createNativeStackNavigator,
  type NativeStackNavigationProp,
} from '@react-navigation/native-stack'
import type { ProgresClient } from '@progres/client'
import { guideColours } from '@progres/guide-map'
import { createQueryClient } from '@progres/hooks'
import { DEFAULT_LOCALE, direction, messages, type Locale } from '@progres/i18n'
import { QueryClientProvider } from '@tanstack/react-query'
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ComponentType,
  type ReactElement,
} from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context'
import { loadAsync as loadFonts } from 'expo-font'
import { StatusBar } from 'expo-status-bar'
import { AppServicesContext, NavigationContext, StatusBarCovered, type AppServices } from './appContext'
import { expoKeyValueStore } from './cache/expoSqliteStore'
import { createMobileShell, type ShellStatus } from './cache/mobileShell'
import { savedCopyUpdatedAt } from './cache/savedCopy'
import { createMobileYearSelection, logoutThenForgetYear } from './cache/yearSelection'
import { createMobileClient } from './client'
import { SavedCopyBanner } from './components/SavedCopyBanner'
import { ScreenErrorBoundary } from './components/ScreenStates'
import { GuideFontsAvailable } from './components/Text'
import { guideFontAssets } from './guideFonts'
import { createLanguageSwitch, createLocalePreference } from './i18n/locale'
import { pluralRulesReady } from './i18n/pluralRules'
import {
  ENROLLMENTS_ROUTE,
  ROOT_ROUTE,
  SCREEN_ROUTES,
  SIGN_IN_ROUTE,
  TAB_ROUTES,
  isBuiltRoute,
  screenTitle,
  tabTitle,
  academicTitle,
  type MobileRoute,
  type ScreenRoute,
  type TabRoute,
} from './navigation'
import { AppealScreen } from './screens/AppealScreen'
import { CardsScreen } from './screens/CardsScreen'
import { ExamScheduleScreen } from './screens/ExamScheduleScreen'
import { GradeDetailScreen } from './screens/GradeDetailScreen'
import { EnrollmentsScreen } from './screens/EnrollmentsScreen'
import { HebergementScreen } from './screens/HebergementScreen'
import { HomeScreen } from './screens/HomeScreen'
import { NotesScreen } from './screens/NotesScreen'
import { ProfileScreen } from './screens/ProfileScreen'
import { QuitusScreen } from './screens/QuitusScreen'
import { ReleveScreen } from './screens/ReleveScreen'
import { CguScreen } from './screens/CguScreen'
import { destinationGate } from './screens/cgu'
import { SignInScreen } from './screens/SignInScreen'
import { SituationScreen } from './screens/SituationScreen'
import { TimetableScreen } from './screens/TimetableScreen'
import { CapsuleTabBar } from './components/CapsuleTabBar'
import { TransportScreen } from './screens/TransportScreen'
import { expoSecureStorage } from './session/expoSecureStorage'
import { guideFontFamily, useGuideMode } from './theme'

export type TabParamList = Record<TabRoute, undefined>

export type RootStackParamList = {
  destinations: NavigatorScreenParams<TabParamList> | undefined
  signIn: undefined
  enrollments: undefined
  timetable: undefined
  examSchedule: undefined
  notes: undefined
  gradeDetail: { readonly moduleId: string }
  appeal: { readonly moduleId: string }
} & Record<ScreenRoute, undefined>

const Tabs = createBottomTabNavigator<TabParamList>()
const Stack = createNativeStackNavigator<RootStackParamList>()

const TAB_SCREENS: Record<TabRoute, () => ReactElement> = {
  home: HomeScreen,
  cards: CardsScreen,
  profile: ProfileScreen,
}

const SCREENS: Record<
  ScreenRoute,
  ComponentType<{ client: ProgresClient; locale?: Locale }>
> = {
  releve: ReleveScreen,
  situation: SituationScreen,
  quitus: QuitusScreen,
  transport: TransportScreen,
  hebergement: HebergementScreen,
}

/**
 * The tab navigator plus the one route switch a screen has. A route whose screen has not
 * shipped yet is never offered as a control, so `open` is only called with a built route.
 */
function Destinations({ locale }: { readonly locale: Locale }) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>()
  const insets = useSafeAreaInsets()
  const open = useCallback(
    (route: MobileRoute) => {
      if (!isBuiltRoute(route)) return
      if (route === 'home' || route === 'cards' || route === 'profile') {
        navigation.navigate(ROOT_ROUTE, { screen: route })
        return
      }
      // A grade detail and an appeal name a module, so they are opened from the notes list,
      // never from a tab shortcut.
      if (route === 'gradeDetail' || route === 'appeal') return
      navigation.navigate(route)
    },
    [navigation],
  )

  return (
    <NavigationContext.Provider value={{ open }}>
      <Tabs.Navigator
        screenOptions={{ headerShown: false }}
        // The web's floating capsule bar, drawn the same way on the phone.
        tabBar={({ state, descriptors, navigation: tabs }) => (
          <CapsuleTabBar
            tabs={state.routes.map((route) => ({
              key: route.key,
              name: route.name as TabRoute,
              title: descriptors[route.key]?.options.title ?? route.name,
            }))}
            focused={state.index}
            bottomInset={insets.bottom}
            onPress={(index) => {
              const route = state.routes[index]
              if (route === undefined) return
              const event = tabs.emit({ type: 'tabPress', target: route.key, canPreventDefault: true })
              if (index !== state.index && !event.defaultPrevented) tabs.navigate(route.name)
            }}
          />
        )}
      >
        {TAB_ROUTES.map((route) => {
          const TabScreen = TAB_SCREENS[route]
          return (
            <Tabs.Screen
              key={route}
              name={route}
              options={{ title: tabTitle(route, locale) }}
            >
              {() => (
                <ScreenErrorBoundary locale={locale}>
                  <TabScreen />
                </ScreenErrorBoundary>
              )}
            </Tabs.Screen>
          )
        })}
      </Tabs.Navigator>
    </NavigationContext.Provider>
  )
}

const client: ProgresClient = createMobileClient(expoSecureStorage)

/** One cache for the app: the Saved copy is hydrated into it, then read by every screen. */
const queryClient = createQueryClient()

/** `saved` is the mobile-only Saved copy: the session ended and the cache is still readable. */
type Status = ShellStatus

export function App() {
  const [status, setStatus] = useState<Status>('restoring')
  /** The plural polyfill must exist before the first formatted count is drawn. */
  const [pluralsReady, setPluralsReady] = useState(false)
  const [fontStatus, setFontStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  const [localeReady, setLocaleReady] = useState(false)
  /** The live session's terms decision: the destinations stay unmounted until it is accepted. */
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [, setCacheVersion] = useState(0)
  // The language is the whole app's: the choice in Profil or on sign-in changes these labels and the root
  // View's direction in the same tick, with no reload and no RN `forceRTL` restart.
  const [locale, setLocale] = useState<Locale>(DEFAULT_LOCALE)
  const mode = useGuideMode()
  const colours = guideColours[mode]
  const fontsAvailable = fontStatus === 'ready'
  const navigationTheme = useMemo(() => {
    const script = locale === 'ar' ? 'arabic' : 'latin'
    return {
      dark: mode === 'dark',
      colors: {
        primary: colours.action,
        background: colours.ground,
        card: colours.surface,
        text: colours.ink,
        border: colours.rule,
        notification: colours['error-ink'],
      },
      fonts: fontsAvailable
        ? ({
            regular: { fontFamily: guideFontFamily(script, 500), fontWeight: '500' },
            medium: { fontFamily: guideFontFamily(script, 600), fontWeight: '600' },
            bold: { fontFamily: guideFontFamily(script, 700), fontWeight: '700' },
            heavy: { fontFamily: guideFontFamily(script, 800), fontWeight: '800' },
          } as const)
        : DefaultTheme.fonts,
    }
  }, [colours, fontsAvailable, locale, mode])
  const language = useMemo(
    () =>
      createLanguageSwitch({
        preference: createLocalePreference(expoKeyValueStore),
        onChange: (state) => setLocale(state.locale),
      }),
    [],
  )
  const yearSelection = useMemo(() => createMobileYearSelection(expoKeyValueStore), [])
  // The lifecycle lives in a plain module, so a failed restart is testable without React.
  const shell = useMemo(() => {
    const base = createMobileShell({
      client,
      store: expoKeyValueStore,
      queryClient,
      onStatus: setStatus,
    })
    return {
      ...base,
      logout: () => logoutThenForgetYear(() => base.logout(), yearSelection),
    }
  }, [yearSelection])

  useEffect(() => {
    void pluralRulesReady.then(() => setPluralsReady(true))
  }, [])

  useEffect(() => {
    let active = true
    void loadFonts(guideFontAssets).then(
      () => {
        if (active) setFontStatus('ready')
      },
      () => {
        if (active) setFontStatus('unavailable')
      },
    )
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    void language.load().then(() => setLocaleReady(true))
  }, [language])

  useEffect(() => {
    void shell.boot()
    return () => shell.dispose()
  }, [shell])

  // A new session asks again: only the live session that accepted may show the destinations.
  useEffect(() => {
    if (status !== 'signedIn') setTermsAccepted(false)
  }, [status])

  // The date is read from the cache itself, never from a uuid a screen supplies (ADR 0004).
  const savedAt = status === 'saved' ? savedCopyUpdatedAt(queryClient) : null

  useEffect(() => {
    if (status !== 'saved') return
    let last = savedCopyUpdatedAt(queryClient)
    let scheduled = false
    let active = true

    const sync = (): void => {
      if (!active) return
      const next = savedCopyUpdatedAt(queryClient)
      if (next === last) return
      last = next
      setCacheVersion((version) => version + 1)
    }

    // Only a wipe or a written entry can change the Saved copy date; observer events
    // (`observerOptionsUpdated`, etc.) and pending queries built by `useQuery` during a
    // screen's render never can, and deferring via microtask keeps App out of any screen's
    // render phase (#53).
    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== 'added' && event.type !== 'removed' && event.type !== 'updated') return
      if (event.type === 'added' && event.query.state.status !== 'success') return
      if (scheduled) return
      scheduled = true
      queueMicrotask(() => {
        scheduled = false
        sync()
      })
    })

    if (last !== savedAt) setCacheVersion((version) => version + 1)

    return () => {
      active = false
      unsubscribe()
    }
  }, [status, savedAt])

  // A stable identity: the sign-in screen's effect must not fire the restart twice.
  const signIn = useCallback(() => {
    void shell.signIn()
  }, [shell])
  const dismissSavedCopy = useCallback(() => shell.dismissSavedCopy(), [shell])
  const acceptTerms = useCallback(() => setTermsAccepted(true), [])

  const services = useMemo<AppServices>(
    () => ({
      client,
      queryClient,
      shell,
      store: expoKeyValueStore,
      yearSelection,
      language,
      status,
    }),
    [shell, yearSelection, language, status],
  )

  const dir = direction(locale)
  /** A screen that throws while it renders shows the error state with a retry, not a blank app. */
  const guarded = (screen: ReactElement) => (
    <ScreenErrorBoundary locale={locale}>{screen}</ScreenErrorBoundary>
  )

  if (status === 'restoring' || !pluralsReady || !localeReady || fontStatus === 'loading') {
    return (
      <SafeAreaProvider>
        <View style={[styles.splash, { backgroundColor: colours.ground }]}>
          <ActivityIndicator color={colours.ink} />
        </View>
      </SafeAreaProvider>
    )
  }

  const gate = destinationGate(status, termsAccepted)
  const showDestinations = status === 'signedIn' || savedAt !== null

  const content = (
    <SafeAreaProvider>
      <View style={[styles.root, { backgroundColor: colours.ground, direction: dir }]}>
        {/* The Saved copy banner is dark in both themes, and the clock sits on it. */}
        <StatusBar style={savedAt === null ? 'auto' : 'light'} />
        {savedAt === null ? null : (
          <SavedCopyBanner updatedAt={savedAt} onSignIn={dismissSavedCopy} locale={locale} />
        )}
        <AppServicesContext.Provider value={services}>
          <QueryClientProvider client={queryClient}>
            {gate === 'gate' ? (
              <CguScreen client={client} locale={locale} onAccepted={acceptTerms} />
            ) : (
              <NavigationContainer theme={navigationTheme} direction={dir}>
              {/* The banner already clears the status bar, so a header under it must not. */}
              <Stack.Navigator
                screenOptions={savedAt === null ? {} : { unstable_headerInsets: { top: false } }}
              >
                {showDestinations
                  ? [
                      <Stack.Screen
                        key={ROOT_ROUTE}
                        name={ROOT_ROUTE}
                        options={{ headerShown: false }}
                      >
                        {() => <Destinations locale={locale} />}
                      </Stack.Screen>,
                      <Stack.Screen
                        key={ENROLLMENTS_ROUTE}
                        name={ENROLLMENTS_ROUTE}
                        options={{ title: messages[locale].enrollments.title }}
                      >
                        {() => guarded(<EnrollmentsScreen />)}
                      </Stack.Screen>,
                      ...SCREEN_ROUTES.map((route) => {
                        const Screen = SCREENS[route]
                        return (
                          <Stack.Screen
                            key={route}
                            name={route}
                            options={{ title: screenTitle(route, locale) }}
                          >
                            {() => guarded(<Screen client={client} locale={locale} />)}
                          </Stack.Screen>
                        )
                      }),
                      <Stack.Screen
                        key="timetable"
                        name="timetable"
                        options={{ title: academicTitle('timetable', locale) }}
                      >
                        {() => guarded(<TimetableScreen client={client} locale={locale} />)}
                      </Stack.Screen>,
                      <Stack.Screen
                        key="examSchedule"
                        name="examSchedule"
                        options={{ title: academicTitle('examSchedule', locale) }}
                      >
                        {() => guarded(<ExamScheduleScreen client={client} locale={locale} />)}
                      </Stack.Screen>,
                      <Stack.Screen
                        key="notes"
                        name="notes"
                        options={{ title: academicTitle('notes', locale) }}
                      >
                        {({ navigation }) =>
                          guarded(
                            <NotesScreen
                              client={client}
                              locale={locale}
                              onOpenModule={(moduleId) =>
                                navigation.push('gradeDetail', { moduleId })
                              }
                            />,
                          )
                        }
                      </Stack.Screen>,
                      <Stack.Screen
                        key="gradeDetail"
                        name="gradeDetail"
                        options={{ title: academicTitle('gradeDetail', locale) }}
                      >
                        {({ navigation, route }) =>
                          guarded(
                            <GradeDetailScreen
                              client={client}
                              locale={locale}
                              moduleId={route.params.moduleId}
                              onFileAppeal={(moduleId) => navigation.push('appeal', { moduleId })}
                              onBack={() => navigation.goBack()}
                            />,
                          )
                        }
                      </Stack.Screen>,
                      <Stack.Screen
                        key="appeal"
                        name="appeal"
                        options={{
                          title: academicTitle('appeal', locale),
                          presentation: 'modal',
                        }}
                      >
                        {({ navigation, route }) =>
                          guarded(
                            <AppealScreen
                              client={client}
                              locale={locale}
                              moduleId={route.params.moduleId}
                              onBack={() => navigation.goBack()}
                            />,
                          )
                        }
                      </Stack.Screen>,
                    ]
                  : [
                      <Stack.Screen
                        key={SIGN_IN_ROUTE}
                        name={SIGN_IN_ROUTE}
                        options={{ headerShown: false }}
                      >
                        {() => <SignInScreen client={client} locale={locale} onSignedIn={signIn} />}
                      </Stack.Screen>,
                    ]}
              </Stack.Navigator>
            </NavigationContainer>
            )}
          </QueryClientProvider>
        </AppServicesContext.Provider>
      </View>
    </SafeAreaProvider>
  )

  return (
    <GuideFontsAvailable.Provider value={fontsAvailable}>
      <StatusBarCovered.Provider value={savedAt !== null}>{content}</StatusBarCovered.Provider>
    </GuideFontsAvailable.Provider>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  splash: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
})
