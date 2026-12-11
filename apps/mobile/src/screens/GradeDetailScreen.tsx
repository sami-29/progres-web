import { DEFAULT_LOCALE, messages } from '@progres/i18n'
import { resolveFreshnessTier, staleTimeFor } from '@progres/hooks'
import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Body, PrimaryButton, SecondaryButton, Screen, Skeleton, ltrIsolate, usePalette } from '../components/ui'
import { isAppealSent, appealKey } from './appealMarkers'
import { gradeDetailModel } from './gradeDetailModel'
import { useAcademic, useGrades } from './useAcademic'
import { scopeGate } from './yearScope'
import type { AcademicScreenProps } from './TimetableScreen'

export interface GradeDetailScreenProps extends AcademicScreenProps {
  readonly moduleId: string
  /** Opens the appeal write for this module; a push, so a back returns to the fiche. */
  readonly onFileAppeal: (moduleId: string) => void
  readonly onBack: () => void
}

/**
 * Grade detail (Fiche): the module's two score cards, its coefficient and period, then the
 * appeal card. The card's gates are MESRS's own flags; the write itself is its own screen.
 */
export function GradeDetailScreen({
  client,
  locale = DEFAULT_LOCALE,
  moduleId,
  onFileAppeal,
  onBack,
}: GradeDetailScreenProps) {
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
    gate: scopeGate(academic.scope),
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

  return (
    <Screen title={model.title} chrome={model} palette={palette} onRetry={grades.refetch}>
      {model.kind === 'loading' ? <Skeleton rows={3} palette={palette} /> : null}

      <Pressable accessibilityRole="link" onPress={onBack}>
        <Text style={[styles.back, { color: palette.accent }]}>{model.back}</Text>
      </Pressable>

      {model.fiche === null ? null : (
        <>
          <View style={[styles.fiche, { borderColor: palette.border }]}>
            <Text style={[styles.code, { color: palette.muted }]}>
              {model.fiche.codeLabel}
              {model.fiche.code === null ? '' : ` ${ltrIsolate(model.fiche.code)}`}
              {model.fiche.period === null ? '' : ` · ${model.fiche.period}`}
            </Text>
            <Text style={[styles.module, { color: palette.text }]}>{model.fiche.title}</Text>

            <View style={styles.scores}>
              <ScoreCard
                label={model.fiche.examLabel}
                value={model.fiche.examScore}
                outOf={model.fiche.outOf}
                palette={palette}
              />
              <ScoreCard
                label={model.fiche.ccLabel}
                value={model.fiche.ccScore}
                outOf={model.fiche.outOf}
                palette={palette}
              />
            </View>

            <View style={styles.coefficient}>
              <Text style={[styles.label, { color: palette.muted }]}>
                {model.fiche.coefficientLabel}
              </Text>
              <Body palette={palette} isolate>
                {ltrIsolate(model.fiche.coefficient)}
              </Body>
            </View>
          </View>

          {model.appeal === null ? null : (
            <View
              style={[
                styles.appeal,
                {
                  borderColor: model.appeal.kind === 'allowed' ? palette.accent : palette.danger,
                },
              ]}
            >
              <Text style={[styles.heading, { color: palette.text }]}>{model.appeal.heading}</Text>

              {model.appeal.prompt === null ? null : (
                <Body palette={palette} tone="muted">
                  {model.appeal.prompt}
                </Body>
              )}
              {model.appeal.gateCopy === null ? null : (
                <Body palette={palette} tone="danger">
                  {model.appeal.gateCopy}
                </Body>
              )}
              {model.appeal.window === null ? null : (
                <Body palette={palette} tone="muted">
                  {model.appeal.window}
                </Body>
              )}
              {model.appeal.sentText === null ? null : (
                <Body palette={palette}>{model.appeal.sentText}</Body>
              )}

              {model.appeal.action === null ? null : (
                <PrimaryButton
                  label={model.appeal.action}
                  palette={palette}
                  disabled={!model.appeal.actionEnabled}
                  onPress={() => onFileAppeal(moduleId)}
                />
              )}
              {model.appeal.blockedReason === null ? null : (
                <Body palette={palette} tone="warning">
                  {model.appeal.blockedReason}
                </Body>
              )}
            </View>
          )}
        </>
      )}

      {model.kind === 'saved-copy' ? (
        <SecondaryButton label={sheet.savedCopy.signIn} palette={palette} onPress={onBack} />
      ) : null}
    </Screen>
  )
}

function ScoreCard({
  label,
  value,
  outOf,
  palette,
}: {
  readonly label: string
  readonly value: string
  readonly outOf: string
  readonly palette: ReturnType<typeof usePalette>
}) {
  return (
    <View style={styles.score}>
      <Text style={[styles.label, { color: palette.muted }]}>{label}</Text>
      <Text style={[styles.scoreValue, { color: palette.text }]}>{ltrIsolate(value)}</Text>
      <Text style={[styles.label, { color: palette.muted }]}>{outOf}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  back: {
    fontSize: 15,
    fontWeight: '600',
  },
  fiche: {
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
    padding: 16,
  },
  code: {
    fontSize: 13,
  },
  module: {
    fontSize: 20,
    fontWeight: '700',
  },
  scores: {
    flexDirection: 'row',
    gap: 12,
  },
  score: {
    alignItems: 'center',
    flex: 1,
    gap: 2,
  },
  scoreValue: {
    fontSize: 30,
    fontWeight: '700',
    writingDirection: 'ltr',
  },
  coefficient: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  label: {
    fontSize: 13,
  },
  appeal: {
    borderRadius: 14,
    borderWidth: 1,
    gap: 8,
    padding: 16,
  },
  heading: {
    fontSize: 17,
    fontWeight: '600',
  },
})
