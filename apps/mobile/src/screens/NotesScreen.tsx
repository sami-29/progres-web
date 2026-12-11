import { DEFAULT_LOCALE, messages, type Locale } from '@progres/i18n'
import { resolveFreshnessTier, staleTimeFor } from '@progres/hooks'
import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { YearBar } from '../components/YearBar'
import { Body, Chip, List, Row, Screen, Skeleton, ltrIsolate, usePalette } from '../components/ui'
import { notesModel, type NotesSegment } from './notesModel'
import { useAcademic, useGrades } from './useAcademic'
import { scopeGate } from './yearScope'
import type { AcademicScreenProps } from './TimetableScreen'

export interface NotesScreenProps extends AcademicScreenProps {
  /** Where a module's grade detail lives; the list opens it from a visible row action. */
  readonly onOpenModule: (moduleId: string) => void
}

/**
 * Notes: one year's module results in two segments, Examens and Contrôle continu, one row per
 * module, with the period selector only when the year publishes more than one period.
 */
export function NotesScreen({ client, locale = DEFAULT_LOCALE, onOpenModule }: NotesScreenProps) {
  const palette = usePalette()
  const academic = useAcademic(client)
  const grades = useGrades(academic, client)
  const [segment, setSegment] = useState<NotesSegment>('exam')
  const [periodKey, setPeriodKey] = useState<string | null>(null)

  const model = notesModel({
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
    segment,
    periodKey,
  })

  return (
    <Screen title={model.title} chrome={model} palette={palette} onRetry={grades.refetch}>
      <YearBar
        scope={academic.scope}
        palette={palette}
        locale={locale}
        onSelect={(diaId, yearCode) => {
          setPeriodKey(null)
          academic.chooseYear({ uuid: academic.keys.uuid, diaId, yearCode })
        }}
      />

      {model.kind === 'loading' ? <Skeleton rows={4} palette={palette} /> : null}

      {model.rows.length > 0 || model.segmentEmpty !== null ? (
        <>
          <View accessibilityRole="tablist" style={styles.chips}>
            {model.segments.map((entry) => (
              <Chip
                key={entry.id}
                label={entry.label}
                selected={model.segment === entry.id}
                palette={palette}
                onPress={() => setSegment(entry.id)}
              />
            ))}
          </View>

          {model.showsPeriodSelector ? (
            <View style={styles.chips}>
              <Text style={[styles.label, { color: palette.muted }]}>
                {messages[locale].notes.period}
              </Text>
              {model.periodOptions.map((option) => (
                <Chip
                  key={option.key}
                  label={option.label}
                  selected={model.activePeriodKey === option.key}
                  palette={palette}
                  onPress={() => setPeriodKey(option.key)}
                />
              ))}
            </View>
          ) : null}

          {model.segmentEmpty === null ? null : (
            <Body palette={palette} tone="muted">
              {model.segmentEmpty}
            </Body>
          )}

          <List>
            {model.rows.map((row) => (
              <Row key={row.key} palette={palette}>
                <Body palette={palette}>{row.module}</Body>
                {row.period === null ? null : (
                  <Body palette={palette} tone="muted">
                    {row.period}
                  </Body>
                )}
                <Body palette={palette} isolate>
                  {ltrIsolate(row.score)}
                </Body>
                <Pressable accessibilityRole="link" onPress={() => onOpenModule(row.key)}>
                  <Text style={[styles.open, { color: palette.accent }]}>{row.open}</Text>
                </Pressable>
              </Row>
            ))}
          </List>
        </>
      ) : null}
    </Screen>
  )
}

const styles = StyleSheet.create({
  chips: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  label: {
    fontSize: 13,
  },
  open: {
    fontSize: 15,
    fontWeight: '600',
  },
})
