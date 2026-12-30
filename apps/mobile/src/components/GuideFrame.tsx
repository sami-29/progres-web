import { guideTints } from '@progres/guide-map'
import { direction, type Locale } from '@progres/i18n'
import { useContext, type ReactNode } from 'react'
import { Image, ScrollView, StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'
import { SafeAreaView, type Edge } from 'react-native-safe-area-context'
import coast from '../../assets/coast-phone.png'
import type { ScreenChrome } from '../screens/chrome'
import type { AcademicSession } from '../screens/useAcademic'
import { guideFieldCorners, radius, space, themedStyles, type, wash } from '../theme'
import { SkeletonBlock } from './notices'
import { Text } from './Text'
import { YearPicker } from './YearPicker'
import { StatusBarCovered, useMobileNavigation } from '../appContext'
import { yearOptions } from '../screens/yearScope'
import { Chrome, ltrIsolate, type Palette } from './ui'

/** The foot of Shell.astro's phone path, tinted with the field and mirrored in Arabic. */
export function GuideCoast({ locale }: { readonly locale: Locale }) {
  const styles = useGuideFrameStyles()
  return (
    <Image
      source={coast}
      resizeMode="stretch"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.coast, locale === 'ar' && { transform: [{ scaleX: -1 }] }]}
    />
  )
}

/** A Guide Map page: one scroll under the safe area, in the screen's reading direction. */
export function GuidePage({
  locale,
  edges = ['bottom'],
  children,
}: {
  readonly locale: Locale
  /** A tab has no native header, so `top` paints the status bar strip in the field's land. */
  readonly edges?: readonly Edge[]
  readonly children: ReactNode
}) {
  const styles = useGuideFrameStyles()
  const underStatusBar = edges.includes('top')
  return (
    <SafeAreaView
      style={[styles.safe, { direction: direction(locale) }]}
      edges={edges.filter((edge) => edge !== 'top')}
    >
      {underStatusBar ? <StatusLand /> : null}
      <ScrollView
        contentContainerStyle={styles.page}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  )
}

/**
 * The status bar's strip, painted in the field's land, so a page that opens on its field
 * runs up under the clock instead of starting below a band of ground. The Saved copy banner
 * covers the status bar itself, and a strip under it would be an empty band.
 */
export function StatusLand() {
  const styles = useGuideFrameStyles()
  const covered = useContext(StatusBarCovered)
  if (covered) return null
  return <SafeAreaView testID="guide:status-land" edges={['top']} style={styles.statusLand} />
}

/** The field that carries a screen's key fact, then its coast. */
export function GuideField({
  locale,
  children,
}: {
  readonly locale: Locale
  readonly children: ReactNode
}) {
  const styles = useGuideFrameStyles()
  return (
    <>
      <View style={styles.field} testID="guide:field">
        {children}
      </View>
      <GuideCoast locale={locale} />
    </>
  )
}

/** A Guide Map screen: the field that carries the key fact, its coast, then the sheets. */
export function GuideFieldScreen({
  locale,
  chrome,
  palette,
  field,
  onRetry,
  children,
}: {
  readonly locale: Locale
  readonly chrome: ScreenChrome
  readonly palette: Palette
  readonly field: ReactNode
  readonly onRetry: () => void
  readonly children: ReactNode
}) {
  const styles = useGuideFrameStyles()
  return (
    <GuidePage locale={locale}>
      <Text style={styles.hiddenTitle}>{chrome.title}</Text>
      <GuideField locale={locale}>{field}</GuideField>
      <View style={styles.content}>
        <Chrome locale={locale} chrome={chrome} palette={palette} onRetry={onRetry} gateAction={null} guide />
        {children}
      </View>
    </GuidePage>
  )
}

export function GuideYearScreen({
  locale,
  chrome,
  palette,
  academic,
  lead,
  onRetry,
  onSelectYear,
  children,
}: {
  readonly locale: Locale
  readonly chrome: ScreenChrome
  readonly palette: Palette
  readonly academic: AcademicSession
  readonly lead: ReactNode
  readonly onRetry: () => void
  /** What the screen drops before it reads another year. */
  readonly onSelectYear?: () => void
  readonly children: ReactNode
}) {
  const styles = useGuideFrameStyles()
  const navigation = useMobileNavigation()
  const waitingForYear =
    academic.scopeQuery.status === 'pending' && academic.scope.selected === null
  const showYear = academic.scopeQuery.status === 'success' || academic.scope.selected !== null
  return (
    <GuideFieldScreen
      locale={locale}
      chrome={chrome}
      palette={palette}
      onRetry={onRetry}
      field={
        <>
          {waitingForYear ? <SkeletonBlock height={36} width={160} /> : null}
          {showYear ? (
            <View style={styles.sheet}>
              <YearPicker
                locale={locale}
                options={yearOptions(academic.scope, locale)}
                selectedDiaId={academic.scope.selected?.diaId ?? null}
                currentYearCode={academic.scope.currentYearCode}
                onSelect={({ diaId, yearCode }) => {
                  onSelectYear?.()
                  academic.chooseYear({ uuid: academic.keys.uuid, diaId, yearCode })
                }}
                onChooseEnrollment={() => navigation.open('enrollments')}
              />
            </View>
          ) : null}
          {lead}
        </>
      }
    >
      {children}
    </GuideFieldScreen>
  )
}

