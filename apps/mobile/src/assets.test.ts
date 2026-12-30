import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createQueryClient, createStudentKeys, createYearSelectionStore } from '@progres/hooks'
import { messages } from '@progres/i18n'
import { guideColours, guideRadii, guideSpacing } from '@progres/guide-map'
import { describe, expect, it, vi } from 'vitest'
import { createMobileYearSelection } from './cache/yearSelection'
import { createMobileClient } from './client'
import { createLanguageSwitch, createLocalePreference } from './i18n/locale'
import { loadAccueil } from './screens/accueil'
import { loadCartes } from './screens/cartes'
import { createProfileController } from './screens/profile'
import { collectElements, flattenStyle, hookCursor } from './test/elementTree'
import { academicYear, announcement, current, memoryStore, student, UUID } from './test/fixtures'

/**
 * Screens run directly under Vitest, with hooks and React Native components stood in by
 * `test/elementTree.ts`, so no native runtime is needed.
 */
vi.mock('react', async () => {
  const { mockReactHooks } = await import('./test/elementTree')
  return mockReactHooks(await vi.importActual<typeof import('react')>('react'))
})

const appearance = vi.hoisted(() => ({ mode: 'light' as 'light' | 'dark' }))
vi.mock('react-native', async () => ({
  ...(await import('./test/elementTree')).createNativeNameMock(),
  useColorScheme: () => appearance.mode,
}))

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  SafeAreaProvider: 'SafeAreaProvider',
}))

import { AppServicesContext, NavigationContext, type AppServices } from './appContext'
import { StudentCard, type StudentCardProps } from './components/StudentCard'
import { HomeScreen } from './screens/HomeScreen'
import { ProfileScreen } from './screens/ProfileScreen'

const mobileRoot = fileURLToPath(new URL('..', import.meta.url))
const sourceRoot = fileURLToPath(new URL('.', import.meta.url))
const require = createRequire(import.meta.url)

/**
 * Mirrors React Native's `Image.android.js` style composition:
 * `[{ width: sourceWidth, height: sourceHeight }, styles.base, style]`.
 */
const resolveAndroidImageStyle = (
  style: unknown,
  intrinsic?: { readonly width: number; readonly height: number },
): Record<string, unknown> =>
  flattenStyle([
    intrinsic === undefined ? {} : { width: intrinsic.width, height: intrinsic.height },
    { overflow: 'hidden' },
    style,
  ])

const isPercentString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().endsWith('%')

const baseCardProps = (photo: string | null): StudentCardProps => ({
  locale: 'fr',
  student,
  enrollment: current,
  photo,
  logo: null,
  qr: null,
})

const JPEG_BYTES = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
])
const BASE64_JPEG = Buffer.from(JPEG_BYTES).toString('base64')
const VALID_JPEG_URI = `data:image/jpeg;base64,${BASE64_JPEG}`

const encodeJwt = (expSeconds: number): string => {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
  const payload = Buffer.from(JSON.stringify({ exp: expSeconds, uuid: UUID })).toString('base64url')
  return `${header}.${payload}.sig`
}

