import { direction, interpolate, messages, type Locale } from '@progres/i18n'
import { StyleSheet, Text, View } from 'react-native'
import type { AcademicFrameState } from '../screens/useAcademicFrame'
import { RowAction } from './parts'
import { COLORS, SPACING } from './theme'

export interface YearLineProps {
  readonly locale: Locale
  readonly frame: AcademicFrameState
}

/**
 * The year every academic screen reads, under its title (ADR 0006): year and filière, one fixed
 * line because switching years is Mes inscriptions' job on the phone (#51). A past year is
 * read-only and offers the one way back to the current year.
 */
export function YearLine({ locale, frame }: YearLineProps) {
  const copy = messages[locale]
  const selected = frame.frame.selected
  if (selected === null) return null

  if (frame.frame.historical) {
    const currentYear = frame.frame.currentYear
    return (
      <View style={styles.line}>
        <Text accessibilityRole="alert" style={styles.historical}>
          {interpolate(copy.gates.historicalYear, { year: selected.yearCode ?? '' })}
        </Text>
        {currentYear === null ? null : (
          <RowAction
            label={copy.gates.historicalYearAction}
            onPress={() => frame.select(currentYear)}
            testID="year:current"
          />
        )}
      </View>
    )
  }

  const shown = frame.frame.entries.find((entry) => entry.diaId === selected.diaId)
  const year = selected.yearCode ?? ''

  return (
    <Text style={[styles.line, { writingDirection: direction(locale) }]} testID="year:selected">
      <Text style={styles.label}>{copy.yearSelector.label} </Text>
      <Text style={styles.year}>{year}</Text>
      {shown === undefined || shown.label === '' ? null : (
        <Text style={styles.label}> {shown.label}</Text>
      )}
    </Text>
  )
}

const styles = StyleSheet.create({
  line: {
    gap: SPACING.small,
  },
  historical: {
    color: COLORS.gold,
    fontSize: 14,
  },
  label: {
    color: COLORS.muted,
    fontSize: 14,
  },
  year: {
    color: COLORS.ink,
    fontSize: 14,
    fontWeight: '600',
    writingDirection: 'ltr',
  },
})
