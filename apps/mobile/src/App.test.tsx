/** @vitest-environment happy-dom */
import {
  CACHE_OWNER_KEY,
  CACHE_STORAGE_KEY,
  createQueryClient,
  createQueryPersistence,
  createStudentKeys,
  type KeyValueStore,
} from '@progres/hooks'
import { messages } from '@progres/i18n'
import {
  Children,
  Component,
  act,
  createContext,
  createElement,
  isValidElement,
  useContext,
  useEffect,
  useState,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SESSION_KEY, type SecureStorage } from './session/secureSessionStore'
import { flattenStyle } from './test/elementTree'
import { CURRENT, UUID, identity } from './test/fixtures'

/** Minimal DOM handle typed without adding the DOM lib to the React Native tsconfig. */
interface DomElement {
  textContent: string | null
  querySelector(selector: string): DomElement | null
  querySelectorAll(selector: string): Iterable<DomElement>
  click(): void
  remove(): void
}

interface DomDocument {
  createElement(tag: string): DomElement
  body: { appendChild(node: DomElement): void }
}

const domDocument = (): DomDocument =>
  (globalThis as unknown as { readonly document: DomDocument }).document

const setActEnvironment = (value: boolean): void => {
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    value
}

/** Shared in-memory stores backing the mocked Expo modules across dynamic `App` imports. */
const secureEntries = new Map<string, string>()
const kvEntries = new Map<string, string>()

const mockSecureStorage: SecureStorage = {
  getItemAsync: async (key) => secureEntries.get(key) ?? null,
  setItemAsync: async (key, value) => {
    secureEntries.set(key, value)
  },
  deleteItemAsync: async (key) => {
    secureEntries.delete(key)
  },
}

const mockKeyValueStore: KeyValueStore = {
  getItem: (key) => kvEntries.get(key) ?? null,
  setItem: (key, value) => {
    kvEntries.set(key, value)
  },
  removeItem: (key) => {
    kvEntries.delete(key)
  },
}

interface NavEntry {
  readonly name: string
  readonly params?: Record<string, unknown>
}

interface NavApi {
  navigate(name: string, params?: Record<string, unknown>): void
  push(name: string, params?: Record<string, unknown>): void
  goBack(): void
}

/** Test controller exposed by the mocked native-stack navigator to drive route transitions. */
let stackControl: {
  navigate: (name: string, params?: Record<string, unknown>) => void
  current: () => string | null
} | null = null

/** Optional child element injected inside NavigationContainer so a test can read AppServicesContext. */
let containerProbe: ReactElement | null = null

const MockNavContext = createContext<NavApi>({
  navigate: () => undefined,
  push: () => undefined,
  goBack: () => undefined,
})

interface ScreenProps {
  readonly name: string
  readonly component?: ComponentType<{ navigation: NavApi; route: NavEntry }>
  readonly children?: ((props: { navigation: NavApi; route: NavEntry }) => ReactNode) | ReactNode
}

const collectScreens = (nodes: ReactNode): ReactElement<ScreenProps>[] => {
  const out: ReactElement<ScreenProps>[] = []
  Children.forEach(nodes, (child) => {
    if (Array.isArray(child)) {
      out.push(...collectScreens(child))
      return
    }
    if (isValidElement<ScreenProps>(child) && typeof child.props.name === 'string') {
      out.push(child)
    }
  })
  return out
}

vi.mock('react-native', () => {
  const host =
    (tag: string) =>
    ({ children, testID, onPress }: { children?: ReactNode; testID?: string; onPress?: () => void }) =>
      createElement(
        tag,
        {
          ...(testID === undefined ? {} : { 'data-testid': testID }),
          ...(onPress === undefined ? {} : { onClick: onPress }),
        },
        children,
      )

  return {
    View: host('div'),
    ScrollView: host('div'),
    Text: host('span'),
    Pressable: host('button'),
    Image: () => createElement('img'),
    ActivityIndicator: () => createElement('div', { 'data-testid': 'activity-indicator' }),
    TextInput: () => createElement('input'),
    KeyboardAvoidingView: host('div'),
    StyleSheet: {
      create: <T,>(styles: T): T => styles,
      flatten: flattenStyle,
      hairlineWidth: 1,
    },
    Platform: { OS: 'android' },
    useColorScheme: () => 'light',
  }
})

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
  SafeAreaView: ({ children, testID }: { children?: ReactNode; testID?: string }) =>
    createElement('div', testID === undefined ? null : { 'data-testid': testID }, children),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}))