describe('mobile static assets and release bundle config', () => {
  const sourceFiles = readdirSync(sourceRoot, { recursive: true })
    .map((entry) => String(entry))
    .filter((entry) => /\.(ts|tsx)$/.test(entry) && !entry.includes('.test.'))

  it('resolves every static image or font reference to a valid asset on disk', () => {
    const references: Array<{ readonly file: string; readonly specifier: string }> = []
    const pattern = /(?:from\s+|require\s*\(\s*)['"]([^'"]+\.(?:png|jpe?g|ttf))['"]/g

    for (const file of sourceFiles) {
      const content = readFileSync(join(sourceRoot, file), 'utf8')
      for (const match of content.matchAll(pattern)) {
        const specifier = match[1]
        if (specifier !== undefined) references.push({ file, specifier })
      }
    }

    expect(references.length).toBeGreaterThanOrEqual(3)
    for (const ref of references) {
      const target = resolve(dirname(join(sourceRoot, ref.file)), ref.specifier)
      expect(existsSync(target), `${ref.file} -> ${ref.specifier}`).toBe(true)
      const bytes = readFileSync(target)
      expect(bytes.length, target).toBeGreaterThan(0)
      if (target.endsWith('.png')) {
        expect([...bytes.subarray(0, 4)], target).toEqual([0x89, 0x50, 0x4e, 0x47])
      } else if (target.endsWith('.ttf')) {
        expect(bytes.readUInt32BE(0), target).toBe(0x00010000)
      } else {
        expect([...bytes.subarray(0, 3)], target).toEqual([0xff, 0xd8, 0xff])
      }
    }
  })

  it('bundles the two Guide Map fonts and their licences', () => {
    for (const [family, licence] of [
      ['BricolageGrotesque', 'OFL-bricolage-grotesque.txt'],
      ['Alexandria', 'OFL-alexandria.txt'],
    ] as const) {
      for (const weight of [500, 600, 700, 800]) {
        const font = readFileSync(join(mobileRoot, 'assets/fonts', `${family}-${weight}.ttf`))
        expect(font.readUInt32BE(0)).toBe(0x00010000)
        expect(font.includes(Buffer.from('SIL OPEN FONT LICENSE', 'utf16le').swap16())).toBe(true)
      }
      expect(readFileSync(join(mobileRoot, 'assets/fonts', licence), 'utf8')).toContain(
        'SIL OPEN FONT LICENSE',
      )
    }
  })

  it('configures square Sticker assets for both standard and Android adaptive icons', () => {
    const { expo } = require(join(mobileRoot, 'app.json')) as {
      expo: {
        icon: string
        android: { adaptiveIcon: { foregroundImage: string; backgroundColor: string } }
      }
    }
    expect(expo.icon).toBe('./assets/sticker-icon.png')
    expect(expo.android.adaptiveIcon.foregroundImage).toBe('./assets/sticker-adaptive.png')
    expect(expo.android.adaptiveIcon.backgroundColor).toMatch(/^#[\da-f]{6}$/i)
    for (const path of [expo.icon, expo.android.adaptiveIcon.foregroundImage]) {
      const png = readFileSync(join(mobileRoot, path))
      expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1024, 1024])
    }
  })

  it('keeps PNG, JPEG and TrueType assets enabled in Metro and Android release build config', () => {
    const metro = require(join(mobileRoot, 'metro.config.js')) as {
      readonly projectRoot?: string
      readonly watchFolders?: readonly string[]
      readonly resolver?: { readonly assetExts?: readonly string[] }
    }
    expect(metro.projectRoot).toBe(resolve(mobileRoot))
    expect(metro.resolver?.assetExts).toEqual(expect.arrayContaining(['png', 'jpg', 'jpeg', 'ttf']))
    expect(metro.watchFolders?.length ?? 0).toBeGreaterThan(0)

    const pluginSource = readFileSync(join(mobileRoot, 'plugins/withAndroidSize.js'), 'utf8')
    expect(pluginSource).not.toContain('jpeg')
    expect(pluginSource).not.toContain('png')
  })
})

describe('Arabic text width on Android', () => {
  it('breaks lines by the widths React Native measured, so a label keeps its last word', () => {
    const { expo } = JSON.parse(readFileSync(join(mobileRoot, 'app.json'), 'utf8')) as {
      expo: { plugins: unknown[] }
    }
    expect(expo.plugins).toContain('./plugins/withArabicTextWidth')

    interface Styles {
      resources: { style: { $: { name: string; parent?: string }; item: { $: { name: string }; _: string }[] }[] }
    }
    const { breakLinesByAdvance } = require(join(mobileRoot, 'plugins/withArabicTextWidth.js')) as {
      readonly breakLinesByAdvance: (styles: Styles) => Styles
    }
    const { style } = breakLinesByAdvance({
      resources: { style: [{ $: { name: 'AppTheme', parent: 'Theme.AppCompat' }, item: [] }] },
    }).resources
    const itemsOf = (name: string) =>
      Object.fromEntries((style.find((entry) => entry.$.name === name)?.item ?? []).map((item) => [item.$.name, item._]))
    expect(itemsOf('AppTheme')).toEqual({ 'android:textViewStyle': '@style/AppTextView' })
    expect(itemsOf('AppTextView')).toEqual({ 'android:useBoundsForWidth': 'false' })
  })
})

