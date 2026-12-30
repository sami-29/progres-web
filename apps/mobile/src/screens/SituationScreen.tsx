import type { ProgresClient } from '@progres/client'
import { guideTints } from '@progres/guide-map'
import { createProgresQueryOptions } from '@progres/hooks'
import { DEFAULT_LOCALE, messages, type Locale } from '@progres/i18n'
import { useQueryClient } from '@tanstack/react-query'
import { Fragment, useEffect, useMemo, useSyncExternalStore } from 'react'
import { Pressable, View } from 'react-native'
import { Text } from '../components/Text'
import { ScreenFrame } from '../components/ScreenFrame'
import { useGuideFrameStyles } from '../components/GuideFrame'
import { SkeletonBlock } from '../components/notices'
import { RowAction } from '../components/parts'
import { YearPicker } from '../components/YearPicker'
import { radius, space, themedStyles, wash } from '../theme'
import {
  frameGate,
  keepHeld,
  noScreenRead,
  screenView,
  staleTimeOf,
  stateMessage,
} from './academic'
import {
  SITUATION_SEGMENTS,
  SITUATION_STATES,
  SITUATION_TIER,
  createSituationController,
  segmentView,
  situationSpec,
  situationText,
  situationView,
  type SegmentResult,
  type SegmentState,
} from './situation'
import { useAcademicFrame } from './useAcademicFrame'

export interface SituationScreenProps {
  readonly client: ProgresClient
  readonly locale?: Locale
}

/**
 * Situation administrative on the phone: all four sections are read on entry. When none has
 * anything on record the field says so in one line; otherwise only the sections with entries (or
 * a failed read) are listed, each one expandable. Their rows were never captured, so a section
 * opens onto an unavailable detail rather than an invented row. A Saved copy reads the cache and
 * never calls MESRS.
 */
export function SituationScreen({ client, locale = DEFAULT_LOCALE }: SituationScreenProps) {
  const styles = useStyles()
  const guide = useGuideFrameStyles()
  const academic = useAcademicFrame(client, locale)
  const queryClient = useQueryClient()
  const scope = academic.frame.scope
  const keys = academic.keys
  const session = academic.session

  const view = screenView<true>(
    {
      ...keepHeld(
        academic.context,
        noScreenRead,
        scope === null || academic.heldAt === null
          ? null
          : { data: true, dataUpdatedAt: academic.heldAt },
      ),
      session,
      online: academic.online,
      now: Date.now(),
      staleTime: staleTimeOf(SITUATION_TIER, scope, academic.currentYearCode),
      gate: frameGate(academic.context, academic.frame),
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

  useEffect(() => {
    if (scope !== null && keys !== null) controller.start()
  }, [controller, scope, keys])

  // The snapshot names every segment's state, so an answer that lands redraws its row.
  const snapshot = (): string =>
    [controller.open(), ...SITUATION_SEGMENTS.map((segment) => stateKey(controller.state(segment)))].join()
  useSyncExternalStore(controller.subscribe, snapshot, snapshot)
  const opened = controller.open()
  const copy = situationText(locale)
  const situation = situationView(
    locale,
    SITUATION_SEGMENTS.map((segment) => controller.state(segment)),
  )
  const shows = view.kind === 'ready' || view.kind === 'cached' || view.kind === 'saved-copy'
  const fact = shows ? situation.standing : null
  const sections = shows ? situation.sections : []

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
      header={
        academic.frame.selected === null ? null : (
          <View style={guide.sheet}>
            <YearPicker
              locale={locale}
              options={academic.frame.entries}
              selectedDiaId={academic.frame.selected?.diaId ?? null}
              currentYearCode={academic.currentYearCode}
              onSelect={academic.select}
            />
          </View>
        )
      }
      // Until the four reads prove a standing, the title stands there.
      drawTitle={fact === null}
      field={
        view.kind === 'loading' || (shows && fact === null && sections.length === 0) ? (
          <SkeletonBlock height={96} />
        ) : fact === null ? null : (
          <Text style={guide.sentence}>{fact}</Text>
        )
      }
    >
      {sections.length === 0 ? null : (
        <View style={guide.sheet}>
          {sections.map((segment, index) => {
            const shown = segmentView(locale, segment, controller.state(segment))
            const isOpen = opened === segment
            return (
              <Fragment key={segment}>
                {index === 0 ? null : <View style={guide.rule} />}
                <View testID={`situation:${segment}`}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: isOpen }}
                    onPress={() => controller.toggle(segment)}
                    style={[styles.toggle, isOpen ? styles.open : null]}
                  >
                    <Text style={guide.rowModule}>{shown.label}</Text>
                    <View
                      accessibilityElementsHidden
                      importantForAccessibility="no-hide-descendants"
                      style={[styles.caret, isOpen ? styles.caretOpen : null]}
                    />
                  </Pressable>
                  {isOpen && (shown.message !== null || shown.retry) ? (
                    <View style={styles.panel}>
                      {shown.message === null ? null : (
                        <Text style={guide.muted}>{shown.message}</Text>
                      )}
                      {shown.retry ? (
                        <RowAction
                          label={messages[locale].state.retry}
                          onPress={() => controller.retry(segment)}
                          testID={`situation:retry:${segment}`}
                        />
                      ) : null}
                    </View>
                  ) : null}
                </View>
              </Fragment>
            )
          })}
        </View>
      )}
    </ScreenFrame>
  )
}

const stateKey = (state: SegmentState): string =>
  state.status === 'ready' ? state.result : state.status

const useStyles = themedStyles((colours) => ({
  toggle: {
    alignItems: 'center',
    borderRadius: radius.row,
    flexDirection: 'row',
    gap: space.sm,
    justifyContent: 'space-between',
    minHeight: 60,
    paddingHorizontal: space.sm,
  },
  open: {
    backgroundColor: wash(colours.surface, colours.ink, guideTints.locator),
  },
  caret: {
    borderBottomWidth: 2,
    borderColor: colours.ink,
    borderRightWidth: 2,
    height: 8,
    marginHorizontal: space.xs,
    transform: [{ rotate: '45deg' }],
    width: 8,
  },
  caretOpen: {
    transform: [{ rotate: '225deg' }],
  },
  panel: {
    gap: space.xs,
    padding: space.sm,
  },
}))
