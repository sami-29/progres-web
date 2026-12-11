import type { Accommodation, ProgresClient } from '@progres/client'
import { useProgresQuery } from '@progres/hooks'
import { DEFAULT_LOCALE, type Locale } from '@progres/i18n'
import { StyleSheet, Text } from 'react-native'
import { ScreenFrame } from '../components/ScreenFrame'
import { Card, Field } from '../components/parts'
import { YearLine } from '../components/YearLine'
import { COLORS } from '../components/theme'
import {
  noStudentKey,
  queryPart,
  screenView,
  stateMessage,
  singleQuery,
  staleTimeOf,
} from './academic'
import { HEBERGEMENT_STATES, HEBERGEMENT_TIER, hebergementText, hebergementView } from './hebergement'
import { useAcademicFrame } from './useAcademicFrame'

export interface HebergementScreenProps {
  readonly client: ProgresClient
  readonly locale?: Locale
}

/**
 * Hébergement on the phone: the residence record as MESRS holds it, read-only. The renewal POST
 * is out of scope (spec #25, Excluded), so the screen carries no action in any state.
 */
export function HebergementScreen({ client, locale = DEFAULT_LOCALE }: HebergementScreenProps) {
  const academic = useAcademicFrame(client, locale)
  const scope = academic.frame.scope
  const keys = academic.keys
  const diaId = scope?.diaId ?? null

  const records = useProgresQuery(client, {
    key: keys !== null && scope !== null ? keys.accommodation(scope.diaId) : noStudentKey('accommodation'),
    tier: HEBERGEMENT_TIER,
    fetch: ({ session }) =>
      diaId === null
        ? Promise.resolve<Accommodation[]>([])
        : client.listAccommodationRequests(session.uuid),
  })

  const view = screenView<readonly Accommodation[]>(
    {
      frame: academic.context,
      query: singleQuery<readonly Accommodation[]>(queryPart(records)),
      session: academic.session,
      online: academic.online,
      now: Date.now(),
      staleTime: staleTimeOf(HEBERGEMENT_TIER, scope, academic.currentYearCode),
      gate: academic.frame.gate,
    },
    locale,
  )

  const copy = hebergementText(locale)
  const content = hebergementView(locale, view.data ?? [])

  return (
    <ScreenFrame
      locale={locale}
      title={copy.title}
      kind={view.kind}
      states={HEBERGEMENT_STATES}
      banner={view.banner}
      message={stateMessage(view.kind, view.gate, copy.empty)}
      onRetry={() => {
        records.refetch(); academic.refresh()
      }}
      header={<YearLine locale={locale} frame={academic} />}
    >
      {content.rows.length === 0 ? (
        <Text style={styles.missing}>{copy.empty}</Text>
      ) : (
        content.rows.map((row, index) => (
          <Card key={index}>
            <Field locale={locale} label={content.labels.year} value={row.year} latin />
            <Field locale={locale} label={content.labels.provider} value={row.provider} />
            <Field locale={locale} label={content.labels.residence} value={row.residence} />
            <Field locale={locale} label={content.labels.pavilion} value={row.pavilion} />
          </Card>
        ))
      )}
    </ScreenFrame>
  )
}


const styles = StyleSheet.create({
  missing: {
    color: COLORS.muted,
    fontSize: 14,
  },
})