describe('the Android release', () => {
  const { expo } = JSON.parse(readFileSync(join(mobileRoot, 'app.json'), 'utf8')) as {
    expo: {
      version: string
      plugins: unknown[]
      android: { versionCode?: number; blockedPermissions?: string[] }
    }
  }

  it('carries a real version and the number Android orders updates by', () => {
    expect(expo.version).toMatch(/^[1-9]\d*\.\d+\.\d+$/)
    expect(expo.android.versionCode).toBeGreaterThanOrEqual(1)
  })

  it('blocks the three unused permissions Expo templates add to Android', () => {
    const expected = [
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.SYSTEM_ALERT_WINDOW',
    ]
    expect([...(expo.android.blockedPermissions ?? [])].sort()).toEqual([...expected].sort())
  })

  it('compresses native libraries in the APK via expo.useLegacyPackaging', async () => {
    expect(expo.plugins).toContain('./plugins/withAndroidSize')

    interface GradleProperty {
      type: string
      key?: string
      value?: string
    }
    type GradlePropertiesMod = (config: {
      name: string
      slug: string
      modResults: GradleProperty[]
    }) => Promise<{ modResults: GradleProperty[] }>
    type AndroidSizePlugin = (config: { name: string; slug: string }) => {
      name: string
      slug: string
      mods?: { android?: { gradleProperties?: GradlePropertiesMod } }
    }

    const withAndroidSize = require(join(mobileRoot, 'plugins/withAndroidSize.js')) as AndroidSizePlugin
    const configured = withAndroidSize({ name: 'Progres', slug: 'progres' })
    const applyGradleProperties = configured.mods?.android?.gradleProperties
    expect(applyGradleProperties).toBeTypeOf('function')

    const fresh = await applyGradleProperties!({ ...configured, modResults: [] })
    expect(fresh.modResults).toContainEqual({
      type: 'property',
      key: 'expo.useLegacyPackaging',
      value: 'true',
    })

    const updated = await applyGradleProperties!({
      ...configured,
      modResults: [{ type: 'property', key: 'expo.useLegacyPackaging', value: 'false' }],
    })
    const legacyEntries = updated.modResults.filter(
      (item) => item.type === 'property' && item.key === 'expo.useLegacyPackaging',
    )
    expect(legacyEntries).toEqual([
      { type: 'property', key: 'expo.useLegacyPackaging', value: 'true' },
    ])
  })

  it('signs with the release key when one is given, and leaves the debug build alone', () => {
    expect(expo.plugins).toContain('./plugins/withReleaseSigning')
    const { signRelease } = require(join(mobileRoot, 'plugins/withReleaseSigning.js')) as {
      readonly signRelease: (gradle: string) => string
    }
    const generated = `android {
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            // see https://reactnative.dev/docs/signed-apk-android.
            signingConfig signingConfigs.debug
            minifyEnabled enableMinifyInReleaseBuilds
        }
    }
}
`
    const signed = signRelease(generated)
    const buildTypes = signed.slice(signed.indexOf('buildTypes {'))
    const [debug, release] = buildTypes.split('release {')
    expect(debug).toContain('signingConfig signingConfigs.debug')
    expect(release).toContain('signingConfigs.release')
    expect(signed).toContain('PROGRES_SIGNING')
    expect(signRelease(signed)).toBe(signed)
    expect(() => signRelease('android {}')).toThrow(/build\.gradle/)
  })
})

