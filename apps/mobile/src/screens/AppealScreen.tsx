import type { AppealMotive } from '@progres/client'
import { DEFAULT_LOCALE, messages } from '@progres/i18n'
import { resolveFreshnessTier, staleTimeFor } from '@progres/hooks'
import { useRef, useState } from 'react'
import { Pressable, View } from 'react-native'
import { GuideFieldScreen, useGuideFrameStyles } from '../components/GuideFrame'
import { SkeletonBlock } from '../components/notices'
import { StateLoading } from '../components/ScreenStates'
import { Text } from '../components/Text'
import { Chip, PrimaryButton, usePalette } from '../components/ui'
import { radius, space, themedStyles, type } from '../theme'
import { appealKey, isAppealSent, markAppealSent } from './appealMarkers'
import { createAppealWrite, type AppealStage, type AppealWrite } from './appealWrite'
import { gradeDetailModel, type AppealTarget } from './gradeDetailModel'
import { knownScopeGate, useAcademic, useGrades } from './useAcademic'
import type { AcademicScreenProps } from './TimetableScreen'

export interface AppealScreenProps extends AcademicScreenProps {
  readonly moduleId: string
  readonly onBack: () => void
}

/**
 * The appeal write: pick the grade row and one of the two motives, confirm, then Idle →
 * Submitting → Sent or Unconfirmed. Nothing is queued, and Unconfirmed never retries by itself
 * (ADR 0005): only the student's own retry sends a second time.
 */
