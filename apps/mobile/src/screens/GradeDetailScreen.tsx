import { DEFAULT_LOCALE, messages, type Locale } from '@progres/i18n'
import { resolveFreshnessTier, staleTimeFor } from '@progres/hooks'
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { GuideFieldScreen, GuideFigure, useGuideFrameStyles } from '../components/GuideFrame'
import { ModuleDot } from '../components/ModuleDot'
import { SkeletonBlock } from '../components/notices'
import { StateLoading } from '../components/ScreenStates'
import { Text } from '../components/Text'
import { YearPicker } from '../components/YearPicker'
import { PrimaryButton, SecondaryButton, ltrIsolate, usePalette } from '../components/ui'
import { radius, space, themedStyles, type } from '../theme'
import { isAppealSent, appealKey } from './appealMarkers'
import { gradeDetailModel } from './gradeDetailModel'
import type { Mark } from './mark'
import { knownScopeGate, useAcademic, useGrades } from './useAcademic'
import { yearOptions } from './yearScope'
import type { AcademicScreenProps } from './TimetableScreen'

export interface GradeDetailScreenProps extends AcademicScreenProps {
  readonly moduleId: string
  /** Opens the appeal write for this module; a push, so a back returns to the fiche. */
  readonly onFileAppeal: (moduleId: string) => void
  readonly onBack: () => void
}

/**
 * Grade detail (Fiche): the module, its two marks and coefficient on the field, then the appeal
 * on a sheet. The card's gates are MESRS's own flags; the write itself is its own screen.
 */
export function GradeDetailScreen({
  client,
  locale = DEFAULT_LOCALE,
  moduleId,
  onFileAppeal,
  onBack,
}: GradeDetailScreenProps) {
  const guide = useGuideFrameStyles()
  const styles = useStyles()
  const palette = usePalette()
  const academic = useAcademic(client)
  const grades = useGrades(academic, client)
  const [stage] = useState<'idle'>('idle')

  const key = appealKey(academic.scope.selected?.diaId ?? null, moduleId)
  const model = gradeDetailModel({
    query: grades.query,
    session: academic.sessionState,
    online: grades.online,
    now: Date.now(),
    staleTime: staleTimeFor(
      resolveFreshnessTier(
        'live',
        academic.scope.selected?.yearCode ?? null,
        academic.scope.currentYearCode,
      ),
    ),
    gate: knownScopeGate(academic),
    locale,
    moduleKey: moduleId,
    write: {
      stage,
      sentLocally: isAppealSent(key),
      confirming: false,
      motive: null,
      target: 'exam',
      // The picker lives on the appeal screen, so this card only opens it.
      choosing: false,
    },
  })

  const sheet = messages[locale]
  const { fiche, appeal } = model

  return (
    <GuideFieldScreen
      locale={locale}
      chrome={model}
      palette={palette}
      onRetry={grades.refetch}
      field={
        <>
          <Pressable accessibilityRole="link" onPress={onBack} style={styles.back}>
            <Text style={styles.backLabel}>{model.back}</Text>
          </Pressable>

          {academic.scopeQuery.status === 'success' || academic.scope.selected !== null ? (
            <View style={guide.sheet}>
              <YearPicker
                locale={locale}
                options={yearOptions(academic.scope, locale)}
                selectedDiaId={academic.scope.selected?.diaId ?? null}
                currentYearCode={academic.scope.currentYearCode}
                onSelect={({ diaId, yearCode }) =>
                  academic.chooseYear({ uuid: academic.keys.uuid, diaId, yearCode })
                }
              />
            </View>
          ) : null}

          {model.kind === 'loading' ? <SkeletonBlock height={220} /> : null}

          {fiche === null ? null : (
            <View style={styles.fiche}>
              <View style={styles.titled}>
                <ModuleDot hue={fiche.hue} onField />
                <Text style={[guide.display, styles.title]}>{fiche.title}</Text>
              </View>
              <Text style={guide.fieldText}>
                {fiche.codeLabel}
                {fiche.code === null ? '' : ` ${ltrIsolate(fiche.code)}`}
                {fiche.period === null ? '' : ` · ${fiche.period}`}
              </Text>

              <View style={styles.scores}>
                <Score
                  locale={locale}
                  label={fiche.examLabel}
                  outOf={fiche.outOf}
                  value={fiche.examScore}
                  mark={fiche.examMark}
                />
                <Score
                  locale={locale}
                  label={fiche.ccLabel}
                  outOf={fiche.outOf}
                  value={fiche.ccScore}
                  mark={fiche.ccMark}
                />
              </View>

              <View style={styles.coefficient}>
                <Text style={guide.label}>{fiche.coefficientLabel}</Text>
                <GuideFigure locale={locale} style={guide.label}>
                  {fiche.coefficient}
                </GuideFigure>
              </View>
            </View>
          )}
        </>
      }
    >
      {model.kind === 'loading' ? (
        <View style={guide.sheet}>
          <StateLoading locale={locale} rows={3} />
        </View>
      ) : null}

      {appeal === null ? null : (
        <View style={[guide.sheet, styles.appeal]}>
          <Text style={guide.sectionTitle}>{appeal.heading}</Text>

          {appeal.prompt === null ? null : <Text style={styles.body}>{appeal.prompt}</Text>}
          {appeal.gateCopy === null ? null : <Text style={styles.body}>{appeal.gateCopy}</Text>}
          {appeal.window === null ? null : <Text style={styles.strong}>{appeal.window}</Text>}
          {appeal.sentText === null ? null : <Text style={styles.strong}>{appeal.sentText}</Text>}

          {appeal.action === null ? null : (
            <PrimaryButton
              label={appeal.action}
              palette={palette}
              disabled={!appeal.actionEnabled}
              onPress={() => onFileAppeal(moduleId)}
            />
          )}
          {appeal.blockedReason === null ? null : (
            <Text style={guide.muted}>{appeal.blockedReason}</Text>
          )}
        </View>
      )}

      {model.kind === 'saved-copy' ? (
        <SecondaryButton label={sheet.savedCopy.signIn} palette={palette} onPress={onBack} />
      ) : null}
    </GuideFieldScreen>
  )
}

