import type { Discharge, ProgresClient } from '@progres/client'
import { useProgresQuery } from '@progres/hooks'
import { DEFAULT_LOCALE, type Locale } from '@progres/i18n'
import { Fragment } from 'react'
import { View } from 'react-native'
import { Text } from '../components/Text'
import { ScreenFrame } from '../components/ScreenFrame'
import { GuideCapsule, useGuideFrameStyles } from '../components/GuideFrame'
import { SkeletonBlock } from '../components/notices'
import { YearPicker } from '../components/YearPicker'
import { space, themedStyles, type } from '../theme'
import {
  frameGate,
  keepHeld,
  noStudentKey,
  queryPart,
  screenView,
  stateMessage,
  singleQuery,
  staleTimeOf,
} from './academic'
import { QUITUS_STATES, QUITUS_TIER, quitusText, quitusView } from './quitus'
import { useAcademicFrame } from './useAcademicFrame'

export interface QuitusScreenProps {
  readonly client: ProgresClient
  readonly locale?: Locale
}

/**
 * Quitus on the phone: the five `sit_*` levels with their status and, when MESRS gave one, the
 * rejection motif — read-only, and with no print control (mobile has no browser print).
 */
export function QuitusScreen({ client, locale = DEFAULT_LOCALE }: QuitusScreenProps) {
  const styles = useStyles()
  const guide = useGuideFrameStyles()
  const academic = useAcademicFrame(client, locale)
  const scope = academic.frame.scope
  const keys = academic.keys

  const discharge = useProgresQuery(client, {
    key: keys?.discharge() ?? noStudentKey('discharge'),
    tier: QUITUS_TIER,
    fetch: ({ session }) => client.getDischarge(session.uuid),
  })

  const view = screenView<Discharge | null>(
    {
      ...keepHeld(
        academic.context,
        singleQuery<Discharge | null>(queryPart(discharge)),
        scope === null || discharge.data === undefined
          ? null
          : { data: discharge.data, dataUpdatedAt: discharge.dataUpdatedAt },
      ),
      session: academic.session,
      online: academic.online,
      now: Date.now(),
      staleTime: staleTimeOf(QUITUS_TIER, scope, academic.currentYearCode),
      gate: frameGate(academic.context, academic.frame),
    },
    locale,
  )

  const copy = quitusText(locale)
  const content = view.data === null ? null : quitusView(locale, view.data)
  const showsContent = view.kind === 'ready' || view.kind === 'cached' || view.kind === 'saved-copy'

  return (
    <ScreenFrame
      locale={locale}
      title={copy.title}
      kind={view.kind}
      states={QUITUS_STATES}
      banner={view.banner}
      message={stateMessage(view.kind, view.gate, copy.empty)}
      onRetry={() => {
        discharge.refetch(); academic.refresh()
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
      field={
        view.kind === 'loading' ? (
          <SkeletonBlock height={96} />
        ) : content !== null && showsContent ? (
          <Text style={guide.display}>{content.standing}</Text>
        ) : null
      }
    >
      {content === null ? null : (
        <View style={guide.sheet}>
          {content.rows.map((row, index) => (
            <Fragment key={row.level}>
              {index === 0 ? null : <View style={guide.rule} />}
              <View style={styles.level} testID={`quitus:${row.level}`}>
                <View style={styles.line}>
                  <Text style={[guide.rowModule, styles.name]}>{row.label}</Text>
                  {row.state === 'cleared' ? (
                    // Cleared is the normal case: only its name shows, and it is still read.
                    <Text style={guide.hiddenTitle}>{row.status}</Text>
                  ) : (
                    <GuideCapsule
                      tone={row.state === 'blocked' ? 'fail' : 'neutral'}
                      testID={`quitus:chip:${row.level}`}
                    >
                      {row.status}
                    </GuideCapsule>
                  )}
                </View>
                {row.reason === null ? null : (
                  <View style={styles.reason}>
                    <Text style={guide.muted}>{content.reasonLabel}</Text>
                    {/* The rejection motif is upstream data: it keeps its own script and direction. */}
                    <Text style={styles.reasonText}>{row.reason}</Text>
                  </View>
                )}
              </View>
            </Fragment>
          ))}
        </View>
      )}
    </ScreenFrame>
  )
}

const useStyles = themedStyles((colours) => ({
  level: {
    gap: space.xs,
    justifyContent: 'center',
    minHeight: 60,
    paddingHorizontal: space.sm,
    paddingVertical: space.xs,
  },
  line: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space.sm,
    justifyContent: 'space-between',
  },
  name: {
    flexShrink: 1,
  },
  reason: {
    gap: 2,
  },
  reasonText: {
    ...type.label,
    color: colours['error-ink'],
  },
}))
