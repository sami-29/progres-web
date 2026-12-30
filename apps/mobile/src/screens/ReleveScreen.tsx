import type { AnnualReport, PeriodReport, ProgresClient } from '@progres/client'
import { DEFAULT_LOCALE, messages, type Locale } from '@progres/i18n'
import { useProgresQuery } from '@progres/hooks'
import { Fragment } from 'react'
import { View } from 'react-native'
import { AverageBlock, MarkCapsule } from '../components/GradeBlocks'
import { useGuideFrameStyles } from '../components/GuideFrame'
import { SkeletonBlock } from '../components/notices'
import { Text } from '../components/Text'
import { ScreenFrame } from '../components/ScreenFrame'
import { Section } from '../components/parts'
import { YearPicker } from '../components/YearPicker'
import { radius, space, themedStyles, type } from '../theme'
import { knownMark, type Mark } from './mark'
import {
  combineQueries,
  frameGate,
  keepHeld,
  noStudentKey,
  queryPart,
  screenView,
  staleTimeOf,
  stateMessage,
} from './academic'
import {
  RELEVE_STATES,
  RELEVE_TIER,
  releveIsEmpty,
  releveText,
  releveView,
  type ReleveData,
  type ReleveModule,
  type ReleveUnit,
  type ReleveView,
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
  const styles = useStyles()
  const guide = useGuideFrameStyles()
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

  const merge = (values: readonly unknown[]): ReleveData => ({
    periods: (values[0] as PeriodReport[] | null | undefined) ?? [],
    annual: (values[1] as AnnualReport | null | undefined) ?? null,
  })
  const read = combineQueries<ReleveData>([queryPart(periods), queryPart(annual)], merge)
  const held =
    scope === null || periods.data === undefined || annual.data === undefined
      ? null
      : {
          data: merge([periods.data, annual.data]),
          dataUpdatedAt: Math.min(periods.dataUpdatedAt, annual.dataUpdatedAt),
        }
  const view = screenView<ReleveData>(
    {
      ...keepHeld(academic.context, read, held),
      session: academic.session,
      online: academic.online,
      now: Date.now(),
      staleTime: staleTimeOf(RELEVE_TIER, scope, academic.currentYearCode),
      gate: frameGate(academic.context, academic.frame),
      isEmpty: releveIsEmpty,
    },
    locale,
  )

  const copy = releveText(locale)
  const data = view.data ?? { periods: [], annual: null }
  const content = releveView(locale, data)
  const shows = view.kind === 'ready' || view.kind === 'cached' || view.kind === 'saved-copy'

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
          <SkeletonBlock height={128} />
        ) : shows ? (
          <AnnualSummary
            locale={locale}
            content={content}
            mark={knownMark(locale, data.annual?.average)}
          />
        ) : null
      }
    >
      {content.periods.length === 0 ? null : (
        <View style={guide.sheet}>
          {content.periods.map((period, index) => (
            <Fragment key={index}>
              {index === 0 ? null : <View style={guide.rule} />}
              <View style={styles.row}>
                <View style={styles.line}>
                  <Text style={[guide.rowModule, styles.name]}>{period.name}</Text>
                  <Average
                    locale={locale}
                    label={content.averageLabel}
                    mark={knownMark(locale, data.periods[index]?.average)}
                    missing={period.average}
                  />
                </View>
                <Text style={guide.muted}>{`${content.creditsLabel} ${period.credits}`}</Text>
              </View>
            </Fragment>
          ))}
        </View>
      )}

      <Section locale={locale} title={content.periodsLabel}>
        {content.periods.length === 0 ? (
          <Text style={[guide.sheet, styles.note]}>{content.noPeriods}</Text>
        ) : (
          content.periods.map((period, index) => (
            <View key={index} style={[guide.sheet, styles.period]}>
              <Text style={styles.periodName}>
                {period.name}
                {period.level === null ? null : <Text style={guide.muted}> — {period.level}</Text>}
              </Text>
              {period.units.length === 0 ? (
                <Text style={[guide.muted, styles.noUnits]}>{content.notProvided}</Text>
              ) : null}
              {period.units.map((unit, unitIndex) => (
                <Unit
                  key={unitIndex}
                  locale={locale}
                  content={content}
                  unit={unit}
                  report={data.periods[index]?.units[unitIndex]}
                />
              ))}
            </View>
          ))
        )}
      </Section>
    </ScreenFrame>
  )
}

