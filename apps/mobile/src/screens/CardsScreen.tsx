import { messages } from '@progres/i18n'
import { useEffect, useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useAppServices, useMobileNavigation, useYearSelection } from '../appContext'
import { QrCode } from '../components/QrCode'
import { Gate, Notice, SkeletonBlock } from '../components/notices'
import { StudentCard } from '../components/StudentCard'
import { initialCartes, loadCartes, type CartesCard, type CartesModel } from '../screens/cartes'
import { colours, radius, space, type } from '../theme'

/**
 * Cartes, candidate A (Pile): the student card carries the enrolment code, then the hébergement
 * and transport panels. It reads only the cache, so it works with no connection and inside a
 * Saved copy — where the shell's dated banner and sign-in action sit above these codes.
 */
export function CardsScreen() {
  const app = useAppServices()
  const yearSelection = useYearSelection()
  const navigation = useMobileNavigation()
  const locale = app.language.state().locale
  const session = app.status === 'saved' ? 'saved' : 'live'
  const matricule = app.client.session()?.matricule ?? null
  const copy = messages[locale]
  const [model, setModel] = useState<CartesModel>(() => initialCartes(locale))
  const [selectionVersion, setSelectionVersion] = useState(0)

  useEffect(
    () => yearSelection.subscribe(() => setSelectionVersion((version) => version + 1)),
    [yearSelection],
  )

  useEffect(() => {
    let active = true
    void loadCartes({
      queryClient: app.queryClient,
      locale,
      store: yearSelection,
      session,
      matricule,
    }).then((next) => {
      if (active) setModel(next)
    })
    return () => {
      active = false
    }
  }, [app.queryClient, locale, yearSelection, session, matricule, selectionVersion])

  const openEnrolments = () => navigation.open('enrollments')

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>{copy.cartes.title}</Text>

        {model.kind === 'loading' ? (
          <View style={styles.stack}>
            <SkeletonBlock height={218} />
            <SkeletonBlock height={150} />
            <SkeletonBlock height={150} />
          </View>
        ) : null}

        {model.kind === 'no-cache' ? (
          <Notice
            message={model.message}
            action={model.action}
            onAction={() => navigation.open('home')}
            tone="empty"
          />
        ) : null}

        {model.kind === 'no-enrolment' ? (
          <Gate message={model.gate.message} action={model.gate.action} onAction={openEnrolments} />
        ) : null}

        {model.kind === 'ready' ? (
          <View style={styles.stack}>
            <View style={styles.inscription}>
              <StudentCard
                locale={locale}
                student={model.student}
                program={model.enrollment?.program ?? null}
                photo={model.photo}
                qr={model.cards[0]?.qr ?? null}
                matricule={model.matricule}
                initials={null}
                label={copy.accueil.card.label}
                qrLabel={copy.cartes.inscription.qrAlt}
                noPhoto={copy.accueil.card.noPhoto}
                noQr={copy.accueil.card.noQr}
              />
              <CardCaption card={model.cards[0]} />
            </View>

            <Panel card={model.cards[1]} />
            <Panel card={model.cards[2]} />
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  )
}

function CardCaption({ card }: { readonly card: CartesCard | undefined }) {
  if (card === undefined) return null
  return (
    <View style={styles.caption}>
      <Text style={styles.captionTitle}>{card.title}</Text>
      {card.subtitle === null ? null : <Text style={styles.captionSubtitle}>{card.subtitle}</Text>}
      {card.instruction === null ? null : <Text style={styles.scan}>{card.instruction}</Text>}
      {card.unavailable === null ? null : (
        <Text style={styles.unavailable}>{card.unavailable}</Text>
      )}
    </View>
  )
}

function Panel({ card }: { readonly card: CartesCard | undefined }) {
  if (card === undefined) return null
  return (
    <View style={styles.panel} accessibilityLabel={card.title}>
      <View style={styles.panelQr}>
        {card.qr === null ? null : (
          <QrCode symbol={card.qr} size={156} label={card.title} />
        )}
        {card.unavailable === null ? null : <Text style={styles.unavailable}>{card.unavailable}</Text>}
      </View>
      <View style={styles.panelBody}>
        <Text style={styles.panelTitle}>{card.title}</Text>
        {card.subtitle === null || card.subtitle === '' ? null : (
          <Text style={styles.captionSubtitle}>{card.subtitle}</Text>
        )}
        {card.instruction === null ? null : <Text style={styles.scan}>{card.instruction}</Text>}
      </View>
    </View>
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
  stack: {
    gap: space.lg,
  },
  inscription: {
    backgroundColor: colours.white,
    borderColor: colours.ring,
    borderRadius: radius.panel,
    borderWidth: 1,
    gap: space.sm,
    padding: space.md,
  },
  caption: {
    gap: space.xs,
    paddingHorizontal: space.xs,
    paddingBottom: space.xs,
  },
  captionTitle: {
    ...type.subheading,
    color: colours.ink,
  },
  captionSubtitle: {
    ...type.small,
    color: colours.muted,
  },
  scan: {
    ...type.small,
    color: colours.green,
    fontWeight: '700',
  },
  unavailable: {
    ...type.small,
    color: colours.alert,
    fontWeight: '700',
  },
  panel: {
    alignItems: 'center',
    backgroundColor: colours.white,
    borderColor: colours.ring,
    borderRadius: radius.panel,
    borderWidth: 1,
    flexDirection: 'row',
    gap: space.lg,
    padding: space.lg,
  },
  panelQr: {
    alignItems: 'center',
    gap: space.sm,
    width: 156,
  },
  panelBody: {
    flexShrink: 1,
    gap: space.xs,
  },
  panelTitle: {
    ...type.heading,
    color: colours.green,
  },
})