/** What the App last asked of the parts it does not draw itself. */
const asked = vi.hoisted(() => ({ statusBar: null as unknown, screenOptions: null as unknown }))

vi.mock('expo-status-bar', () => ({
  StatusBar: ({ style }: { style: unknown }) => {
    asked.statusBar = style
    return null
  },
}))

const loadFonts = vi.hoisted(() => vi.fn<() => Promise<void>>())
vi.mock('expo-font', () => ({ loadAsync: loadFonts }))

vi.mock('@react-navigation/native', () => ({
  DefaultTheme: { fonts: {} },
  NavigationContainer: ({ children }: { children?: ReactNode }) =>
    createElement('div', { 'data-testid': 'nav-container' }, containerProbe, children),
  useNavigation: () => useContext(MockNavContext),
}))

vi.mock('@react-navigation/native-stack', () => ({
  createNativeStackNavigator: () => {
    const Screen = (_props: ScreenProps): ReactElement | null => null
    const Navigator = ({ children, screenOptions }: { children?: ReactNode; screenOptions?: unknown }) => {
      asked.screenOptions = screenOptions
      const screens = collectScreens(children)
      const [history, setHistory] = useState<readonly NavEntry[]>(() =>
        screens[0] === undefined ? [] : [{ name: screens[0].props.name }],
      )

      const active =
        history.length > 0 && screens.some((screen) => screen.props.name === history.at(-1)?.name)
          ? (history.at(-1) as NavEntry)
          : screens[0] === undefined
            ? null
            : { name: screens[0].props.name }

      const navigate = (name: string, params?: Record<string, unknown>) => {
        setHistory((prev) => [...prev, params === undefined ? { name } : { name, params }])
      }
      const goBack = () => {
        setHistory((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev))
      }

      const api: NavApi = { navigate, push: navigate, goBack }
      stackControl = {
        navigate,
        current: () => active?.name ?? null,
      }

      if (active === null) return null
      const screen = screens.find((entry) => entry.props.name === active.name)
      if (screen === undefined) return null

      let content: ReactNode = null
      if (typeof screen.props.children === 'function') {
        content = screen.props.children({ navigation: api, route: active })
      } else if (screen.props.component !== undefined) {
        const ScreenComponent = screen.props.component
        content = createElement(ScreenComponent, { navigation: api, route: active })
      }

      return createElement(MockNavContext.Provider, { value: api }, content)
    }

    return { Navigator, Screen }
  },
}))

vi.mock('@react-navigation/bottom-tabs', () => ({
  createBottomTabNavigator: () => {
    const Screen = (_props: ScreenProps): ReactElement | null => null
    const Navigator = ({ children }: { children?: ReactNode }) => {
      const screens = collectScreens(children)
      const first = screens[0]
      if (first === undefined || first.props.component === undefined) return null
      const TabComponent = first.props.component
      const nav = useContext(MockNavContext)
      return createElement(TabComponent, { navigation: nav, route: { name: first.props.name } })
    }
    return { Navigator, Screen }
  },
}))

vi.mock('./i18n/pluralRules', () => ({
  pluralRulesReady: Promise.resolve(),
}))

vi.mock('./session/expoSecureStorage', () => ({
  expoSecureStorage: mockSecureStorage,
}))

vi.mock('./cache/expoSqliteStore', () => ({
  expoKeyValueStore: mockKeyValueStore,
}))

class CaptureBoundary extends Component<
  { readonly children: ReactNode; readonly onError: (error: Error) => void },
  { readonly error: Error | null }
> {
  override state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  override componentDidCatch(error: Error) {
    this.props.onError(error)
  }

  override render() {
    if (this.state.error !== null) {
      return createElement('div', { 'data-testid': 'error-boundary' }, this.state.error.message)
    }
    return this.props.children
  }
}

/** A valid, far-future JWT so tokenAuth accepts the seeded session without expiring it. */
const fakeJwt = (): string => {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
  const payload = Buffer.from(
    JSON.stringify({ uuid: UUID, exp: Math.floor(Date.now() / 1000) + 3600 * 24 }),
  ).toString('base64url')
  return `${header}.${payload}.sig`
}

const seedLiveSession = (): void => {
  secureEntries.set(
    SESSION_KEY,
    JSON.stringify({
      identity: { ...identity(UUID), expiresAt: Date.now() + 3600_000 * 24 },
      credential: fakeJwt(),
    }),
  )
}

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })

