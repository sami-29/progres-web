import type { ProgresClient } from '@progres/client'
import { DEFAULT_LOCALE, messages, type Locale } from '@progres/i18n'
import { resolveFreshnessTier, staleTimeFor } from '@progres/hooks'
import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { YearBar } from '../components/YearBar'
import { Body, Chip, List, Row, Screen, Skeleton, ltrIsolate, usePalette } from '../components/ui'
import { timetableModel, type TimetableView } from './timetableModel'
import { useAcademic, useTimetable } from './useAcademic'
import { scopeGate } from './yearScope'

export interface AcademicScreenProps {
  readonly client: ProgresClient
  readonly locale?: Locale
}

/**
 * Emploi du temps: the week as a grid or as a list, both read from the selected enrolment, with
 * the same six states as web plus the mobile Saved copy (ADR 0006).
 */
export function TimetableScreen({ client, locale = DEFAULT_LOCALE }: AcademicScreenProps) {
  const palette = usePalette()
  const academic = useAcademic(client)
  const week = useTimetable(academic, client)
  const [view, setView] = useState<TimetableView>('grid')

  const model = timetableModel({
    query: week.query,
    session: academic.sessionState,
    online: week.online,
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
    <Screen
      title={model.title}
      chrome={model}
      palette={palette}
      onRetry={week.refetch}
      gateAction={null}
    >
      <YearBar
        scope={academic.scope}
        palette={palette}
        locale={locale}
        onSelect={(diaId, yearCode) => academic.chooseYear({ uuid: academic.keys.uuid, diaId, yearCode })}
      />

      {model.kind === 'loading' ? <Skeleton rows={7} palette={palette} /> : null}

      {model.showsViewSwitch ? (
        <View accessibilityRole="tablist" style={styles.switch}>
          <Chip
            label={model.gridLabel}
            selected={view === 'grid'}
            palette={palette}
            onPress={() => setView('grid')}
          />
          <Chip
            label={model.listLabel}
            selected={view === 'list'}
            palette={palette}
            onPress={() => setView('list')}
          />
        </View>
      ) : null}

      {model.showsViewSwitch && view === 'grid'
        ? model.days.map((day) => (
            <View key={day.day} style={styles.section}>
              <Text style={[styles.day, { color: palette.text }]}>{day.label}</Text>
              {day.noSession === null ? (
                <List>
                  {day.rows.map((row) => (
                    <SessionLine key={row.key} row={row} locale={locale} palette={palette} />
                  ))}
                </List>
              ) : (
                <Text style={[styles.muted, { color: palette.muted }]}>{day.noSession}</Text>
              )}
            </View>
          ))
        : null}

      {model.showsViewSwitch && view === 'list' ? (
        <List>
          {model.list.map((row) => (
            <SessionLine
              key={row.key}
              row={{ ...row, module: `${row.day} · ${row.module ?? ''}` }}
              locale={locale}
              palette={palette}
            />
          ))}
        </List>
      ) : null}
    </Screen>
  )
}

function SessionLine({
  row,
  locale,
  palette,
}: {
  readonly row: {
    readonly time: string | null
    readonly module: string | null
    readonly period: string | null
    readonly room: string | null
  }
  readonly locale: Locale
  readonly palette: ReturnType<typeof usePalette>
}) {
  return (
    <Row palette={palette}>
      {row.time === null ? null : (
        <Body palette={palette} isolate>
          {ltrIsolate(row.time)}
        </Body>
      )}
      {row.module === null ? null : <Body palette={palette}>{row.module}</Body>}
      {row.period === null ? null : (
        <Body palette={palette} tone="muted">
          {row.period}
        </Body>
      )}
      {row.room === null ? null : (
        <Body palette={palette} tone="muted" isolate>
          {ltrIsolate(row.room)}
        </Body>
      )}
      {row.time === null && row.module === null ? (
        <Body palette={palette} tone="muted">
          {messages[locale].timetable.noSession}
        </Body>
      ) : null}
    </Row>
  )
}

const styles = StyleSheet.create({
  switch: {
    flexDirection: 'row',
    gap: 8,
  },
  section: {
    gap: 6,
  },
  day: {
    fontSize: 16,
    fontWeight: '600',
  },
  muted: {
    fontSize: 14,
  },
})