/** The year on the field: its average in the ink block, then what MESRS decided. */
function AnnualSummary({
  locale,
  content,
  mark,
}: {
  readonly locale: Locale
  readonly content: ReleveView
  readonly mark: Mark | null
}) {
  const guide = useGuideFrameStyles()
  const styles = useStyles()
  const { annual } = content
  const facts = (ink: object) =>
    annual === null ? null : (
      <>
        <Text style={[styles.fact, ink]}>{`${content.creditsLabel} ${annual.credits}`}</Text>
        <Text style={[styles.decision, ink]}>{`${content.decisionLabel} ${annual.decision}`}</Text>
      </>
    )

  return (
    <View testID={`section:${content.annualLabel}`}>
      {annual === null ? (
        <View style={[guide.sheet, styles.plain]}>
          <Text accessibilityRole="header" style={guide.sectionTitle}>
            {content.annualLabel}
          </Text>
          <Text style={styles.note}>{content.noAnnual}</Text>
        </View>
      ) : mark === null ? (
        // A year MESRS gave no average: the same facts on a plain sheet, with no verdict to colour.
        <View style={[guide.sheet, styles.plain]}>
          <Text accessibilityRole="header" style={guide.sectionTitle}>
            {content.annualLabel}
          </Text>
          <Text style={[styles.fact, guide.ink]}>{`${content.averageLabel} ${annual.average}`}</Text>
          {facts(guide.ink)}
        </View>
      ) : (
        <AverageBlock locale={locale} title={content.annualLabel} mark={mark} header>
          <View style={styles.facts}>{facts(styles.onBar)}</View>
        </AverageBlock>
      )}
    </View>
  )
}

/** A period's, unit's or module's average, or the words for one MESRS did not send. */
function Average({
  locale,
  label,
  mark,
  missing,
}: {
  readonly locale: Locale
  readonly label: string
  readonly mark: Mark | null
  readonly missing: string
}) {
  const guide = useGuideFrameStyles()
  return mark === null ? (
    <Text style={guide.muted}>{`${label} ${missing}`}</Text>
  ) : (
    <MarkCapsule locale={locale} mark={mark} label={label} />
  )
}

/** One teaching unit: its subtotal on a tinted band, then a ruled row per module. */
function Unit({
  locale,
  content,
  unit,
  report,
}: {
  readonly locale: Locale
  readonly content: ReleveView
  readonly unit: ReleveUnit
  readonly report: PeriodReport['units'][number] | undefined
}) {
  const guide = useGuideFrameStyles()
  const styles = useStyles()
  const row = (module: ReleveModule, index: number) => (
    <Fragment key={index}>
      <View style={guide.rule} />
      <View style={styles.row}>
        <View style={styles.line}>
          <Text style={[styles.moduleName, styles.name]}>{module.name}</Text>
          <Average
            locale={locale}
            label={content.averageLabel}
            mark={knownMark(locale, report?.modules[index]?.average)}
            missing={module.average}
          />
        </View>
        <Text style={guide.muted}>
          {`${content.coefficientLabel} ${module.coefficient} · ${content.creditsUnitLabel} ${module.credits}`}
        </Text>
      </View>
    </Fragment>
  )

  return (
    <View>
      <View style={[styles.row, styles.subtotal]}>
        <View style={styles.line}>
          <Text style={[guide.rowModule, styles.name]}>
            {unit.name}
            {unit.nature === null ? null : <Text style={guide.muted}> — {unit.nature}</Text>}
          </Text>
          <Average
            locale={locale}
            label={content.averageLabel}
            mark={knownMark(locale, report?.average)}
            missing={unit.average}
          />
        </View>
        <Text style={guide.muted}>
          {`${content.creditsUnitLabel} ${unit.credits} · ${content.creditsLabel} ${unit.creditsEarned}`}
        </Text>
      </View>
      {unit.modules.map(row)}
    </View>
  )
}

const useStyles = themedStyles((colours) => ({
  row: { gap: 4, padding: space.xs },
  line: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.xs,
    justifyContent: 'space-between',
  },
  name: { flex: 1 },
  note: { ...type.body, color: colours.ink, fontWeight: '700' },
  plain: { gap: space.xs, padding: space.md },
  facts: { flexBasis: '100%', gap: 4 },
  fact: { ...type.label },
  decision: { ...type.section },
  onBar: { color: colours['on-bar'] },
  period: { gap: space.xs },
  noUnits: { padding: space.xs },
  periodName: { ...type.section, color: colours.ink, paddingHorizontal: space.xs, paddingTop: space.xs },
  subtotal: { backgroundColor: colours.locator, borderRadius: radius.row },
  moduleName: { ...type.body, color: colours.ink, fontWeight: '600' },
}))
