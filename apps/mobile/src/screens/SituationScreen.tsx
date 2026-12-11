import type { ProgresClient } from '@progres/client'
import { createProgresQueryOptions } from '@progres/hooks'
import { DEFAULT_LOCALE, messages, type Locale } from '@progres/i18n'
import { useQueryClient } from '@tanstack/react-query'
import { useMemo, useSyncExternalStore } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { ScreenFrame } from '../components/ScreenFrame'
import { RowAction } from '../components/parts'
import { YearLine } from '../components/YearLine'
import { COLORS, RADIUS, SPACING } from '../components/theme'
import { noScreenRead, screenView, staleTimeOf, stateMessage } from './academic'
import {
  SITUATION_SEGMENTS,
  SITUATION_STATES,
  SITUATION_TIER,
  createSituationController,
  segmentView,
  situationSpec,
  situationText,
  type SegmentResult,
} from './situation'
import { useAcademicFrame } from './useAcademicFrame'

export interface SituationScreenProps {
  readonly client: ProgresClient
  readonly locale?: Locale
}

/**
 * Situation administrative on the phone: four segments, each read the first time it is opened
 * and never on mount. Absences, exclusions, congés and dettes were empty in the only capture, so
 * a non-empty answer is worded as an unavailable detail rather than an invented row. A Saved
 * copy reads the cache and never calls MESRS.
 */
export function SituationScreen({ client, locale = DEFAULT_LOCALE }: SituationScreenProps) {
  const academic = useAcademicFrame(client, locale)
  const queryClient = useQueryClient()
  const scope = academic.frame.scope
  const keys = academic.keys
  const session = academic.session

  const view = screenView<true>(
    {
      frame: academic.context,
      query: noScreenRead,
      session,
      online: academic.online,
      now: Date.now(),
      staleTime: staleTimeOf(SITUATION_TIER, scope, academic.currentYearCode),
      gate: academic.frame.gate,
    },
    locale,
  )

  const controller = useMemo(
    () =>
      createSituationController({
        session,
        read: async (segment): Promise<SegmentResult> => {
          if (scope === null || keys === null) return 'empty'
          const spec = situationSpec(client, keys, scope, segment)
          return queryClient.fetchQuery(createProgresQueryOptions(client, spec))
        },
        cache: (segment) => {
          if (scope === null || keys === null) return undefined
          return queryClient.getQueryData(situationSpec(client, keys, scope, segment).key)
        },
      }),
    [client, keys, scope, session, queryClient],
  )

  const opened = useSyncExternalStore(controller.subscribe, controller.open, controller.open)
  const copy = situationText(locale)

  return (
    <ScreenFrame
      locale={locale}
      title={copy.title}
      kind={view.kind}
      states={SITUATION_STATES}
      banner={view.banner}
      message={stateMessage(view.kind, view.gate, copy.empty)}
      onRetry={() => {
        academic.refresh()
      }}
      header={<YearLine locale={locale} frame={academic} />}
    >
      {SITUATION_SEGMENTS.map((segment) => {
        const shown = segmentView(locale, segment, controller.state(segment))
        const isOpen = opened === segment
        return (
          <View key={segment} style={styles.segment} testID={`situation:${segment}`}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}
              onPress={() => controller.toggle(segment)}
              style={styles.toggle}
            >
              <Text style={styles.toggleLabel}>{shown.label}</Text>
            </Pressable>
            {isOpen && shown.message !== null ? (
              <Text style={styles.message}>{shown.message}</Text>
            ) : null}
            {isOpen && shown.retry ? (
              <RowAction
                label={messages[locale].state.retry}
                onPress={() => controller.retry(segment)}
                testID={`situation:retry:${segment}`}
              />
            ) : null}
          </View>
        )
      })}
    </ScreenFrame>
  )
}

const styles = StyleSheet.create({
  segment: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.line,
    borderRadius: RADIUS.card,
    borderWidth: StyleSheet.hairlineWidth,
    gap: SPACING.small,
    padding: SPACING.medium,
  },
  toggle: {
    justifyContent: 'center',
    minHeight: SPACING.tap,
  },
  toggleLabel: {
    color: COLORS.ink,
    fontSize: 16,
    fontWeight: '600',
  },
  message: {
    color: COLORS.muted,
    fontSize: 14,
  },
})
