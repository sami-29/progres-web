import type { Discharge, ProgresClient } from '@progres/client'
import { useProgresQuery } from '@progres/hooks'
import { DEFAULT_LOCALE, type Locale } from '@progres/i18n'
import { StyleSheet, Text, View } from 'react-native'
import { ScreenFrame } from '../components/ScreenFrame'
import { Card } from '../components/parts'
import { YearLine } from '../components/YearLine'
import { COLORS, SPACING } from '../components/theme'
import {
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
      frame: academic.context,
      query: singleQuery<Discharge | null>(queryPart(discharge)),
      session: academic.session,
      online: academic.online,
      now: Date.now(),
      staleTime: staleTimeOf(QUITUS_TIER, scope, academic.currentYearCode),
      gate: academic.frame.gate,
    },
    locale,
  )

  const copy = quitusText(locale)
  const content = view.data === null ? null : quitusView(locale, view.data)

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
      header={<YearLine locale={locale} frame={academic} />}
    >
      {content === null ? null : (
        <View style={styles.list}>
          {content.rows.map((row) => (
            <Card key={row.level}>
              <View style={styles.level} testID={`quitus:${row.level}`}>
                <Text style={styles.label}>{row.label}</Text>
                <Text style={styles.status}>{row.status}</Text>
              </View>
              {row.reason === null ? null : (
                <View style={styles.reason}>
                  <Text style={styles.label}>{content.reasonLabel}</Text>
                  {/* The rejection motif is upstream data: it keeps its own script and direction. */}
                  <Text style={styles.reasonText}>{row.reason}</Text>
                </View>
              )}
            </Card>
          ))}
        </View>
      )}
    </ScreenFrame>
  )
}


const styles = StyleSheet.create({
  list: {
    gap: SPACING.small,
  },
  level: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: SPACING.small,
    justifyContent: 'space-between',
  },
  label: {
    color: COLORS.muted,
    fontSize: 14,
  },
  status: {
    color: COLORS.ink,
    fontSize: 16,
    fontWeight: '600',
  },
  reason: {
    gap: SPACING.tight,
    paddingTop: SPACING.small,
  },
  reasonText: {
    color: COLORS.ink,
    fontSize: 14,
  },
})