export function AppealScreen({ client, locale = DEFAULT_LOCALE, moduleId, onBack }: AppealScreenProps) {
  const guide = useGuideFrameStyles()
  const styles = useStyles()
  const palette = usePalette()
  const copy = messages[locale]
  const academic = useAcademic(client)
  const grades = useGrades(academic, client)
  const [stage, setStage] = useState<AppealStage>('idle')
  const [motive, setMotive] = useState<AppealMotive | null>(null)
  const [target, setTarget] = useState<AppealTarget>('exam')
  const [confirming, setConfirming] = useState(false)
  /** The live write, so an explicit retry can move Unconfirmed back to a fresh confirm. */
  const current = useRef<AppealWrite | null>(null)

  const diaId = academic.scope.selected?.diaId ?? null
  const key = appealKey(diaId, moduleId)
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
      confirming,
      motive,
      target,
      choosing: true,
    },
  })

  const card = model.appeal
  const moduleIdForWrite = model.fiche?.moduleId ?? null
  const gradeTarget = card?.target ?? 'exam'

  const send = async (): Promise<void> => {
    if (diaId === null || moduleIdForWrite === null || motive === null) return
    if (gradeTarget === 'cc') {
      await client.appealAssessmentGrade(diaId, moduleIdForWrite, motive)
    } else {
      await client.appealExamGrade(diaId, moduleIdForWrite, motive)
    }
  }

  const confirm = async (): Promise<void> => {
    const write = createAppealWrite({ send, onChange: setStage })
    current.current = write
    await write.submit()
    if (write.stage() === 'sent') {
      markAppealSent(key)
      setConfirming(false)
    }
  }

  return (
    <GuideFieldScreen
      locale={locale}
      chrome={{ ...model, title: card?.heading ?? model.title }}
      palette={palette}
      onRetry={grades.refetch}
      field={
        <>
          <Pressable accessibilityRole="link" onPress={onBack} style={styles.cancel}>
            <Text style={styles.cancelLabel}>{copy.gradeDetail.cancel}</Text>
          </Pressable>
          {model.kind === 'loading' ? <SkeletonBlock height={92} width="80%" /> : null}
          {model.fiche === null ? null : <Text style={guide.display}>{model.fiche.title}</Text>}
        </>
      }
    >
      {model.kind === 'loading' ? (
        <View style={guide.sheet}>
          <StateLoading locale={locale} rows={3} />
        </View>
      ) : null}

      {model.fiche === null || card === null ? null : (
        <View style={[guide.sheet, styles.card]}>
          <Text style={guide.sectionTitle}>{card.heading}</Text>

          {card.gateCopy === null ? null : <Text style={styles.body}>{card.gateCopy}</Text>}

          {card.sentText === null ? null : <Text style={styles.strong}>{card.sentText}</Text>}

          {card.unconfirmedText === null ? null : (
            <Text style={styles.unconfirmed}>{card.unconfirmedText}</Text>
          )}
          {card.unconfirmedWarning === null ? null : (
            <Text style={guide.muted}>{card.unconfirmedWarning}</Text>
          )}

          {card.kind === 'unconfirmed' ? (
            <PrimaryButton
              label={copy.appealWrite.retry}
              palette={palette}
              onPress={() => {
                current.current?.retry()
                setConfirming(true)
              }}
            />
          ) : null}

          {card.confirmBody === null ? null : (
            <View style={styles.group}>
              <Text style={styles.body}>{card.confirmBody}</Text>
              <PrimaryButton
                label={card.confirmAction ?? copy.gradeDetail.confirmAction}
                palette={palette}
                disabled={!card.actionEnabled}
                onPress={() => void confirm()}
              />
              {card.blockedReason === null ? null : (
                <Text style={guide.muted}>{card.blockedReason}</Text>
              )}
              <Pressable
                accessibilityRole="button"
                onPress={() => setConfirming(false)}
                style={styles.back}
              >
                <Text style={styles.cancelLabel}>{card.cancel}</Text>
              </Pressable>
            </View>
          )}

          {card.kind === 'allowed' && !confirming ? (
            <>
              {card.targetsVisible ? (
                <View style={styles.group}>
                  <Text style={styles.label}>{card.targetLabel}</Text>
                  <View style={guide.meta}>
                    {card.targets.map((choice) => (
                      <Chip
                        key={choice.id}
                        label={choice.label}
                        selected={gradeTarget === choice.id}
                        palette={palette}
                        onPress={() => setTarget(choice.id)}
                      />
                    ))}
                  </View>
                </View>
              ) : null}

              <View style={styles.group}>
                <Text style={styles.label}>{card.reasonLabel}</Text>
                <View style={guide.meta}>
                  {card.reasons.map((reason) => (
                    <Chip
                      key={reason.wire}
                      label={reason.label}
                      selected={motive === reason.wire}
                      palette={palette}
                      onPress={() => setMotive(reason.wire)}
                    />
                  ))}
                </View>
              </View>

              <PrimaryButton
                label={copy.gradeDetail.appealAction}
                palette={palette}
                disabled={!card.actionEnabled}
                onPress={() => setConfirming(true)}
              />
              {card.blockedReason === null ? null : (
                <Text style={guide.muted}>{card.blockedReason}</Text>
              )}
            </>
          ) : null}
        </View>
      )}
    </GuideFieldScreen>
  )
}

const useStyles = themedStyles((colours) => ({
  cancel: {
    alignSelf: 'flex-start',
    backgroundColor: colours.surface,
    borderRadius: radius.capsule,
    justifyContent: 'center',
    minHeight: space.tap,
    paddingHorizontal: space.md,
  },
  back: {
    alignItems: 'center',
    backgroundColor: colours.ground,
    borderRadius: radius.capsule,
    justifyContent: 'center',
    minHeight: space.tap,
  },
  cancelLabel: { ...type.control, color: colours.ink },
  card: { gap: space.sm, padding: space.md },
  group: { gap: space.xs },
  label: { ...type.label, color: colours.ink },
  body: { ...type.body, color: colours.ink },
  strong: { ...type.body, color: colours.ink, fontWeight: '800' },
  unconfirmed: {
    ...type.body,
    backgroundColor: colours.error,
    borderColor: colours['error-rule'],
    borderRadius: radius.notice,
    borderWidth: 1,
    color: colours['error-ink'],
    fontWeight: '700',
    overflow: 'hidden',
    padding: space.sm,
  },
}))
