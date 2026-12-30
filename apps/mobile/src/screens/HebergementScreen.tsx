import type { Accommodation, ProgresClient } from '@progres/client'
import { useProgresQuery } from '@progres/hooks'
import { forYear } from '@progres/hooks/selection'
import { DEFAULT_LOCALE, type Locale } from '@progres/i18n'
import { View } from 'react-native'
import { Text } from '../components/Text'
import { ScreenFrame } from '../components/ScreenFrame'
import { useGuideFrameStyles } from '../components/GuideFrame'
import { SkeletonBlock } from '../components/notices'
import { Card, Field } from '../components/parts'
import { YearPicker } from '../components/YearPicker'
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
import { HEBERGEMENT_STATES, HEBERGEMENT_TIER, hebergementText, hebergementView } from './hebergement'
import { useAcademicFrame } from './useAcademicFrame'

export interface HebergementScreenProps {
  readonly client: ProgresClient
  readonly locale?: Locale
}

/**
 * Hébergement on the phone: the selected year's residence record as MESRS holds it, read-only. The renewal POST
 * is out of scope (spec #25, Excluded), so the screen carries no action in any state.
 */
export function HebergementScreen({ client, locale = DEFAULT_LOCALE }: HebergementScreenProps) {
  const guide = useGuideFrameStyles()
  const academic = useAcademicFrame(client, locale)
  const scope = academic.frame.scope
  const keys = academic.keys
  const diaId = scope?.diaId ?? null

  const records = useProgresQuery(client, {
    key: keys !== null && scope !== null ? keys.accommodation(scope.diaId) : noStudentKey('accommodation'),
    tier: HEBERGEMENT_TIER,
    fetch: ({ session }) =>
      scope === null
        ? Promise.resolve<readonly Accommodation[]>([])
        : // MESRS lists every year in one answer; the screen reads the selected one, as the web does.
          client.listAccommodationRequests(session.uuid).then((rows) => forYear(rows, scope.yearCode)),
  })

  const view = screenView<readonly Accommodation[]>(
    {
      ...keepHeld(
        academic.context,
        singleQuery<readonly Accommodation[]>(queryPart(records)),
        scope === null || records.data === undefined
          ? null
          : { data: records.data, dataUpdatedAt: records.dataUpdatedAt },
      ),
      session: academic.session,
      online: academic.online,
      now: Date.now(),
      staleTime: staleTimeOf(HEBERGEMENT_TIER, scope, academic.currentYearCode),
      gate: frameGate(academic.context, academic.frame),
    },
    locale,
  )

  const copy = hebergementText(locale)
  const content = hebergementView(locale, view.data ?? [])
  const shows = view.kind === 'ready' || view.kind === 'cached' || view.kind === 'saved-copy'

  return (
    <ScreenFrame
      locale={locale}
      title={copy.title}
      kind={view.kind}
      states={HEBERGEMENT_STATES}
      banner={view.banner}
      // An Empty is this screen's status, so the field says it.
      message={view.kind === 'empty' ? null : stateMessage(view.kind, view.gate, copy.empty)}
      onRetry={() => {
        records.refetch(); academic.refresh()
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
        ) : view.kind === 'empty' ? (
          <Text style={guide.sentence}>{copy.empty}</Text>
        ) : shows ? (
          // MESRS sends no request status for accommodation: only that a record exists.
          <Text style={guide.display}>{content.onRecord}</Text>
        ) : null
      }
    >
      {content.rows.map((row, index) => (
        <Card key={index}>
          <Field locale={locale} label={content.labels.year} value={row.year} latin first />
          <Field locale={locale} label={content.labels.provider} value={row.provider} />
          <Field locale={locale} label={content.labels.residence} value={row.residence} />
          <Field locale={locale} label={content.labels.pavilion} value={row.pavilion} />
        </Card>
      ))}
    </ScreenFrame>
  )
}