/** Answers every MESRS read the shell and academic screens issue with valid wire shapes. */
const installFetchStub = (): void => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request): Promise<Response> => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (url.includes('/individu')) {
        return jsonResponse({
          id: 7,
          nomLatin: 'BEN ALI',
          nomArabe: 'بن علي',
          prenomLatin: 'AMINA',
          prenomArabe: 'أمينة',
          dateNaissance: '12/03/2004',
          lieuNaissance: 'Alger',
          lieuNaissanceArabe: 'الجزائر',
          nss: null,
          accepter_cgu: true,
        })
      }
      if (url.endsWith('/dias')) {
        return jsonResponse([
          {
            id: 12,
            uuid: '00000000-0000-4000-8000-000000000012',
            anneeAcademiqueCode: CURRENT,
            niveauId: 3,
            ouvertureOffreFormationId: 9,
            niveauLibelleLongLt: 'Licence 3',
            niveauLibelleLongAr: 'ليسانس 3',
            ofLlDomaine: 'Mathématiques et informatique',
            ofLlDomaineArabe: 'الرياضيات والإعلام الآلي',
            ofLlFiliere: 'Informatique',
            ofLlFiliereArabe: 'الإعلام الآلي',
            llEtablissementLatin: 'Université d’Alger',
            llEtablissementArabe: 'جامعة الجزائر',
          },
        ])
      }
      if (url.includes('/AnneeAcademiqueEncours')) {
        return jsonResponse({ id: 4, code: CURRENT })
      }
      if (url.includes('/bannerInformations')) {
        return jsonResponse([])
      }
      if (url.includes('/image/')) {
        return new Response(null, { status: 204 })
      }
      if (url.includes('/seanceEmploi/')) {
        return jsonResponse([
          {
            id: 1,
            jourId: 1,
            plageHoraireHeureDebut: '08:00',
            plageHoraireHeureFin: '09:30',
            matiere: 'Algorithmique',
            refLieuDesignation: 'B12',
          },
        ])
      }
      if (url.includes('/periodes')) {
        return jsonResponse([{ id: 10, libelleLongLt: 'Semestre 1', libelleLongAr: 'السداسي 1' }])
      }
      if (url.includes('/noteExamens')) {
        return jsonResponse([
          {
            rattachementMcId: 101,
            idPeriode: 10,
            mcLibelleFr: 'Algorithmique',
            mcLibelleAr: 'الخوارزميات',
            rattachementMcCoefficient: 3,
            noteExamen: 14.5,
            autorisationDemandeRecours: true,
          },
        ])
      }
      if (url.includes('/notesCC')) {
        return jsonResponse([])
      }
      if (url.includes('/Examens/')) {
        return jsonResponse([])
      }
      if (url.includes('/periode/bilans')) {
        return jsonResponse([])
      }
      if (url.includes('/annuel/bilan')) {
        return jsonResponse([])
      }
      if (url.includes('/demandeTransport/')) {
        return jsonResponse([])
      }
      if (url.includes('/getCardeTransportSetram/')) {
        return jsonResponse([])
      }
      if (url.includes('/wilayaInscription/')) {
        return jsonResponse('Alger')
      }
      if (url.includes('/quitus')) {
        return jsonResponse([
          {
            sit_dep: 'Non concerné',
            sit_bib_fac: 'Non concerné',
            sit_bib_univ: 'Non concerné',
            sit_res: 'Non concerné',
            sit_sco: 'Non concerné',
          },
        ])
      }
      if (url.includes('/demandesHebregement')) {
        return jsonResponse([])
      }
      return jsonResponse([])
    }),
  )
}

