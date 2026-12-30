import { isHistoricalYear } from '@progres/hooks'
import { campusClock, sessionStatuses, sessionsOfDay } from '@progres/hooks/schedule'
import { formatDayHeading, messages, pickLocalized } from '@progres/i18n'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Image, Pressable, ScrollView, View } from 'react-native'
import { StateError } from '../components/ScreenStates'
import { Text } from '../components/Text'
import sticker from '../../assets/sticker.png'
import darkSticker from '../../assets/sticker-dark.png'
import { useAppServices, useMobileNavigation, useYearSelection } from '../appContext'
import { GuideCoast, StatusLand, useGuideFrameStyles } from '../components/GuideFrame'
import { SkeletonBlock, Gate, Notice } from '../components/notices'
import { YearPicker } from '../components/YearPicker'
import { isBuiltRoute } from '../navigation'
import { createAccueil, initialAccueil, type AccueilModel } from '../screens/accueil'
import { guideFieldCorners, radius, space, themedStyles, type, useGuideMode } from '../theme'
import { examLead } from './examScheduleModel'
import { ClassSpotlight, ExamSpotlight, SemesterAverage, SessionRows } from './ScheduleBlocks'
import { timetableRow } from './timetableModel'
import { useScheduleTick } from './useScheduleTick'

/**
 * The Guide Map starts with the class that matters, followed by the next exam and latest
 * semester average, then the announcements and the service directory. The student card lives on Cartes.
 */
