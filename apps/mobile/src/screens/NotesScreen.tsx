import { DEFAULT_LOCALE, messages, type Locale } from '@progres/i18n'
import { resolveFreshnessTier, staleTimeFor } from '@progres/hooks'
import { Fragment, useState } from 'react'
import { Pressable, View } from 'react-native'
import { AverageBlock, MarkCapsule } from '../components/GradeBlocks'
import { GuideYearScreen, useGuideFrameStyles } from '../components/GuideFrame'
import { ModuleDot } from '../components/ModuleDot'
import { SkeletonBlock } from '../components/notices'
import { StateLoading } from '../components/ScreenStates'
import { Text } from '../components/Text'
import { Chip, List, ltrIsolate, usePalette } from '../components/ui'
import { radius, space, themedStyles, type } from '../theme'
import { notesModel, type NotesModel, type NotesRow, type NotesScore } from './notesModel'
import { knownScopeGate, useAcademic, useBilans, useGrades } from './useAcademic'
import type { AcademicScreenProps } from './TimetableScreen'

export interface NotesScreenProps extends AcademicScreenProps {
  /** Where a module's grade detail lives; the list opens it from a visible row action. */
  readonly onOpenModule: (moduleId: string) => void
}

/**
 * Notes: the period's official average on the field, then one year's module results, one ruled
 * row per module with its exam and continuous-assessment marks side by side, as on the web. The
 * period selector exists only when the year publishes more than one period.
 */
export function NotesScreen({ client, locale = DEFAULT_LOCALE, onOpenModule }: NotesScreenProps) {
  const guide = useGuideFrameStyles()
  const styles = useStyles()
  const palette = usePalette()
  const academic = useAcademic(client)
  const grades = useGrades(academic, client)
  const bilans = useBilans(academic, client)
  const [periodKey, setPeriodKey] = useState<string | null>(null)
  const copy = messages[locale].notes

  const model = notesModel({
    query: grades.query,
    session: academic.sessionState,
    online: grades.online,
    now: Date.now(),
    staleTime: staleTimeFor(
      resolveFreshnessTier(
        'live',
        academic.scope.selected?.yearCode ?? null,
        academic.scope.currentYearCode,
      ),
    ),
    gate: knownScopeGate(academic),
    locale,
    periodKey,
    reports: bilans.data ?? [],
  })

  const listed = model.rows.length > 0 || model.periodEmpty !== null
  const fixedPeriod = model.periodOptions.length === 1 ? model.periodOptions[0] : undefined

  return (
    <GuideYearScreen
      locale={locale}
      chrome={model}
      palette={palette}
      academic={academic}
      onRetry={() => {
        grades.refetch()
        void bilans.refetch()
      }}
      onSelectYear={() => setPeriodKey(null)}
      lead={
        model.kind === 'loading' ? (
          <SkeletonBlock height={128} />
        ) : listed ? (
          <>
            {model.showsPeriodSelector ? (
              <View style={[guide.sheet, guide.meta]}>
                <Text style={styles.periodLabel}>{copy.period}</Text>
                {model.periodOptions.map((option) => (
                  <Chip
                    key={option.key}
                    label={option.label}
                    selected={model.activePeriodKey === option.key}
                    palette={palette}
                    onPress={() => setPeriodKey(option.key)}
                  />
                ))}
              </View>
            ) : fixedPeriod === undefined ? null : (
              <Text style={guide.fieldText}>{`${copy.period} ${fixedPeriod.label}`}</Text>
            )}
            {model.average === null ? null : (
              <AverageBlock locale={locale} title={copy.average} mark={model.average} />
            )}
          </>
        ) : null
      }
    >
      {model.kind === 'loading' ? (
        <View style={guide.sheet}>
          <StateLoading locale={locale} rows={4} />
        </View>
      ) : null}

      {listed ? (
        <>
          {model.periodEmpty === null ? null : (
            <Text style={styles.empty}>{model.periodEmpty}</Text>
          )}

          {model.rows.length === 0 ? null : (
            <View style={guide.sheet}>
              {/* The two columns are named once, here, for the sighted; each mark still names itself. */}
              <View
                style={[styles.line, styles.columns]}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                <Text style={[guide.muted, styles.column]}>{model.columns.exam}</Text>
                <Text style={[guide.muted, styles.column]}>{model.columns.cc}</Text>
              </View>
              <View style={guide.rule} />
              <List>
                {model.rows.map((row, index) => (
                  <Fragment key={row.key}>
                    {index === 0 ? null : <View style={guide.rule} />}
                    <ModuleRow locale={locale} model={model} row={row} onOpen={() => onOpenModule(row.key)} />
                  </Fragment>
                ))}
              </List>
            </View>
          )}
        </>
      ) : null}
    </GuideYearScreen>
  )
}

