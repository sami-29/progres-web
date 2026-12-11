import type { AppealMotive } from '@progres/client'
import { DEFAULT_LOCALE, messages } from '@progres/i18n'
import { resolveFreshnessTier, staleTimeFor } from '@progres/hooks'
import { useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Body, Chip, PrimaryButton, Screen, Skeleton, usePalette } from '../components/ui'
import { appealKey, isAppealSent, markAppealSent } from './appealMarkers'
import { createAppealWrite, type AppealStage, type AppealWrite } from './appealWrite'
import { gradeDetailModel, type AppealTarget } from './gradeDetailModel'
import { useAcademic, useGrades } from './useAcademic'
import { scopeGate } from './yearScope'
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
    gate: scopeGate(academic.scope),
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
    <Screen title={card?.heading ?? model.title} chrome={model} palette={palette} onRetry={grades.refetch}>
      {model.kind === 'loading' ? <Skeleton rows={3} palette={palette} /> : null}

      <Pressable accessibilityRole="link" onPress={onBack}>
        <Text style={[styles.back, { color: palette.accent }]}>{copy.gradeDetail.cancel}</Text>
      </Pressable>

      {model.fiche === null || card === null ? null : (
        <>
          <Text style={[styles.module, { color: palette.text }]}>{model.fiche.title}</Text>

          {card.gateCopy === null ? null : (
            <Body palette={palette} tone="danger">
              {card.gateCopy}
            </Body>
          )}

          {card.sentText === null ? null : (
            <Body palette={palette}>{card.sentText}</Body>
          )}

          {card.unconfirmedText === null ? null : (
            <Body palette={palette} tone="danger">
              {card.unconfirmedText}
            </Body>
          )}
          {card.unconfirmedWarning === null ? null : (
            <Body palette={palette} tone="warning">
              {card.unconfirmedWarning}
            </Body>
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
            <View style={[styles.card, { borderColor: palette.border }]}>
              <Body palette={palette}>{card.confirmBody}</Body>
              <PrimaryButton
                label={card.confirmAction ?? copy.gradeDetail.confirmAction}
                palette={palette}
                disabled={!card.actionEnabled}
                onPress={() => void confirm()}
              />
              <Pressable accessibilityRole="button" onPress={() => setConfirming(false)}>
                <Text style={[styles.back, { color: palette.muted }]}>{card.cancel}</Text>
              </Pressable>
            </View>
          )}

          {card.kind === 'allowed' && !confirming ? (
            <>
              {card.targetsVisible ? (
                <View style={styles.group}>
                  <Text style={[styles.label, { color: palette.muted }]}>{card.targetLabel}</Text>
                  <View style={styles.chips}>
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
                <Text style={[styles.label, { color: palette.muted }]}>{card.reasonLabel}</Text>
                <View style={styles.chips}>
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
                <Body palette={palette} tone="warning">
                  {card.blockedReason}
                </Body>
              )}
            </>
          ) : null}
        </>
      )}
    </Screen>
  )
}

const styles = StyleSheet.create({
  back: {
    fontSize: 15,
    fontWeight: '600',
  },
  module: {
    fontSize: 20,
    fontWeight: '700',
  },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
    padding: 16,
  },
  group: {
    gap: 8,
  },
  label: {
    fontSize: 13,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
})