const flush = async (turns = 4, shouldStop?: () => boolean): Promise<void> => {
  for (let i = 0; i < turns; i += 1) {
    if (shouldStop?.()) return
    await act(async () => {
      await Promise.resolve()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

interface MountedApp {
  readonly container: DomElement
  readonly errors: Error[]
  readonly consoleErrors: string[]
  unmount(): Promise<void>
}

const mountApp = async (): Promise<MountedApp> => {
  vi.resetModules()
  const { App } = await import('./App')
  const container = domDocument().createElement('div')
  domDocument().body.appendChild(container)
  const root: Root = createRoot(container)
  const errors: Error[] = []
  const consoleErrors: string[] = []
  const errorSpy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    const line = args.map((part) => (part instanceof Error ? part.message : String(part))).join(' ')
    consoleErrors.push(line)
    // React 19's `act()` otherwise keeps flushing a passive-effect loop indefinitely.
    if (line.includes('Maximum update depth exceeded') && !line.includes('CaptureBoundary')) {
      throw new Error(line)
    }
  })

  await act(async () => {
    root.render(
      createElement(
        CaptureBoundary,
        {
          onError: (error: Error) => errors.push(error),
          children: createElement(App),
        },
      ),
    )
  })
  await flush(5)

  return {
    container,
    errors,
    consoleErrors,
    unmount: async () => {
      await act(async () => {
        root.unmount()
      })
      container.remove()
      errorSpy.mockRestore()
    },
  }
}

const renderLoopErrors = (mounted: MountedApp): string[] =>
  [...mounted.consoleErrors, ...mounted.errors.map((error) => error.message)].filter(
    (line) =>
      line.includes('Cannot update a component') ||
      line.includes('Maximum update depth exceeded'),
  )

describe('App shell hosting academic and service screens (#53)', () => {
  beforeEach(() => {
    setActEnvironment(true)
    secureEntries.clear()
    kvEntries.clear()
    stackControl = null
    containerProbe = null
    loadFonts.mockReset().mockResolvedValue(undefined)
    installFetchStub()
  })

  afterEach(() => {
    containerProbe = null
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    setActEnvironment(false)
  })

  it('keeps the first screen behind the splash until the bundled fonts are ready', async () => {
    seedLiveSession()
    const fonts = Promise.withResolvers<void>()
    loadFonts.mockReturnValue(fonts.promise)

    const mounted = await mountApp()
    try {
      expect(mounted.container.querySelector('[data-testid="activity-indicator"]')).not.toBeNull()
      expect(mounted.container.querySelector('[data-testid="nav-container"]')).toBeNull()

      fonts.resolve()
      await flush()

      expect(mounted.container.querySelector('[data-testid="nav-container"]')).not.toBeNull()
    } finally {
      await mounted.unmount()
    }
  })

  it('opens the app with system fonts if a bundled face fails to load', async () => {
    seedLiveSession()
    loadFonts.mockRejectedValueOnce(new Error('Unable to load bundled font'))

    const mounted = await mountApp()
    try {
      expect(mounted.container.querySelector('[data-testid="nav-container"]')).not.toBeNull()
      expect(mounted.errors).toEqual([])
    } finally {
      await mounted.unmount()
    }
  })

  it('lets a student choose the language before signing in, and opens in it the next time', async () => {
    const first = await mountApp()
    try {
      expect(first.container.textContent).toContain(messages.fr.signIn.title)

      const arabic = [...first.container.querySelectorAll('button')].find(
        (button) => button.textContent === 'العربية',
      )
      await act(async () => arabic?.click())
      await flush()

      expect(first.container.textContent).toContain(messages.ar.signIn.title)
      expect(first.container.textContent).toContain(messages.ar.signIn.phoneNotice)
      expect(first.container.textContent).not.toContain(messages.fr.signIn.title)
    } finally {
      await first.unmount()
    }

    const second = await mountApp()
    try {
      expect(second.container.textContent).toContain(messages.ar.signIn.title)
    } finally {
      await second.unmount()
    }
  })

  it.each([
    ['timetable', undefined, messages.fr.timetable.title],
    ['notes', undefined, messages.fr.notes.title],
    ['releve', undefined, messages.fr.releve.title],
    ['transport', undefined, messages.fr.transport.title],
    ['quitus', undefined, messages.fr.discharge.title],
    ['examSchedule', undefined, messages.fr.examSchedule.title],
    ['gradeDetail', { moduleId: '101' }, messages.fr.gradeDetail.title],
    ['appeal', { moduleId: '101' }, messages.fr.gradeDetail.appealTitle],
    ['situation', undefined, messages.fr.situation.title],
    ['hebergement', undefined, messages.fr.hebergement.title],
  ] as const)(
    'opens %s inside the real App shell without updating App during render or looping',
    async (route, params, expectedText) => {
      seedLiveSession()
      const mounted = await mountApp()
      try {
        expect(stackControl).not.toBeNull()
        await act(async () => {
          stackControl?.navigate(route, params === undefined ? undefined : { ...params })
        })
        await flush(4, () => renderLoopErrors(mounted).length > 0)

        expect(renderLoopErrors(mounted)).toEqual([])
        expect(mounted.errors).toEqual([])
        expect(mounted.container.textContent).toContain(expectedText)
      } finally {
        await mounted.unmount()
      }
    },
  )

  it('opens academic screens in Saved copy mode without updating App during render or looping', async () => {
    const seedClient = createQueryClient()
    const keys = createStudentKeys(UUID)
    const savedAt = Date.parse('2026-10-27T10:00:00Z')
    seedClient.setQueryData(
      keys.enrollments(),
      [
        {
          id: 12,
          uuid: '00000000-0000-4000-8000-000000000012',
          yearCode: CURRENT,
          level: { fr: 'Licence 3', ar: 'ليسانس 3' },
          offer: { id: 9, levelId: 3 },
          program: {
            domain: { fr: 'Mathématiques et informatique', ar: 'الرياضيات والإعلام الآلي' },
            field: { fr: 'Informatique', ar: 'الإعلام الآلي' },
            speciality: null,
          },
          institution: { fr: 'Université d’Alger', ar: 'جامعة الجزائر' },
        },
      ],
      { updatedAt: savedAt },
    )
    seedClient.setQueryData(keys.currentYear(), { id: 4, code: CURRENT }, { updatedAt: savedAt })
    const persistence = createQueryPersistence({ queryClient: seedClient, store: mockKeyValueStore })
    await persistence.save()
    kvEntries.set(CACHE_OWNER_KEY, UUID)
    expect(kvEntries.has(CACHE_STORAGE_KEY)).toBe(true)

    const mounted = await mountApp()
    try {
      expect(stackControl).not.toBeNull()
      expect(mounted.container.textContent).toContain(messages.fr.savedCopy.signIn)
      // The dark banner sits under the clock and clears it, so the header below must not clear it again.
      expect(asked).toEqual({
        statusBar: 'light',
        screenOptions: { unstable_headerInsets: { top: false } },
      })

      for (const route of ['timetable', 'notes', 'releve', 'transport', 'quitus'] as const) {
        if (renderLoopErrors(mounted).length > 0) break
        await act(async () => {
          stackControl?.navigate(route)
        })
        await flush(3, () => renderLoopErrors(mounted).length > 0)
      }

      expect(renderLoopErrors(mounted)).toEqual([])
      expect(mounted.errors).toEqual([])
      expect(mounted.container.textContent).toContain(messages.fr.savedCopy.signIn)
    } finally {
      await mounted.unmount()
    }
  })

  it('drops the Saved copy banner if the cache is wiped while status is saved', async () => {
    const seedClient = createQueryClient()
    const keys = createStudentKeys(UUID)
    const savedAt = Date.parse('2026-10-27T10:00:00Z')
    seedClient.setQueryData(keys.currentYear(), { id: 4, code: CURRENT }, { updatedAt: savedAt })
    const persistence = createQueryPersistence({ queryClient: seedClient, store: mockKeyValueStore })
    await persistence.save()
    kvEntries.set(CACHE_OWNER_KEY, UUID)

    vi.resetModules()
    const { App } = await import('./App')
    const { useAppServices } = await import('./appContext')

    let clearCache: (() => void) | null = null
    const Probe = () => {
      const { queryClient } = useAppServices()
      useEffect(() => {
        clearCache = () => queryClient.clear()
      }, [queryClient])
      return null
    }
    containerProbe = createElement(Probe)

    const container = domDocument().createElement('div')
    domDocument().body.appendChild(container)
    const root: Root = createRoot(container)
    const errors: Error[] = []
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    await act(async () => {
      root.render(
        createElement(CaptureBoundary, {
          onError: (error: Error) => errors.push(error),
          children: createElement(App),
        }),
      )
    })
    await flush(10)
    expect(container.textContent).toContain(messages.fr.savedCopy.signIn)
    expect(clearCache).not.toBeNull()

    await act(async () => {
      clearCache?.()
    })
    await flush(6)

    expect(container.textContent).not.toContain(messages.fr.savedCopy.signIn)
    expect(container.textContent).toContain(messages.fr.signIn.title)
    expect(asked).toEqual({ statusBar: 'auto', screenOptions: {} })
    // With the banner gone, the sign-in screen has to clear the clock itself.
    expect(container.querySelector('[data-testid="guide:status-land"]')).not.toBeNull()
    expect(errors).toEqual([])

    await act(async () => {
      root.unmount()
    })
    container.remove()
    errorSpy.mockRestore()
  })
})