function ModuleRow({
  locale,
  model,
  row,
  onOpen,
}: {
  readonly locale: Locale
  readonly model: NotesModel
  readonly row: NotesRow
  readonly onOpen: () => void
}) {
  const guide = useGuideFrameStyles()
  const styles = useStyles()
  return (
    <View style={styles.row}>
      <View style={styles.line}>
        <View style={[styles.named, styles.name]}>
          <ModuleDot hue={row.hue} />
          <Text style={[guide.rowModule, styles.moduleName]}>{row.module}</Text>
        </View>
        {row.average === null ? null : (
          <MarkCapsule
            locale={locale}
            mark={row.average}
            label={messages[locale].releve.average}
            solid
          />
        )}
      </View>
      {row.period === null ? null : <Text style={guide.muted}>{row.period}</Text>}
      <View style={styles.line}>
        <Marks locale={locale} label={model.columns.exam} marks={row.exam} none={model.notGraded} />
        <Marks locale={locale} label={model.columns.cc} marks={row.cc} none={model.notGraded} />
      </View>
      <Pressable accessibilityRole="link" onPress={onOpen} style={styles.open}>
        <Text style={styles.openLabel}>{row.open}</Text>
      </Pressable>
    </View>
  )
}

/** One of a row's two columns: every mark of that kind, or the word for none. */
function Marks({
  locale,
  label,
  marks,
  none,
}: {
  readonly locale: Locale
  readonly label: string
  readonly marks: readonly NotesScore[]
  readonly none: string
}) {
  const guide = useGuideFrameStyles()
  const styles = useStyles()
  const spoken =
    marks.length === 0
      ? none
      : marks
          .map((entry) => (entry.mark === null ? entry.score : `${entry.score} ${entry.mark.word}`))
          .join(', ')
  return (
    <View style={[styles.column, styles.marks]} accessible accessibilityLabel={`${label} ${spoken}`}>
      {marks.length === 0 ? (
        <Text style={[guide.muted, styles.quiet]}>{none}</Text>
      ) : (
        marks.map((entry, index) =>
          entry.mark === null ? (
            <Text key={index} style={[guide.muted, styles.quiet]}>
              {ltrIsolate(entry.score)}
            </Text>
          ) : (
            <MarkCapsule key={index} locale={locale} mark={entry.mark} figure={entry.score} />
          ),
        )
      )}
    </View>
  )
}

const useStyles = themedStyles((colours) => ({
  periodLabel: { ...type.label, color: colours.secondary },
  empty: {
    ...type.body,
    backgroundColor: colours.locator,
    borderRadius: radius.sheetPhone,
    color: colours['locator-ink'],
    overflow: 'hidden',
    padding: space.md,
  },
  row: { gap: space.xs, paddingHorizontal: space.xs, paddingVertical: space.sm },
  line: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.xs,
    justifyContent: 'space-between',
  },
  name: { flex: 1 },
  named: { alignItems: 'center', flexDirection: 'row', gap: space.xs },
  moduleName: { flexShrink: 1 },
  quiet: { fontWeight: '600' },
  columns: { paddingHorizontal: space.xs, paddingVertical: space.xs },
  column: { flex: 1 },
  marks: { alignItems: 'flex-start', flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  open: {
    alignSelf: 'flex-start',
    backgroundColor: colours.ground,
    borderRadius: radius.capsule,
    justifyContent: 'center',
    minHeight: space.tap,
    paddingHorizontal: space.md,
  },
  openLabel: { ...type.label, color: colours.ink },
}))