describe('StudentCard image layout on Android', () => {
  it('overrides the card ground intrinsic 1012x638 size so the card background fills the card instead of clipping to its white corner', () => {
    hookCursor.reset()
    hookCursor.beginRender()
    const tree = StudentCard(baseCardProps(VALID_JPEG_URI))
    const images = collectElements(tree, { renderComponents: true }).filter((el) => el.type === 'Image')
    const background = images.find(
      (img) => typeof img.props?.source === 'string' && img.props.source.includes('card-ground.jpg'),
    )
    expect(background).toBeDefined()

    // Image.android.js prepends `{ width: 1012, height: 638 }` before `props.style`.
    // Bare `StyleSheet.absoluteFill` sets neither width nor height, so Yoga lays the image out at
    // 1012x638 dp instead of stretching it to the card bounds.
    const merged = resolveAndroidImageStyle(background?.props?.style, { width: 1012, height: 638 })
    expect(merged.width).not.toBe(1012)
    expect(merged.height).not.toBe(638)
    expect(merged.width).toBe('100%')
    expect(merged.height).toBe('100%')
  })

  it('gives the crest and student photo non-collapsing heights inside an aspectRatio card in a ScrollView', () => {
    hookCursor.reset()
    hookCursor.beginRender()
    const initialTree = StudentCard(baseCardProps(VALID_JPEG_URI))
    const initialCard = collectElements(initialTree, { renderComponents: true }).find(
      (el) => el.props?.testID === 'print-card:student',
    )
    expect(initialCard).toBeDefined()

    const initialImages = collectElements(initialTree, { renderComponents: true }).filter((el) => el.type === 'Image')
    const initialCrest = initialImages.find(
      (img) => typeof img.props?.source === 'string' && img.props.source.includes('logo-grey.png'),
    )
    const initialPhoto = initialImages.find((img) => {
      const source = img.props?.source as { uri?: string } | undefined
      return source?.uri === VALID_JPEG_URI
    })
    expect(initialCrest).toBeDefined()
    expect(initialPhoto).toBeDefined()

    // Inside a ScrollView, an aspectRatio-only parent has undefined availableInnerHeight under
    // RN's YGErrataAll, so a bare percentage height without aspectRatio or numeric height
    // collapses an <Image> to 0 dp tall on Android.
    const crestStyle = resolveAndroidImageStyle(initialCrest?.props?.style, {
      width: 2394,
      height: 2049,
    })
    const photoStyle = resolveAndroidImageStyle(initialPhoto?.props?.style)

    expect(
      !isPercentString(crestStyle.height) || typeof crestStyle.aspectRatio === 'number',
      'crest must not collapse when parent availableInnerHeight is undefined',
    ).toBe(true)
    expect(
      !isPercentString(photoStyle.height) || typeof photoStyle.aspectRatio === 'number',
      'photo must not collapse when parent availableInnerHeight is undefined',
    ).toBe(true)

    // After onLayout reports the card's width, the card and all three images settle to explicit
    // numeric dimensions fitting inside the 328x206 dp card.
    const onLayout = initialCard?.props?.onLayout as
      | ((event: { nativeEvent: { layout: { width: number; height: number } } }) => void)
      | undefined
    onLayout?.({ nativeEvent: { layout: { width: 328, height: 206 } } })

    hookCursor.beginRender()
    const measuredTree = StudentCard(baseCardProps(VALID_JPEG_URI))
    const measuredCard = collectElements(measuredTree, { renderComponents: true }).find(
      (el) => el.props?.testID === 'print-card:student',
    )
    const measuredCardStyle = flattenStyle(measuredCard?.props?.style)
    expect(typeof measuredCardStyle.height).toBe('number')
    expect(measuredCardStyle.height as number).toBeGreaterThan(150)

    const measuredImages = collectElements(measuredTree, { renderComponents: true }).filter((el) => el.type === 'Image')
    const measuredCrest = measuredImages.find(
      (img) => typeof img.props?.source === 'string' && img.props.source.includes('logo-grey.png'),
    )
    const measuredPhoto = measuredImages.find((img) => {
      const source = img.props?.source as { uri?: string } | undefined
      return source?.uri === VALID_JPEG_URI
    })
    const measuredCrestStyle = resolveAndroidImageStyle(measuredCrest?.props?.style, {
      width: 2394,
      height: 2049,
    })
    const measuredPhotoStyle = resolveAndroidImageStyle(measuredPhoto?.props?.style)
    expect(typeof measuredCrestStyle.height).toBe('number')
    expect(measuredCrestStyle.height as number).toBeGreaterThan(10)
    expect(measuredCrestStyle.height as number).toBeLessThan(100)
    expect(typeof measuredPhotoStyle.height).toBe('number')
    expect(measuredPhotoStyle.height as number).toBeGreaterThan(40)
    expect(measuredPhotoStyle.height as number).toBeLessThan(150)
  })
})

