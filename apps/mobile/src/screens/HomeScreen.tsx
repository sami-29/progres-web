import { messages } from '@progres/i18n'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import crest from '../../assets/logo.png'
import { useAppServices, useMobileNavigation, useYearSelection } from '../appContext'
import { SkeletonBlock, Gate, Notice } from '../components/notices'
import { StudentCard } from '../components/StudentCard'
import { YearSelector } from '../components/YearSelector'
import { isBuiltRoute } from '../navigation'
import { createAccueil, initialAccueil, type AccueilModel } from '../screens/accueil'
import { colours, radius, space, type } from '../theme'

/**
 * Accueil, candidate A on the phone: the green header with the year and the shortcuts, the
 * student card, the announcement banner above the services, and the three named groups. Each
 * read is its own query, so a failed banner leaves the card and the grid working.
 */
export function HomeScreen() {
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

  const enrolmentValue = [model.enrollmentLevel, model.enrollmentField]
    .filter((part): part is string => part !== null && part !== '')
    .join(' · ')

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View style={styles.headerCrest}>
            <Image
              source={crest}
              style={styles.headerCrestImage}
              resizeMode="contain"
              resizeMethod="resize"
            />
          </View>
          <View style={styles.headerYear}>
            {model.yearOptions.length > 0 ? (
              <YearSelector
                locale={locale}
                options={model.yearOptions}
                selected={model.selected}
                currentYearCode={model.currentYearCode}
                mode="chooser"
                tone="header"
                onSelect={(choice) => void controller.selectYear(choice.diaId)}
                onChooseEnrolment={() => navigation.open('enrollments')}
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
                  style={[styles.shortcut, built ? null : styles.shortcutDisabled]}
                >
                  <Text style={styles.shortcutLabel}>{shortcut.label}</Text>
                </Pressable>
              )
            })}
          </View>
        </View>

        <View style={styles.body}>
          <StudentCard
            locale={locale}
            student={model.student}
            program={model.enrollment?.program ?? null}
            photo={model.photo}
            qr={model.cardQr}
            matricule={app.client.session()?.matricule ?? null}
            initials={model.initials}
            label={copy.accueil.card.label}
            qrLabel={copy.accueil.card.qrAlt}
            noPhoto={copy.accueil.card.noPhoto}
            noQr={copy.accueil.card.noQr}
            foil
          />

          {model.enrollment === null ? null : (
            <View style={styles.enrolment}>
              <Text style={styles.enrolmentLabel}>{model.enrollmentLabel}</Text>
              <Text style={styles.enrolmentValue}>{enrolmentValue}</Text>
            </View>
          )}

          {model.gate === null ? null : (
            <Gate
              message={model.gate.message}
              action={model.gate.action}
              onAction={() => navigation.open('enrollments')}
            />
          )}

          <View style={styles.announcements}>
            <Text style={styles.announcementsTitle}>{copy.accueil.announcements.title}</Text>
            {model.announcements.kind === 'loading' ? <SkeletonBlock height={40} /> : null}
            {model.announcements.kind === 'ready'
              ? model.announcements.items.map((entry, index) => (
                  <Text key={entry.id ?? index} style={styles.announcement}>
                    <Text style={styles.announcementTitle}>{entry.title}</Text>
                    {entry.description === null ? '' : ` ${entry.description}`}
                  </Text>
                ))
              : null}
            {model.announcements.kind === 'empty' || model.announcements.kind === 'error' ? (
              <Notice
                message={model.announcements.message ?? ''}
                action={model.announcements.retry}
                onAction={() => void controller.load()}
                tone={model.announcements.kind === 'error' ? 'error' : 'empty'}
              />
            ) : null}
          </View>

          {model.error === null ? null : (
            <Notice
              message={model.error}
              action={model.retry}
              onAction={() => void controller.load()}
              tone="error"
            />
          )}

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
                <View style={styles.items}>
                  {group.items.map((item) => {
                    const built = isBuiltRoute(item.route)
                    return (
                      <Pressable
                        key={item.route}
                        accessibilityRole="button"
                        accessibilityState={{ disabled: !built }}
                        disabled={!built}
                        onPress={() => open(item.route)}
                        style={[styles.item, built ? null : styles.itemDisabled]}
                      >
                        <Text style={styles.itemLabel}>{item.label}</Text>
                      </Pressable>
                    )
                  })}
                </View>
              </View>
            ))
          )}

          {model.banner === null ? null : <Notice message={model.banner} />}
        </View>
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
    paddingBottom: space.xxl,
  },
  header: {
    backgroundColor: colours.header,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    gap: space.sm,
    paddingBottom: space.xl,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
  },
  headerCrest: {
    alignItems: 'center',
    backgroundColor: colours.white,
    borderRadius: 24,
    height: 44,
    justifyContent: 'center',
    padding: 7,
    width: 44,
  },
  headerCrestImage: {
    height: '100%',
    width: '100%',
  },
  headerYear: {
    alignSelf: 'stretch',
  },
  greeting: {
    ...type.body,
    color: 'rgba(255, 255, 255, 0.85)',
    marginTop: space.md,
  },
  name: {
    ...type.title,
    color: colours.white,
  },
  shortcuts: {
    flexDirection: 'row',
    gap: space.sm,
    marginTop: space.md,
  },
  shortcut: {
    backgroundColor: colours.white,
    borderRadius: radius.pill,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  shortcutDisabled: {
    opacity: 0.45,
  },
  shortcutLabel: {
    ...type.small,
    color: colours.green,
    fontWeight: '800',
  },
  body: {
    gap: space.lg,
    padding: space.lg,
  },
  enrolment: {
    backgroundColor: colours.white,
    borderColor: colours.ring,
    borderRadius: radius.panel,
    borderWidth: 1,
    padding: space.lg,
  },
  enrolmentLabel: {
    ...type.small,
    color: colours.muted,
  },
  enrolmentValue: {
    ...type.subheading,
    color: colours.ink,
  },
  announcements: {
    backgroundColor: colours.cream,
    borderRadius: radius.panel,
    gap: space.xs,
    padding: space.lg,
  },
  announcementsTitle: {
    ...type.label,
    color: '#5c3412',
    textTransform: 'uppercase',
  },
  announcement: {
    ...type.body,
    color: '#5c3412',
  },
  announcementTitle: {
    fontWeight: '800',
  },
  group: {
    gap: space.sm,
  },
  groupTitle: {
    ...type.heading,
    color: colours.green,
  },
  items: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  item: {
    backgroundColor: colours.white,
    borderColor: colours.ring,
    borderRadius: radius.panel,
    borderWidth: 1,
    minWidth: '46%',
    paddingHorizontal: space.lg,
    paddingVertical: space.lg,
  },
  itemDisabled: {
    opacity: 0.5,
  },
  itemLabel: {
    ...type.body,
    color: colours.ink,
    fontWeight: '700',
  },
  groups: {
    gap: space.sm,
  },
})
