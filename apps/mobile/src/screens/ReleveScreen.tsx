import type { AnnualReport, PeriodReport, ProgresClient } from '@progres/client'
import { DEFAULT_LOCALE, type Locale } from '@progres/i18n'
import { useProgresQuery } from '@progres/hooks'
import { StyleSheet, Text, View } from 'react-native'
import { ScreenFrame } from '../components/ScreenFrame'
import { Card, Field, Section } from '../components/parts'
import { YearLine } from '../components/YearLine'
import { COLORS, SPACING } from '../components/theme'
import {
  combineQueries,
  noStudentKey,
  queryPart,
  screenView,
  stateMessage,
  staleTimeOf,
} from './academic'
import {
  RELEVE_STATES,
  RELEVE_TIER,
  releveIsEmpty,
  releveText,
  releveView,
  type ReleveData,
} from './releve'
import { useAcademicFrame } from './useAcademicFrame'

export interface ReleveScreenProps {
  readonly client: ProgresClient
  readonly locale?: Locale
}

/**
 * Relevé on the phone: the same periods, units, modules and annual summary as web, and no print
 * or export control — mobile has neither (inventory, "Platform differences").
 */
export function ReleveScreen({ client, locale = DEFAULT_LOCALE }: ReleveScreenProps) {
  const academic = useAcademicFrame(client, locale)
  const scope = academic.frame.scope
  const keys = academic.keys
  const diaId = scope?.diaId ?? null

  const periods = useProgresQuery(client, {
    key: keys !== null && scope !== null ? keys.bilan(scope) : noStudentKey('bilan'),
    tier: RELEVE_TIER,
    fetch: ({ session }) =>
      diaId === null ? Promise.resolve<PeriodReport[]>([]) : client.listPeriodReports(session.uuid, diaId),
  })
  const annual = useProgresQuery(client, {
    key: keys !== null && scope !== null ? keys.annualReport(scope) : noStudentKey('annual-report'),
    tier: RELEVE_TIER,
    fetch: ({ session }) =>
      diaId === null
        ? Promise.resolve<AnnualReport | null>(null)
        : client.getAnnualReport(session.uuid, diaId),
  })

  const query = combineQueries<ReleveData>(
    [queryPart(periods), queryPart(annual)],
    (values) => ({
      periods: (values[0] as PeriodReport[] | null | undefined) ?? [],
      annual: (values[1] as AnnualReport | null | undefined) ?? null,
    }),
  )
  const view = screenView<ReleveData>(
    {
      frame: academic.context,
      query,
      session: academic.session,
      online: academic.online,
      now: Date.now(),
      staleTime: staleTimeOf(RELEVE_TIER, scope, academic.currentYearCode),
      gate: academic.frame.gate,
      isEmpty: releveIsEmpty,
    },
    locale,
  )

  const copy = releveText(locale)
  const content = releveView(locale, view.data ?? { periods: [], annual: null })

  return (
    <ScreenFrame
      locale={locale}
      title={copy.title}
      kind={view.kind}
      states={RELEVE_STATES}
      banner={view.banner}
      message={stateMessage(view.kind, view.gate, copy.empty)}
      onRetry={() => {
        periods.refetch(); annual.refetch(); academic.refresh()
      }}
      header={<YearLine locale={locale} frame={academic} />}
    >
      <Section locale={locale} title={content.periodsLabel}>
        {content.periods.length === 0 ? (
          <Text style={styles.missing}>{content.noPeriods}</Text>
        ) : (
          content.periods.map((period, index) => (
            <Card key={index}>
              <Text style={styles.name}>
                {period.name}
                {period.level === null ? null : <Text style={styles.muted}> — {period.level}</Text>}
              </Text>
              <Field locale={locale} label={content.averageLabel} value={period.average} />
              <Field locale={locale} label={content.creditsLabel} value={period.credits} />
              {period.units.map((unit, unitIndex) => (
                <View key={unitIndex} style={styles.unit}>
                  <Text style={styles.unitName}>
                    {unit.name}
                    {unit.nature === null ? null : (
                      <Text style={styles.muted}> — {unit.nature}</Text>
                    )}
                  </Text>
                  <Field locale={locale} label={content.averageLabel} value={unit.average} />
                  <Field locale={locale} label={content.creditsUnitLabel} value={unit.credits} />
                  <Field locale={locale} label={content.creditsLabel} value={unit.creditsEarned} />
                  {unit.modules.map((module, moduleIndex) => (
                    <View key={moduleIndex} style={styles.module}>
                      <Text style={styles.moduleName}>{module.name}</Text>
                      <Field
                        locale={locale}
                        label={content.coefficientLabel}
                        value={module.coefficient}
                      />
                      <Field locale={locale} label={content.averageLabel} value={module.average} />
                      <Field locale={locale} label={content.creditsLabel} value={module.credits} />
                    </View>
                  ))}
                </View>
              ))}
            </Card>
          ))
        )}
      </Section>

      <Section locale={locale} title={content.annualLabel}>
        {content.annual === null ? (
          <Text style={styles.missing}>{content.noAnnual}</Text>
        ) : (
          <Card>
            <Field locale={locale} label={content.averageLabel} value={content.annual.average} />
            <Field locale={locale} label={content.creditsLabel} value={content.annual.credits} />
            <Field
              locale={locale}
              label={content.decisionLabel}
              value={content.annual.decision}
            />
          </Card>
        )}
      </Section>
    </ScreenFrame>
  )
}


const styles = StyleSheet.create({
  missing: {
    color: COLORS.muted,
    fontSize: 14,
  },
  name: {
    color: COLORS.ink,
    fontSize: 16,
    fontWeight: '600',
  },
  unit: {
    gap: SPACING.tight,
    paddingTop: SPACING.small,
    paddingStart: SPACING.medium,
  },
  unitName: {
    color: COLORS.ink,
    fontSize: 15,
    fontWeight: '600',
  },
  module: {
    gap: SPACING.tight,
    paddingTop: SPACING.tight,
    paddingStart: SPACING.medium,
  },
  moduleName: {
    color: COLORS.ink,
    fontSize: 14,
  },
  muted: {
    color: COLORS.muted,
    fontSize: 14,
    fontWeight: '400',
  },
})
