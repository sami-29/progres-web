import { messages } from '@progres/i18n'
import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { Pressable, View } from 'react-native'
import { StateEmpty, StateError } from '../components/ScreenStates'
import { Text } from '../components/Text'
import { useAppServices, useYearSelection } from '../appContext'
import { GuideField, GuidePage, useGuideFrameStyles } from '../components/GuideFrame'
import { Notice, SkeletonBlock } from '../components/notices'
import { YearPicker } from '../components/YearPicker'
import {
  initialEnrollments,
  loadEnrollments,
  selectEnrollmentYear,
  type EnrollmentsModel,
  type EnrollmentRow,
} from '../screens/enrollments'
import { radius, space, themedStyles, type } from '../theme'

/**
 * Mes inscriptions: current and previous enrollments with group and section, and the one place
 * where the year is switched. The switch writes the same persisted selection every academic
 * screen reads, so it is a global change, not a local filter.
 */
export function EnrollmentsScreen() {
  const styles = useStyles()
  const guide = useGuideFrameStyles()
  const app = useAppServices()
  const yearSelection = useYearSelection()
  const locale = app.language.state().locale
  const session = app.status === 'saved' ? 'saved' : 'live'
  const uuid = app.client.session()?.uuid ?? null
  const copy = messages[locale]
  const [model, setModel] = useState<EnrollmentsModel>(() => initialEnrollments(locale))

  // Loads are numbered: only the newest one may set the model, so a slower earlier read cannot
  // put an older year back on screen.
  const started = useRef(0)

  const reload = useCallback(
    async (): Promise<void> => {
      const mine = (started.current += 1)
      const next = await loadEnrollments({
        client: app.client,
        uuid,
        queryClient: app.queryClient,
        store: yearSelection,
        session,
        locale,
      })
      if (mine === started.current) setModel(next)
    },
    [app.client, app.queryClient, yearSelection, session, locale, uuid],
  )

  useEffect(() => {
    void reload()
  }, [reload])

  // The one reload path for a year change, whichever screen made it: choosing a row below only
  // writes the selection, and this subscription re-reads.
  useEffect(() => yearSelection.subscribe(() => void reload()), [yearSelection, reload])

  const choose = (row: EnrollmentRow): Promise<void> =>
    selectEnrollmentYear(yearSelection, row.selection)

  const shows = model.state === 'ready' || model.state === 'cached' || model.state === 'saved-copy'

  return (
    <GuidePage locale={locale}>
      <Text style={guide.hiddenTitle}>{model.title}</Text>
      <GuideField locale={locale}>
        {model.state === 'loading' ? <SkeletonBlock height={96} /> : null}
        {shows ? (
          <>
            <View style={guide.sheet}>
              <YearPicker
                locale={locale}
                options={model.yearOptions}
                selectedDiaId={model.selected?.diaId ?? null}
                currentYearCode={model.currentYearCode}
                onSelect={(choice) => {
                  const row = model.rows.find((entry) => entry.id === choice.diaId)
                  if (row !== undefined) void choose(row)
                }}
              />
            </View>
            {model.standing === null ? null : model.standing.detail === null ? (
              <Text style={guide.sentence}>{model.standing.headline}</Text>
            ) : (
              <View style={guide.section}>
                <Text style={guide.display}>{model.standing.headline}</Text>
                <Text style={styles.detail}>{model.standing.detail}</Text>
              </View>
            )}
          </>
        ) : null}
      </GuideField>

      <View style={guide.content}>
        {model.banner === null ? null : <Notice message={model.banner} />}

        {model.state === 'error' ? (
          <StateError locale={locale} message={model.error} onRetry={() => void reload()} />
        ) : null}

        {model.state === 'empty' ? <StateEmpty message={model.empty ?? ''} /> : null}

        {model.state === 'loading' ? (
          <>
            <SkeletonBlock height={92} />
            <SkeletonBlock height={92} />
          </>
        ) : null}

        {shows ? (
          <View style={guide.sheet}>
            {model.rows.map((row, index) => (
              <Fragment key={row.id}>
                {index === 0 ? null : <View style={guide.rule} />}
                <View
                  style={[styles.row, row.selected ? guide.rowNow : null]}
                  accessibilityState={{ selected: row.selected }}
                >
                  <View style={styles.rowHead}>
                    <Text style={styles.year}>{row.yearCode ?? ''}</Text>
                    <Text style={styles.year}>{row.field}</Text>
                  </View>

                  {row.groups.length === 0 ? (
                    <Text style={guide.muted}>{model.groupMissing}</Text>
                  ) : (
                    row.groups.map((line, position) => (
                      <Text key={position} style={styles.group}>
                        {line}
                      </Text>
                    ))
                  )}

                  {row.selected || !model.canSelect ? null : (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void choose(row)}
                      style={styles.select}
                    >
                      <Text style={styles.selectLabel}>{model.selectLabel}</Text>
                    </Pressable>
                  )}
                </View>
              </Fragment>
            ))}
          </View>
        ) : null}
      </View>
    </GuidePage>
  )
}

const useStyles = themedStyles((colours) => ({
  detail: {
    ...type.subheading,
    color: colours.ink,
  },
  row: {
    gap: space.xs,
    padding: space.sm,
  },
  rowHead: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.xs,
  },
  year: {
    ...type.subheading,
    color: colours.ink,
  },
  group: {
    ...type.body,
    color: colours.ink,
  },
  select: {
    alignSelf: 'flex-start',
    backgroundColor: colours.ground,
    borderRadius: radius.capsule,
    justifyContent: 'center',
    minHeight: space.tap,
    paddingHorizontal: space.lg,
  },
  selectLabel: {
    ...type.control,
    color: colours.ink,
  },
}))
