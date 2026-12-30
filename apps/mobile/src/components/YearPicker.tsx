import { interpolate, messages, type Locale } from '@progres/i18n'
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { radius, space, themedStyles, type, useGuideColours } from '../theme'
import { Text } from './Text'
import { ltrIsolate } from './ui'

/** One enrollment as the picker shows it: the year, and the student's own filière label. */
export interface YearPickerOption {
  readonly diaId: number
  readonly yearCode: string | null
  readonly label: string
}

export interface YearPickerProps {
  readonly locale: Locale
  /** Current year first, then the past years newest first. */
  readonly options: readonly YearPickerOption[]
  readonly selectedDiaId: number | null
  readonly currentYearCode: string | null
  readonly onSelect: (option: YearPickerOption) => void
  /** Where "Choisir une inscription" goes when there is no enrollment; omitted, no action. */
  readonly onChooseEnrollment?: () => void
}

/**
 * The year control every year-dependent screen carries, under its title and in the same place
 * (spec 2026-12-09, item 8): the selected year is always on screen, past years included, and a
 * past year is read like any other, with no read-only wording. One enrollment is a fixed label;
 * several open a list of the years. No enrollment names why, with the one way out (ADR 0006).
 */
export function YearPicker(props: YearPickerProps) {
  const styles = useStyles()
  const copy = messages[props.locale]
  const [open, setOpen] = useState(false)
  const options = props.options

  if (options.length === 0) {
    return (
      <View style={styles.gate} testID="year-picker:none">
        <Text style={styles.gateText}>
          {props.currentYearCode === null
            ? copy.gates.noEnrollmentNoYear
            : interpolate(copy.gates.noEnrollment, { year: props.currentYearCode })}
        </Text>
        {props.onChooseEnrollment === undefined ? null : (
          <Pressable accessibilityRole="button" onPress={props.onChooseEnrollment} style={styles.gateAction}>
            <Text style={styles.gateActionLabel}>{copy.gates.noEnrollmentAction}</Text>
          </Pressable>
        )}
      </View>
    )
  }

  const shown = options.find((option) => option.diaId === props.selectedDiaId) ?? options[0]!
  const value = (
    <>
      <Text style={styles.year}>{ltrIsolate(shown.yearCode ?? '')}</Text>
      {shown.label === '' ? null : (
        <Text numberOfLines={1} style={styles.filiere}>
          {shown.label}
        </Text>
      )}
    </>
  )

  if (options.length === 1) {
    return (
      <View style={styles.bar} testID="year-picker:fixed">
        <Text style={styles.short}>{copy.yearSelector.short}</Text>
        <View style={styles.fixed}>{value}</View>
      </View>
    )
  }

  return (
    <View style={styles.picker}>
      <View style={styles.bar}>
        {/* The control that changes every figure on the screen names itself on the screen. */}
        <Text style={styles.short} importantForAccessibility="no">
          {copy.yearSelector.short}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.yearSelector.label}
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen((value) => !value)}
          style={styles.trigger}
          testID="year-picker"
        >
          <View style={styles.value}>{value}</View>
          <Chevron open={open} />
        </Pressable>
      </View>

      {open ? (
        <View accessibilityRole="radiogroup" accessibilityLabel={copy.yearSelector.label} style={styles.list}>
          {options.map((option, index) => {
            const selected = option.diaId === shown.diaId
            const current = option.yearCode !== null && option.yearCode === props.currentYearCode
            return (
              <Pressable
                key={option.diaId}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                onPress={() => {
                  setOpen(false)
                  if (!selected) props.onSelect(option)
                }}
                style={[styles.option, index > 0 && styles.optionRule, selected && styles.optionSelected]}
                testID={`year-picker:${option.diaId}`}
              >
                <View style={styles.optionYear}>
                  <Text style={styles.year}>{ltrIsolate(option.yearCode ?? '')}</Text>
                  {current ? <Text style={styles.current}>{copy.yearSelector.current}</Text> : null}
                </View>
                {option.label === '' ? null : <Text style={styles.filiere}>{option.label}</Text>}
              </Pressable>
            )
          })}
        </View>
      ) : null}
    </View>
  )
}

const useStyles = themedStyles((colours) => ({
  picker: {
    gap: space.xs,
  },
  bar: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  short: {
    ...type.label,
    color: colours.ink,
  },
  fixed: {
    alignItems: 'baseline',
    flexDirection: 'row',
    flexShrink: 1,
    flexWrap: 'wrap',
    gap: space.xs,
  },
  trigger: {
    alignItems: 'center',
    backgroundColor: colours.surface,
    borderRadius: radius.capsule,
    flexDirection: 'row',
    flexShrink: 1,
    gap: space.sm,
    minHeight: space.tap,
    paddingEnd: 14,
    paddingStart: 18,
  },
  value: {
    alignItems: 'baseline',
    flexDirection: 'row',
    flexShrink: 1,
    gap: space.xs,
  },
  year: {
    ...type.control,
    color: colours.ink,
    fontWeight: '800',
  },
  filiere: {
    ...type.small,
    color: colours.secondary,
    flexShrink: 1,
  },
  list: {
    backgroundColor: colours.surface,
    borderRadius: radius.sheetPhone,
    overflow: 'hidden',
    paddingHorizontal: space.xs,
  },
  option: {
    gap: 2,
    justifyContent: 'center',
    minHeight: space.tap,
    paddingHorizontal: space.sm,
    paddingVertical: space.xs,
  },
  optionRule: {
    borderColor: colours.rule,
    borderTopWidth: 1,
  },
  optionSelected: {
    backgroundColor: colours.selection,
    borderRadius: radius.option,
  },
  optionYear: {
    alignItems: 'baseline',
    flexDirection: 'row',
    gap: space.xs,
  },
  current: {
    ...type.small,
    color: colours.secondary,
  },
  gate: {
    gap: space.sm,
  },
  gateText: {
    ...type.body,
    color: colours.ink,
    fontWeight: '700',
  },
  gateAction: {
    alignSelf: 'flex-start',
    backgroundColor: colours.action,
    borderRadius: radius.capsule,
    justifyContent: 'center',
    minHeight: space.tap,
    paddingHorizontal: space.lg,
  },
  gateActionLabel: {
    ...type.control,
    color: colours['on-action'],
  },
}))

/** The web's caret (`year-picker-caret`), pointing up while the list is open. */
function Chevron({ open }: { readonly open: boolean }) {
  const { ink } = useGuideColours()
  return (
    <Svg
      width={12}
      height={8}
      viewBox="0 0 12 8"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      testID="year-picker-chevron"
    >
      <Path d={open ? 'M1 6.5 6 1.5 11 6.5' : 'M1 1.5 6 6.5 11 1.5'} fill="none" stroke={ink} strokeWidth={2} />
    </Svg>
  )
}
