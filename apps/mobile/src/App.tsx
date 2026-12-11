import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import {
  NavigationContainer,
  type NavigatorScreenParams,
  useNavigation,
} from '@react-navigation/native'
import {
  createNativeStackNavigator,
  type NativeStackNavigationProp,
} from '@react-navigation/native-stack'
import type { ProgresClient } from '@progres/client'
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
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { StatusBar } from 'expo-status-bar'
import { AppServicesContext, NavigationContext, type AppServices } from './appContext'
import { expoKeyValueStore } from './cache/expoSqliteStore'
import { createMobileShell, type ShellStatus } from './cache/mobileShell'
import { savedCopyUpdatedAt } from './cache/savedCopy'
import { createMobileYearSelection, logoutThenForgetYear } from './cache/yearSelection'
import { createMobileClient } from './client'
import { SavedCopyBanner } from './components/SavedCopyBanner'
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
import { TransportScreen } from './screens/TransportScreen'
import { expoSecureStorage } from './session/expoSecureStorage'
import { colours } from './theme'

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
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colours.green,
        }}
      >
        {TAB_ROUTES.map((route) => (
          <Tabs.Screen
            key={route}
            name={route}
            component={TAB_SCREENS[route]}
            options={{ title: tabTitle(route, locale) }}
          />
        ))}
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
  /** The live session's terms decision: the destinations stay unmounted until it is accepted. */
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [, setCacheVersion] = useState(0)
  // The language is the whole app's: the switch in Profil changes these labels and the root
  // View's direction in the same tick, with no reload and no RN `forceRTL` restart.
  const [locale, setLocale] = useState<Locale>(DEFAULT_LOCALE)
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
    void language.load()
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

  if (status === 'restoring' || !pluralsReady) {
    return (
      <SafeAreaProvider>
        <View style={styles.splash}>
          <ActivityIndicator />
        </View>
      </SafeAreaProvider>
    )
  }

  const gate = destinationGate(status, termsAccepted)
  const showDestinations = status === 'signedIn' || savedAt !== null

  return (
    <SafeAreaProvider>
      <View style={[styles.root, { direction: dir }]}>
        <StatusBar style="auto" />
        {savedAt === null ? null : (
          <SavedCopyBanner updatedAt={savedAt} onSignIn={dismissSavedCopy} locale={locale} />
        )}
        <AppServicesContext.Provider value={services}>
          <QueryClientProvider client={queryClient}>
            {gate === 'gate' ? (
              <CguScreen client={client} locale={locale} onAccepted={acceptTerms} />
            ) : (
              <NavigationContainer>
              <Stack.Navigator>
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
                        component={EnrollmentsScreen}
                        options={{ title: messages[locale].enrollments.title }}
                      />,
                      ...SCREEN_ROUTES.map((route) => {
                        const Screen = SCREENS[route]
                        return (
                          <Stack.Screen
                            key={route}
                            name={route}
                            options={{ title: screenTitle(route, locale) }}
                          >
                            {() => <Screen client={client} locale={locale} />}
                          </Stack.Screen>
                        )
                      }),
                      <Stack.Screen
                        key="timetable"
                        name="timetable"
                        options={{ title: academicTitle('timetable', locale) }}
                      >
                        {() => <TimetableScreen client={client} locale={locale} />}
                      </Stack.Screen>,
                      <Stack.Screen
                        key="examSchedule"
                        name="examSchedule"
                        options={{ title: academicTitle('examSchedule', locale) }}
                      >
                        {() => <ExamScheduleScreen client={client} locale={locale} />}
                      </Stack.Screen>,
                      <Stack.Screen
                        key="notes"
                        name="notes"
                        options={{ title: academicTitle('notes', locale) }}
                      >
                        {({ navigation }) => (
                          <NotesScreen
                            client={client}
                            locale={locale}
                            onOpenModule={(moduleId) =>
                              navigation.push('gradeDetail', { moduleId })
                            }
                          />
                        )}
                      </Stack.Screen>,
                      <Stack.Screen
                        key="gradeDetail"
                        name="gradeDetail"
                        options={{ title: academicTitle('gradeDetail', locale) }}
                      >
                        {({ navigation, route }) => (
                          <GradeDetailScreen
                            client={client}
                            locale={locale}
                            moduleId={route.params.moduleId}
                            onFileAppeal={(moduleId) => navigation.push('appeal', { moduleId })}
                            onBack={() => navigation.goBack()}
                          />
                        )}
                      </Stack.Screen>,
                      <Stack.Screen
                        key="appeal"
                        name="appeal"
                        options={{
                          title: academicTitle('appeal', locale),
                          presentation: 'modal',
                        }}
                      >
                        {({ navigation, route }) => (
                          <AppealScreen
                            client={client}
                            locale={locale}
                            moduleId={route.params.moduleId}
                            onBack={() => navigation.goBack()}
                          />
                        )}
                      </Stack.Screen>,
                    ]
                  : [
                      <Stack.Screen
                        key={SIGN_IN_ROUTE}
                        name={SIGN_IN_ROUTE}
                        options={{ headerShown: false }}
                      >
                        {() => <SignInScreen client={client} onSignedIn={signIn} />}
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
}

const styles = StyleSheet.create({
  root: {
    backgroundColor: colours.page,
    flex: 1,
  },
  splash: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
})
