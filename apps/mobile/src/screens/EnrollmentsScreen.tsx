import { messages } from '@progres/i18n'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useAppServices, useYearSelection } from '../appContext'
import { Notice, SkeletonBlock } from '../components/notices'
import { YearSelector } from '../components/YearSelector'
import {
  initialEnrollments,
  loadEnrollments,
  selectEnrollmentYear,
  type EnrollmentsModel,
  type EnrollmentRow,
} from '../screens/enrollments'
import { colours, radius, space, type } from '../theme'

/**
 * Mes inscriptions: current and previous enrolments with group and section, and the one place
 * where the year is switched. The switch writes the same persisted selection every academic
 * screen reads, so it is a global change, not a local filter.
 */
export function EnrollmentsScreen() {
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

  return (
    <SafeAreaView edges={['bottom']} style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>{model.title}</Text>

        {model.banner === null ? null : <Notice message={model.banner} />}

        {model.state === 'error' ? (
          <Notice
            message={model.error ?? copy.state.error}
            action={model.retry}
            onAction={() => void reload()}
            tone="error"
          />
        ) : null}

        {model.state === 'empty' ? <Notice message={model.empty ?? ''} tone="empty" /> : null}

        {model.state === 'loading' ? (
          <View style={styles.rows}>
            <SkeletonBlock height={92} />
            <SkeletonBlock height={92} />
          </View>
        ) : null}

        {model.state === 'ready' || model.state === 'cached' || model.state === 'saved-copy' ? (
          <>
            <YearSelector
              locale={locale}
              options={model.yearOptions}
              selected={model.selected}
              currentYearCode={model.currentYearCode}
              mode="chooser"
              onSelect={(choice) => {
                const row = model.rows.find((entry) => entry.id === choice.diaId)
                if (row !== undefined) void choose(row)
              }}
            />

            <View style={styles.rows}>
              {model.rows.map((row) => (
                <View
                  key={row.id}
                  style={[styles.row, row.selected ? styles.rowSelected : null]}
                  accessibilityState={{ selected: row.selected }}
                >
                  <View style={styles.rowHead}>
                    <Text style={styles.year}>{row.yearCode ?? ''}</Text>
                    <Text style={styles.field}>{row.field}</Text>
                  </View>

                  {row.groups.length === 0 ? (
                    <Text style={styles.groupMissing}>{model.groupMissing}</Text>
                  ) : (
                    row.groups.map((group, index) => (
                      <Text key={index} style={styles.group}>
                        <Text style={styles.groupLabel}>{model.groupLabel} </Text>
                        {group.name ?? ''}
                        {'  '}
                        <Text style={styles.groupLabel}>{model.sectionLabel} </Text>
                        {group.section ?? ''}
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
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safe: {
    backgroundColor: colours.page,
    flex: 1,
  },
  content: {
    gap: space.lg,
    padding: space.lg,
    paddingBottom: space.xxl,
  },
  title: {
    ...type.title,
    color: colours.green,
  },
  rows: {
    gap: space.md,
  },
  row: {
    backgroundColor: colours.white,
    borderColor: colours.ring,
    borderRadius: radius.panel,
    borderWidth: 1,
    gap: space.xs,
    padding: space.lg,
  },
  rowSelected: {
    borderColor: colours.green,
    borderWidth: 2,
  },
  rowHead: {
    alignItems: 'baseline',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  year: {
    ...type.subheading,
    color: colours.green,
  },
  field: {
    ...type.body,
    color: colours.ink,
  },
  group: {
    ...type.body,
    color: colours.ink,
  },
  groupLabel: {
    ...type.label,
    color: colours.muted,
  },
  groupMissing: {
    ...type.small,
    color: colours.muted,
  },
  select: {
    alignSelf: 'flex-start',
    paddingVertical: space.sm,
  },
  selectLabel: {
    ...type.body,
    color: colours.green,
    fontWeight: '800',
  },
})