export function GuideCapsule({
  tone,
  children,
  label = null,
  style,
  testID,
}: {
  /** `neutral` is a status with no meaning colour, on a sheet. */
  readonly tone: 'surface' | 'neutral' | 'room' | 'kind' | 'now' | 'pass' | 'fail'
  readonly children: string
  /** A word said before the value, outside its isolate: "Salle" before a bare room code. */
  readonly label?: string | null
  /** Where the capsule sits in its row; it hugs the row's start edge by default. */
  readonly style?: StyleProp<ViewStyle>
  readonly testID?: string
}) {
  const styles = useGuideFrameStyles()
  const ink = tone === 'now' ? styles.actionInk : tone === 'surface' || tone === 'neutral' ? styles.ink : styles.brightInk
  return (
    <View style={[styles.capsule, styles[tone], style]} testID={testID}>
      <Text style={[styles.capsuleText, ink]}>
        {label === null ? '' : `${label} `}
        {tone === 'room' ? ltrIsolate(children) : children}
      </Text>
    </View>
  )
}

/** Figure runs stay isolated and use the Latin face even on an Arabic screen. */
export function GuideFigure({
  locale,
  children,
  style,
}: {
  readonly locale: Locale
  readonly children: string
  readonly style: StyleProp<TextStyle>
}) {
  return (
    <Text style={[style, locale === 'ar' ? { letterSpacing: 0 } : null]}>
      {ltrIsolate(children)}
    </Text>
  )
}

export const useGuideFrameStyles = themedStyles((colours, mode) => ({
  safe: { backgroundColor: colours.ground, flex: 1 },
  page: { paddingBottom: space.stack },
  hiddenTitle: { position: 'absolute', width: 1, height: 1, overflow: 'hidden' },
  statusLand: {
    backgroundColor: colours.land,
  },
  field: {
    ...guideFieldCorners,
    backgroundColor: colours.land,
    gap: space.md,
    padding: space.lg,
    paddingBottom: space.stack,
  },
  coast: {
    height: 56,
    marginTop: -radius.sheetPhone,
    tintColor: colours.land,
    width: '100%',
  },
  content: { gap: space.stackPhone, padding: space.lg },
  sheet: { backgroundColor: colours.surface, borderRadius: radius.sheetPhone, padding: space.sm },
  section: { gap: space.xs },
  sectionTitle: { ...type.section, color: colours.ink },
  display: { ...type.display, color: colours.ink },
  /** A status too long for the display size. */
  sentence: { ...type.sentence, color: colours.ink },
  fieldText: { ...type.label, color: colours.ink },
  label: { ...type.label, color: colours.ink },
  muted: { ...type.small, color: colours.secondary },
  ink: { color: colours.ink },
  actionInk: { color: colours['on-action'] },
  brightInk: { color: colours['on-bright'] },
  surface: { backgroundColor: colours.surface },
  neutral: { backgroundColor: colours.ground },
  room: { backgroundColor: colours.pond },
  kind: { backgroundColor: colours.lilac },
  now: { backgroundColor: colours.action },
  pass: { backgroundColor: colours['land-bright'] },
  fail: { backgroundColor: colours.coral },
  capsule: {
    alignSelf: 'flex-start',
    borderRadius: radius.capsule,
    maxWidth: '100%',
    paddingHorizontal: space.sm,
    paddingVertical: 5,
  },
  capsuleText: { ...type.label, flexShrink: 1 },
  meta: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  dayTabs: { flexDirection: 'row', gap: space.xs },
  row: { alignItems: 'center', flexDirection: 'row', gap: space.xs, padding: space.xs },
  rowNow: {
    backgroundColor: wash(colours.surface, colours.land, guideTints.current),
    borderRadius: radius.row,
  },
  rowNext: {
    backgroundColor: wash(colours.surface, colours.lilac, guideTints.next[mode]),
    borderRadius: radius.row,
  },
  rule: {
    backgroundColor: colours.rule,
    height: StyleSheet.hairlineWidth,
    marginHorizontal: space.xs,
  },
  rowDetail: { flex: 1, gap: 2 },
  rowModule: { ...type.body, fontWeight: '800', color: colours.ink },
  rowRoom: { maxWidth: '40%' },
  time: { ...type.time, color: colours.ink },
}))
