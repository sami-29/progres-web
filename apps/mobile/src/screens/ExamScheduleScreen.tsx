import { DEFAULT_LOCALE, type Locale } from '@progres/i18n'
import { resolveFreshnessTier, staleTimeFor } from '@progres/hooks'
import { StyleSheet, Text, View } from 'react-native'
import { YearBar } from '../components/YearBar'
import { Body, List, Row, Screen, Skeleton, ltrIsolate, usePalette } from '../components/ui'
import { examScheduleModel } from './examScheduleModel'
import { useAcademic, useExamSchedule } from './useAcademic'
import { scopeGate } from './yearScope'
import type { AcademicScreenProps } from './TimetableScreen'

/**
 * Planning examens: every sitting grouped by date, then by period, read from the offer and level
 * the selected enrolment belongs to.
 */
export function ExamScheduleScreen({ client, locale = DEFAULT_LOCALE }: AcademicScreenProps) {
  const palette = usePalette()
  const academic = useAcademic(client)
  const exams = useExamSchedule(academic, client)

  const model = examScheduleModel({
    query: exams.query,
    session: academic.sessionState,
    online: exams.online,
    now: Date.now(),
    staleTime: staleTimeFor(
      resolveFreshnessTier(
        'slow',
        academic.scope.selected?.yearCode ?? null,
        academic.scope.currentYearCode,
      ),
    ),
    gate: scopeGate(academic.scope),
    locale,
  })

  return (
    <Screen title={model.title} chrome={model} palette={palette} onRetry={exams.refetch}>
      <YearBar
        scope={academic.scope}
        palette={palette}
        locale={locale}
        onSelect={(diaId, yearCode) =>
          academic.chooseYear({ uuid: academic.keys.uuid, diaId, yearCode })
        }
      />

      {model.kind === 'loading' ? <Skeleton rows={4} palette={palette} /> : null}

      {model.days.map((day) => (
        <View key={day.label} style={styles.section}>
          <Text style={[styles.day, { color: palette.text }]}>{day.label}</Text>
          {day.periods.map((period) => (
            <View key={`${day.label}-${period.label}`} style={styles.section}>
              <Text style={[styles.heading, { color: palette.muted }]}>{period.label}</Text>
              <List>
                {period.entries.map((entry) => (
                  <Row key={entry.key} palette={palette}>
                    {entry.module === null ? null : <Body palette={palette}>{entry.module}</Body>}
                    {entry.time === null ? null : (
                      <Body palette={palette} isolate>
                        {ltrIsolate(entry.time)}
                      </Body>
                    )}
                    {entry.duration === null ? null : (
                      <Body palette={palette} tone="muted">
                        {entry.duration}
                      </Body>
                    )}
                    {entry.room === null ? null : (
                      <Body palette={palette} tone="muted" isolate>
                        {ltrIsolate(entry.room)}
                      </Body>
                    )}
                  </Row>
                ))}
              </List>
            </View>
          ))}
        </View>
      ))}
    </Screen>
  )
}

const styles = StyleSheet.create({
  section: {
    gap: 6,
  },
  day: {
    fontSize: 16,
    fontWeight: '600',
  },
  heading: {
    fontSize: 14,
    fontWeight: '600',
  },
})