describe('HomeScreen Sticker and end-to-end student photo delivery', () => {
  it.each(['light', 'dark'] as const)('renders the Sticker and Guide Map colours in %s', (mode) => {
    const queryClient = createQueryClient()
    const store = memoryStore()
    const language = createLanguageSwitch({ preference: createLocalePreference(store) })
    const services: AppServices = {
      client: {
        session: () => ({
          uuid: UUID,
          individualId: 7,
          establishmentId: 3,
          userId: 42,
          userName: 'Amina',
          matricule: '2026 16 0481742',
          expiresAt: null,
        }),
      } as unknown as AppServices['client'],
      queryClient,
      shell: {} as AppServices['shell'],
      store,
      yearSelection: createMobileYearSelection(store),
      language,
      status: 'signedIn',
    }
    hookCursor.reset()
    hookCursor.contexts.set(AppServicesContext, services)
    hookCursor.contexts.set(NavigationContext, { open: () => undefined })

    hookCursor.beginRender()
    appearance.mode = mode
    const elements = collectElements(HomeScreen())
    appearance.mode = 'light'
    const images = elements.filter((el) => el.type === 'Image')
    const asset = mode === 'dark' ? 'sticker-dark.png' : 'sticker.png'
    const sticker = images.find(
      (img) => typeof img.props?.source === 'string' && img.props.source.endsWith(asset),
    )
    expect(sticker).toBeDefined()
    expect(flattenStyle(sticker?.props?.style)).toMatchObject({ width: 45, height: 45 })
    expect(flattenStyle(elements[0]?.props?.style).backgroundColor).toBe(guideColours[mode].ground)
    expect(elements.map((el) => flattenStyle(el.props?.style))).toContainEqual(expect.objectContaining({
      backgroundColor: guideColours[mode].land,
      borderBottomLeftRadius: guideRadii.sheetPhone,
      paddingHorizontal: guideSpacing.lg,
    }))
  })

  it('delivers a valid single-encoded JPEG data URL from MESRS base64 responses to Accueil, Cartes, and ProfileScreen', async () => {
    const secretStore = new Map<string, string>()
    const secureStorage = {
      getItemAsync: async (key: string) => secretStore.get(key) ?? null,
      setItemAsync: async (key: string, value: string) => {
        secretStore.set(key, value)
      },
      deleteItemAsync: async (key: string) => {
        secretStore.delete(key)
      },
    }
    const token = encodeJwt(Math.floor(Date.now() / 1000) + 3600)
    const client = createMobileClient(secureStorage, async (url) => {
      if (url.endsWith('/api/authentication/v1/')) {
        return new Response(JSON.stringify({ token, uuid: UUID }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      if (url.includes(`/api/infos/image/${UUID}`)) {
        return new Response(BASE64_JPEG, {
          status: 200,
          headers: { 'content-type': 'image/jpeg;charset=UTF-8' },
        })
      }
      if (url.includes(`/api/infos/bac/${UUID}/individu`)) {
        return new Response(
          JSON.stringify({
            id: 7,
            nomLatin: 'BEN ALI',
            nomArabe: 'بن علي',
            prenomLatin: 'AMINA',
            prenomArabe: 'أمينة',
            dateNaissance: '12/03/2004',
            lieuNaissance: 'Alger',
            lieuNaissanceArabe: 'الجزائر',
            accepter_cgu: true,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      if (url.includes(`/api/infos/bac/${UUID}/dias`)) {
        return new Response(
          JSON.stringify([
            {
              id: current.id,
              uuid: current.uuid,
              anneeAcademiqueCode: current.yearCode,
              niveauLibelleLongLt: current.level.fr,
              niveauLibelleLongAr: current.level.ar,
              ofLlDomaine: current.program.domain.fr,
              ofLlDomaineArabe: current.program.domain.ar,
              ofLlFiliere: current.program.field.fr,
              ofLlFiliereArabe: current.program.field.ar,
              llEtablissementLatin: current.institution.fr,
              llEtablissementArabe: current.institution.ar,
            },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      if (url.includes('/api/infos/AnneeAcademiqueEncours')) {
        return new Response(JSON.stringify(academicYear()), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      if (url.includes('/api/infos/bannerInformations')) {
        return new Response(JSON.stringify([announcement]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      return new Response('null', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    })

    await client.login({ username: '2026 16 0481742', password: 'secret' })
    const queryClient = createQueryClient()
    const kvStore = memoryStore()
    const selectionStore = createYearSelectionStore({ store: kvStore })
    const language = createLanguageSwitch({ preference: createLocalePreference(kvStore) })

    const accueil = await loadAccueil({
      client,
      uuid: UUID,
      queryClient,
      store: selectionStore,
      session: 'live',
      locale: 'fr',
    })
    expect(accueil.photo).toBe(VALID_JPEG_URI)
    const decoded = Buffer.from((accueil.photo ?? '').split(',')[1] ?? '', 'base64')
    expect([...decoded.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff])

    const cartes = await loadCartes({
      queryClient,
      locale: 'fr',
      store: selectionStore,
      session: 'live',
    })
    expect(cartes.kind).toBe('ready')
    if (cartes.kind === 'ready') {
      expect(cartes.photo).toBe(VALID_JPEG_URI)
    }

    const profile = createProfileController({
      client,
      uuid: UUID,
      session: 'live',
      queryClient,
      language,
      signOut: async () => undefined,
    })
    await profile.load()
    expect(profile.model().photo).toBe(VALID_JPEG_URI)

    // Confirm ProfileScreen passes the photo URI into an avatar Image with explicit dimensions.
    const keys = createStudentKeys(UUID)
    expect(queryClient.getQueryData(keys.photo())).toBe(VALID_JPEG_URI)
    hookCursor.reset()
    hookCursor.contexts.set(AppServicesContext, {
      client,
      queryClient,
      shell: { logout: async () => undefined },
      store: kvStore,
      yearSelection: createMobileYearSelection(kvStore),
      language,
      status: 'signedIn',
    } as unknown as AppServices)
    hookCursor.beginRender()
    // Seed the profile screen's initial state by running its effect and re-rendering.
    ProfileScreen()
    const runEffect = hookCursor.effects[0]
    runEffect?.()
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 0))
    hookCursor.beginRender()
    const profileTree = ProfileScreen()
    const avatar = collectElements(profileTree).find((el) => {
      if (el.type !== 'Image') return false
      const source = el.props?.source as { uri?: string } | undefined
      return source?.uri === VALID_JPEG_URI
    })
    expect(avatar).toBeDefined()
    const avatarStyle = flattenStyle(avatar?.props?.style)
    expect(avatarStyle.width).toBe(72)
    expect(avatarStyle.height).toBe(72)
  })
})
