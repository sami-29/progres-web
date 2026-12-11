import { DEFAULT_LOCALE, messages, type Locale } from '@progres/i18n'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Chip, type Palette } from './ui'
import { gateView, yearChooserNeeded, yearLabel, yearOptions, type YearScope } from '../screens/yearScope'

export interface YearBarProps {
  readonly scope: YearScope
  readonly palette: Palette
  readonly locale?: Locale
  readonly onSelect: (diaId: number, yearCode: string | null) => void
}

/**
 * The top bar of every academic screen: the year the student is reading, and one way out of
 * each state that has no year to show. One enrolment is a fixed label, never a picker; a past
 * year is read-only with one action back to the current year (ADR 0006).
 */
export function YearBar({ scope, palette, locale = DEFAULT_LOCALE, onSelect }: YearBarProps) {
  const copy = messages[locale]
  const gate = gateView(scope, locale)

  if (gate !== null) {
    const current = scope.enrollments.find((entry) => entry.yearCode === scope.currentYearCode)
    return (
      <View style={[styles.gate, { borderColor: palette.border }]}>
        <Text accessibilityRole="alert" style={[styles.text, { color: palette.text }]}>
          {gate.reason}
        </Text>
        {gate.action !== null && current !== undefined ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => onSelect(current.id, current.yearCode)}
          >
            <Text style={[styles.action, { color: palette.accent }]}>{gate.action}</Text>
          </Pressable>
        ) : null}
      </View>
    )
  }

  const options = yearOptions(scope, locale)
  if (!yearChooserNeeded(scope)) {
    return (
      <Text style={[styles.text, { color: palette.muted }]}>{yearLabel(scope, locale) ?? ''}</Text>
    )
  }

  return (
    <View accessibilityRole="radiogroup" style={styles.chips}>
      <Text style={[styles.label, { color: palette.muted }]}>{copy.yearSelector.label}</Text>
      {options.map((option) => (
        <Chip
          key={option.diaId}
          label={option.label === '' ? (option.yearCode ?? '') : `${option.yearCode ?? ''} — ${option.label}`}
          selected={option.diaId === scope.selected?.diaId}
          palette={palette}
          onPress={() => onSelect(option.diaId, option.yearCode)}
        />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  gate: {
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
    padding: 12,
  },
  chips: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  text: {
    flexShrink: 1,
    fontSize: 14,
    lineHeight: 20,
  },
  label: {
    fontSize: 13,
  },
  action: {
    fontSize: 15,
    fontWeight: '600',
  },
})