export function HomeScreen() {
  const styles = useStyles()
  const guide = useGuideFrameStyles()
  const mode = useGuideMode()
  const app = useAppServices()
  const yearSelection = useYearSelection()
  const navigation = useMobileNavigation()
  const locale = app.language.state().locale
  const session = app.status === 'saved' ? 'saved' : 'live'
  const uuid = app.client.session()?.uuid ?? null
  const copy = messages[locale]

  const controller = useMemo(
    () =>
      createAccueil({
        client: app.client,
        uuid,
        queryClient: app.queryClient,
        store: yearSelection,
        session,
        locale,
      }),
    [app.client, app.queryClient, yearSelection, uuid, session, locale],
  )
  const [model, setModel] = useState<AccueilModel>(() => initialAccueil(locale))

  useEffect(() => {
    const unsubscribe = controller.subscribe(setModel)
    setModel(controller.model())
    void controller.load()
    return unsubscribe
  }, [controller])

  useEffect(
    () =>
      yearSelection.subscribe(() => {
        const current = controller.model()
        const activeUuid = current.uuid ?? uuid
        if (activeUuid === null) return
        const next = yearSelection.current(activeUuid)
        if (next === null || next.diaId !== current.selected?.diaId) {
          void controller.load()
        }
      }),
    [yearSelection, controller, uuid],
  )

  const open = useCallback(
    (route: Parameters<typeof isBuiltRoute>[0]) => {
      if (isBuiltRoute(route)) navigation.open(route)
    },
    [navigation],
  )

  const enrollmentValue = [model.enrollmentLevel, model.enrollmentField]
    .filter((part): part is string => part !== null && part !== '')
    .join(' · ')

  const now = Date.now()
  const classes = model.schedule?.classes ?? []
  const nextExam = examLead(model.schedule?.exams ?? [], locale, now)
  // The countdown ticks inside ExamSpotlight; the rest of Home only moves on by the minute.
  useScheduleTick(nextExam !== null || classes.length > 0 ? 60_000 : null)
  const [, setStarted] = useState(0)

  const today = sessionsOfDay(classes, campusClock(now).day)
  const historical = isHistoricalYear(model.selected?.yearCode ?? null, model.currentYearCode)
  const statuses = sessionStatuses(historical ? [] : classes, now)
  const rows = today.map((entry, index) =>
    timetableRow(entry, locale, `${entry.id ?? ''}-${index}`, statuses.get(entry)),
  )
  const lead = rows.find((row) => row.status === 'now') ?? rows.find((row) => row.status === 'next')
  const average = model.schedule?.average ?? null

  return (
    <View style={[styles.safe, { direction: model.dir }]}>
      <StatusLand />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Image
            accessibilityLabel="Progres"
            source={mode === 'dark' ? darkSticker : sticker}
            style={styles.sticker}
            resizeMode="contain"
          />
          <View style={styles.headerYear}>
            {model.yearOptions.length > 0 ? (
              <YearPicker
                locale={locale}
                options={model.yearOptions}
                selectedDiaId={model.selected?.diaId ?? null}
                currentYearCode={model.currentYearCode}
                onSelect={(choice) => void controller.selectYear(choice.diaId)}
                onChooseEnrollment={() => navigation.open('enrollments')}
              />
            ) : model.state === 'loading' ? (
              <SkeletonBlock height={32} width={160} />
            ) : null}
          </View>
          <Text style={styles.greeting}>{model.greeting}</Text>
          {model.name === null ? (
            <SkeletonBlock height={44} width="70%" />
          ) : (
            <Text style={styles.name}>{model.name}</Text>
          )}

          <View style={styles.shortcuts} accessibilityRole="toolbar">
            {model.shortcuts.map((shortcut) => {
              const built = isBuiltRoute(shortcut.route)
              return (
                <Pressable
                  key={shortcut.route}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !built }}
                  disabled={!built}
                  onPress={() => open(shortcut.route)}
                  style={[
                    styles.shortcut,
                    built ? null : styles.shortcutDisabled,
                  ]}
                >
                  <Text style={styles.shortcutLabel}>{shortcut.label}</Text>
                </Pressable>
              )
            })}
          </View>
          {lead === undefined ? null : <ClassSpotlight locale={locale} row={lead} now={now} />}
        </View>
        <GuideCoast locale={locale} />

        <View style={styles.body}>
          {model.banner === null ? null : <Notice message={model.banner} />}
          {model.error === null ? null : (
            <StateError locale={locale} message={model.error} onRetry={() => void controller.load()} />
          )}
          {model.gate === null ? null : (
            <Gate
              message={model.gate.message}
              action={model.gate.action}
              onAction={() => navigation.open('enrollments')}
            />
          )}
          {model.enrollment !== null && model.schedule === null ? <SkeletonBlock height={132} /> : null}
          {nextExam === null ? null : <ExamSpotlight
              locale={locale}
              lead={nextExam}
              clock={Date.now}
              onStarted={() => setStarted((count) => count + 1)}
            />}
          {average === null ? null : (
            <SemesterAverage
              locale={locale}
              average={average.average}
              period={pickLocalized(average.period, locale)}
              openNotes={() => open('notes')}
            />
          )}
          {rows.length === 0 ? null : (
            <View style={[guide.sheet, guide.section]}>
              <View style={styles.sheetHeading}>
                <Text style={guide.sectionTitle}>{copy.accueil.schedule.today}</Text>
                <Text style={guide.muted}>{formatDayHeading(locale, now, { now, timeZone: 'Africa/Algiers' })}</Text>
              </View>
              <SessionRows locale={locale} rows={rows} />
            </View>
          )}

          {model.enrollment === null ? null : (
            <View style={styles.enrollment}>
              <Text style={styles.enrollmentLabel}>{model.enrollmentLabel}</Text>
              <Text style={styles.enrollmentValue}>{enrollmentValue}</Text>
            </View>
          )}

          {/* No announcement is no block, heading included; a failed read says so once. */}
          {model.announcements.kind === 'error' || model.announcements.items.length > 0 ? (
            <View style={styles.announcements} testID="home:announcements">
              <Text accessibilityRole="header" style={styles.announcementsTitle}>
                {copy.accueil.announcements.title}
              </Text>
              {model.announcements.items.map((entry, index) => (
                <Text key={entry.id ?? index} style={styles.announcement}>
                  <Text style={styles.announcementTitle}>{entry.title}</Text>
                  {entry.description === null ? '' : ` ${entry.description}`}
                </Text>
              ))}
              {model.announcements.kind === 'error' ? (
                <StateError
                  locale={locale}
                  message={model.announcements.message}
                  onRetry={() => void controller.load()}
                />
              ) : null}
            </View>
          ) : null}

          {model.state === 'loading' ? (
            <View style={styles.groups}>
              <SkeletonBlock height={22} width="40%" />
              <SkeletonBlock height={88} />
              <SkeletonBlock height={88} />
            </View>
          ) : (
            model.groups.map((group) => (
              <View key={group.key} style={styles.group}>
                <Text style={styles.groupTitle}>{group.title}</Text>
                <View style={guide.sheet}>
                  {group.items.map((item, index) => {
                    const built = isBuiltRoute(item.route)
                    return (
                      <Pressable
                        key={item.route}
                        accessibilityRole="button"
                        accessibilityState={{ disabled: !built }}
                        disabled={!built}
                        onPress={() => open(item.route)}
                        style={[
                          styles.item,
                          index > 0 && styles.itemRule,
                          built ? null : styles.itemDisabled,
                        ]}
                      >
                        <Text style={styles.itemLabel}>{item.label}</Text>
                      </Pressable>
                    )
                  })}
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </View>
  )
}

const useStyles = themedStyles((colours) => ({
  safe: {
    backgroundColor: colours.ground,
    flex: 1,
  },
  content: {
    paddingBottom: space.stack,
  },
  header: {
    ...guideFieldCorners,
    backgroundColor: colours.land,
    gap: space.sm,
    paddingBottom: space.xl,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
  },
  sticker: {
    height: 45,
    width: 45,
  },
  headerYear: {
    alignSelf: 'stretch',
  },
  greeting: {
    ...type.body,
    color: colours.ink,
    marginTop: space.md,
  },
  name: {
    ...type.title,
    color: colours.ink,
  },
  shortcuts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  shortcut: {
    backgroundColor: colours.surface,
    borderRadius: radius.pill,
    justifyContent: 'center',
    minHeight: space.tap,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  shortcutDisabled: {
    backgroundColor: colours.disabled,
  },
  shortcutLabel: {
    ...type.small,
    color: colours.ink,
    fontWeight: '800',
  },
  body: {
    gap: space.stackPhone,
    padding: space.lg,
  },
  sheetHeading: {
    gap: 2,
    paddingHorizontal: space.xs,
  },
  enrollment: {
    backgroundColor: colours.surface,
    borderColor: colours.rule,
    borderRadius: radius.panel,
    borderWidth: 1,
    padding: space.lg,
  },
  enrollmentLabel: {
    ...type.small,
    color: colours.secondary,
  },
  enrollmentValue: {
    ...type.subheading,
    color: colours.ink,
  },
  announcements: {
    backgroundColor: colours.locator,
    borderRadius: radius.panel,
    gap: space.xs,
    padding: space.lg,
  },
  announcementsTitle: {
    ...type.label,
    color: colours['locator-ink'],
  },
  announcement: {
    ...type.body,
    color: colours['locator-ink'],
  },
  announcementTitle: {
    fontWeight: '800',
  },
  group: {
    gap: space.sm,
  },
  groupTitle: {
    ...type.label,
    alignSelf: 'flex-start',
    backgroundColor: colours.bar,
    borderRadius: radius.capsule,
    color: colours['on-bar'],
    overflow: 'hidden',
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  item: {
    justifyContent: 'center',
    minHeight: space.tap,
    paddingHorizontal: space.xs,
    paddingVertical: space.xs,
  },
  itemRule: {
    borderColor: colours.rule,
    borderTopWidth: 1,
  },
  itemDisabled: {
    backgroundColor: colours.disabled,
  },
  itemLabel: {
    ...type.body,
    color: colours.ink,
    fontWeight: '700',
  },
  groups: {
    gap: space.sm,
  },
}))
