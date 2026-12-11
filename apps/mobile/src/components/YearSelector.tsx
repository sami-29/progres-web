import { interpolate, messages, type Locale } from '@progres/i18n'
import type { YearSelection } from '@progres/hooks'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { colours, radius, space, type } from '../theme'

export interface YearSelectorChoice {
  readonly diaId: number
  readonly yearCode: string | null
  readonly label: string
}

export interface YearSelectorProps {
  readonly locale: Locale
  readonly options: readonly YearSelectorChoice[]
  readonly selected: YearSelection | null
  readonly currentYearCode: string | null
  readonly onSelect: (choice: YearSelectorChoice) => void
  /** Where "Choisir une inscription" goes; omitted where the screen is Mes inscriptions itself. */
  readonly onChooseEnrolment?: () => void
  /**
   * `academic` reads one year at a time, so a past year is the read-only gate. `chooser` is
   * Mes inscriptions, where switching years is the point of the screen.
   */
  readonly mode?: 'academic' | 'chooser'
  /** On the green Accueil header the control is white-on-transparent; elsewhere it is a card. */
  readonly tone?: 'header' | 'card'
}

const isHistorical = (yearCode: string | null, currentYearCode: string | null): boolean =>
  yearCode !== null && currentYearCode !== null && yearCode !== currentYearCode

/**
 * The top bar of every academic screen: the year the student is reading, and the one way out of
 * each state that has no year to show. One enrolment is a fixed label, never a picker; a past
 * year is read-only with one action back to the current year.
 */
export function YearSelector(props: YearSelectorProps) {
  const copy = messages[props.locale]
  const onHeader = props.tone === 'header'
  const choices = props.options

  if (choices.length === 0) {
    return (
      <View style={styles.gate}>
        <Text style={styles.gateText}>
          {props.currentYearCode === null
            ? copy.gates.noEnrolmentNoYear
            : interpolate(copy.gates.noEnrolment, { year: props.currentYearCode })}
        </Text>
        {props.onChooseEnrolment === undefined ? null : (
          <Pressable accessibilityRole="button" onPress={props.onChooseEnrolment} style={styles.gateAction}>
            <Text style={styles.gateActionLabel}>{copy.gates.noEnrolmentAction}</Text>
          </Pressable>
        )}
      </View>
    )
  }

  const activeId = props.selected?.diaId ?? choices[0]?.diaId ?? 0
  const shown = choices.find((choice) => choice.diaId === activeId) ?? choices[0]
  const pastYear = isHistorical(shown?.yearCode ?? null, props.currentYearCode)
  const historicalGate = props.mode !== 'chooser' && pastYear

  if (historicalGate) {
    const currentYear = choices.find((choice) => choice.yearCode === props.currentYearCode)
    return (
      <View style={styles.historical}>
        <Text style={[styles.historicalText, onHeader ? styles.onHeader : null]}>
          {interpolate(copy.gates.historicalYear, { year: shown?.yearCode ?? '' })}
        </Text>
        {currentYear === undefined ? null : (
          <Pressable
            accessibilityRole="button"
            onPress={() => props.onSelect(currentYear)}
            style={styles.gateAction}
          >
            <Text style={[styles.gateActionLabel, onHeader ? styles.onHeader : null]}>
              {copy.gates.historicalYearAction}
            </Text>
          </Pressable>
        )}
      </View>
    )
  }

  if (choices.length === 1) {
    return (
      <View style={[styles.fixed, onHeader ? styles.fixedHeader : null]}>
        <Text style={[styles.fixedLabel, onHeader ? styles.onHeaderMuted : null]}>
          {copy.yearSelector.label}
        </Text>
        <Text style={[styles.fixedYear, onHeader ? styles.onHeader : null]}>
          {shown?.yearCode ?? ''}
          {shown?.label === undefined || shown.label === '' ? '' : ` — ${shown.label}`}
        </Text>
        {onHeader && pastYear ? (
          <Text style={styles.readOnlyBadge}>{copy.gates.historicalYearShort}</Text>
        ) : null}
      </View>
    )
  }

  return (
    <View style={styles.chooser}>
      <ScrollView
        horizontal
        nestedScrollEnabled
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        accessibilityLabel={copy.yearSelector.label}
      >
        {choices.map((choice) => {
          const active = choice.diaId === activeId
          return (
            <Pressable
              key={choice.diaId}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => props.onSelect(choice)}
              style={[
                styles.chip,
                onHeader ? styles.chipHeader : null,
                active ? (onHeader ? styles.chipActiveHeader : styles.chipActive) : null,
              ]}
            >
              <Text
                style={[
                  styles.chipLabel,
                  onHeader ? styles.chipLabelHeader : null,
                  active ? (onHeader ? styles.chipLabelActiveHeader : styles.chipLabelActive) : null,
                ]}
              >
                {choice.yearCode ?? ''}
                {choice.label === '' ? '' : ` — ${choice.label}`}
              </Text>
            </Pressable>
          )
        })}
      </ScrollView>
      {onHeader && pastYear ? (
        <Text style={styles.readOnlyBadge}>{copy.gates.historicalYearShort}</Text>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  chooser: {
    gap: space.xs,
  },
  row: {
    flexDirection: 'row',
    gap: space.sm,
  },
  readOnlyBadge: {
    ...type.label,
    alignSelf: 'flex-start',
    backgroundColor: colours.onHeader.badge,
    borderRadius: radius.pill,
    color: colours.white,
    overflow: 'hidden',
    paddingHorizontal: space.sm,
    paddingVertical: 2,
  },
  chip: {
    backgroundColor: colours.white,
    borderColor: colours.ring,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: space.md,
    paddingVertical: 6,
  },
  chipHeader: {
    backgroundColor: colours.onHeader.chip,
    borderColor: colours.onHeader.chipRing,
  },
  chipActive: {
    backgroundColor: colours.green,
    borderColor: colours.green,
  },
  chipActiveHeader: {
    backgroundColor: colours.white,
    borderColor: colours.white,
  },
  chipLabel: {
    ...type.small,
    color: colours.green,
    fontWeight: '700',
  },
  chipLabelHeader: {
    color: colours.white,
  },
  chipLabelActive: {
    color: colours.white,
  },
  chipLabelActiveHeader: {
    color: colours.green,
  },
  fixed: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.xs,
  },
  fixedHeader: {
    alignItems: 'center',
  },
  fixedLabel: {
    ...type.small,
    color: colours.muted,
  },
  fixedYear: {
    ...type.subheading,
    color: colours.ink,
  },
  onHeader: {
    color: colours.white,
  },
  onHeaderMuted: {
    color: colours.onHeader.muted,
  },
  gate: {
    backgroundColor: colours.white,
    borderColor: colours.ring,
    borderRadius: radius.panel,
    borderWidth: 1,
    gap: space.sm,
    padding: space.lg,
  },
  gateText: {
    ...type.body,
    color: colours.ink,
    fontWeight: '700',
  },
  gateAction: {
    alignSelf: 'flex-start',
    paddingVertical: space.sm,
  },
  gateActionLabel: {
    ...type.body,
    color: colours.green,
    fontWeight: '800',
  },
  historical: {
    gap: space.sm,
  },
  historicalText: {
    ...type.body,
    color: colours.gold,
    fontWeight: '700',
  },
})