/** One of the two marks on the field: its name, the figure, then the verdict in words. */
function Score({
  locale,
  label,
  outOf,
  value,
  mark,
}: {
  readonly locale: Locale
  readonly label: string
  readonly outOf: string
  readonly value: string
  readonly mark: Mark | null
}) {
  const guide = useGuideFrameStyles()
  const styles = useStyles()
  return (
    <View style={styles.score}>
      <View style={styles.scoreLabelBlock}>
        <Text style={styles.scoreLabel}>{label}</Text>
        <Text style={styles.outOf}>{ltrIsolate(outOf)}</Text>
      </View>
      {mark === null ? (
        <Text style={styles.quiet}>{value}</Text>
      ) : (
        <>
          <GuideFigure locale={locale} style={styles.figure}>
            {value}
          </GuideFigure>
          <View style={[styles.verdict, styles[mark.result]]}>
            <Text style={[styles.verdictWord, styles[`${mark.result}Ink`]]}>{mark.word}</Text>
          </View>
        </>
      )}
    </View>
  )
}

const useStyles = themedStyles((colours) => ({
  back: {
    alignSelf: 'flex-start',
    backgroundColor: colours.surface,
    borderRadius: radius.capsule,
    justifyContent: 'center',
    minHeight: space.tap,
    paddingHorizontal: space.md,
  },
  backLabel: { ...type.label, color: colours.ink },
  fiche: { gap: space.md },
  titled: { alignItems: 'center', flexDirection: 'row', gap: space.xs },
  title: { flexShrink: 1 },
  scores: { alignItems: 'stretch', flexDirection: 'row', gap: space.md },
  score: { alignItems: 'flex-start', flex: 1, gap: space.xs },
  // Both label blocks hold two lines, so a long name never drops one mark below the other.
  scoreLabelBlock: { minHeight: 48 },
  scoreLabel: { ...type.subheading, color: colours.ink },
  // On the field only ink reads at AA.
  outOf: { ...type.small, color: colours.ink },
  figure: {
    color: colours.ink,
    fontSize: 56,
    fontVariant: ['tabular-nums'],
    fontWeight: '800',
    letterSpacing: -2,
    lineHeight: 60,
  },
  quiet: { ...type.section, color: colours.ink },
  verdict: { borderRadius: radius.capsule, paddingHorizontal: space.sm, paddingVertical: 4 },
  verdictWord: type.label,
  pass: { backgroundColor: colours.bar },
  passInk: { color: colours['land-bright'] },
  fail: { backgroundColor: colours.coral },
  failInk: { color: colours['on-bright'] },
  coefficient: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: colours.surface,
    borderRadius: radius.capsule,
    flexDirection: 'row',
    gap: space.xs,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  appeal: { gap: space.xs, padding: space.md },
  body: { ...type.body, color: colours.ink },
  strong: { ...type.body, color: colours.ink, fontWeight: '700' },
}))
