import { messages } from '@progres/i18n'
import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { StateEmpty } from '../components/ScreenStates'
import { Text } from '../components/Text'
import { useAppServices, useMobileNavigation, useYearSelection } from '../appContext'
import { GuideField, GuidePage, useGuideFrameStyles } from '../components/GuideFrame'
import { QrCode, moduleSize } from '../components/QrCode'
import { Gate, SkeletonBlock } from '../components/notices'
import { StudentCard } from '../components/StudentCard'
import { TransportCard } from '../components/TransportCard'
import { YearPicker } from '../components/YearPicker'
import type { QrSymbol } from '../qr'
import { initialCartes, loadCartes, type CartesModel } from '../screens/cartes'
import { fullName } from '../screens/identity'
import { space, studentCard, themedStyles, type } from '../theme'

/**
 * Cartes: the Student card on the official layout, then the Transport card, the SETRAM card and
 * the accommodation card, each only when MESRS confirms the account has it. Online it reads what it
 * needs itself; with no connection, and inside a Saved copy, it shows the copy on the device.
 */
export function CardsScreen() {
  const styles = useStyles()
  const guide = useGuideFrameStyles()
  const app = useAppServices()
  const yearSelection = useYearSelection()
  const navigation = useMobileNavigation()
  const locale = app.language.state().locale
  const session = app.status === 'saved' ? 'saved' : 'live'
  const uuid = app.client.session()?.uuid ?? null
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
      uuid,
      client: session === 'live' ? app.client : undefined,
    }).then((next) => {
      if (active) setModel(next)
    })
    return () => {
      active = false
    }
  }, [app.queryClient, app.client, locale, yearSelection, session, uuid, selectionVersion])

  const openEnrollments = () => navigation.open('enrollments')
  const name =
    model.kind === 'ready' && model.student !== null ? fullName(model.student, locale) : null

  return (
    <GuidePage locale={locale} edges={['top']}>
      <Text style={guide.hiddenTitle}>{copy.cartes.title}</Text>
      <GuideField locale={locale}>
        {model.kind === 'ready' ? (
          <View style={guide.sheet}>
            <YearPicker
              locale={locale}
              options={model.years.options}
              selectedDiaId={model.years.selectedDiaId}
              currentYearCode={model.years.currentYearCode}
              onSelect={({ diaId, yearCode }) =>
                void yearSelection.choose({ uuid: model.years.uuid, diaId, yearCode })
              }
            />
          </View>
        ) : null}
        {model.kind === 'loading' ? <SkeletonBlock height={44} width="70%" /> : null}
        {name === null ? null : <Text style={guide.display}>{name}</Text>}
      </GuideField>

      <View style={guide.content}>
        {model.kind === 'loading' ? (
          <>
            <SkeletonBlock height={218} />
            <SkeletonBlock height={218} />
          </>
        ) : null}

        {model.kind === 'no-cache' ? (
          <StateEmpty message={model.message} action={model.action} onAction={() => navigation.open('home')} />
        ) : null}

        {model.kind === 'no-enrollment' ? (
          <Gate message={model.gate.message} action={model.gate.action} onAction={openEnrollments} />
        ) : null}

        {model.kind === 'ready' ? (
          <>
            <View style={styles.card} testID="cartes:inscription">
              <Text accessibilityRole="header" style={styles.title}>
                {copy.accueil.card.label}
              </Text>
              <StudentCard
                locale={locale}
                student={model.student}
                enrollment={model.enrollment}
                photo={model.photo}
                logo={model.logo}
                qr={model.cards.inscription?.qr ?? null}
              />
            </View>

            {model.cards.transport === null ? null : (
              <View style={styles.card} testID="cartes:transport">
                <Text accessibilityRole="header" style={styles.title}>
                  {copy.cartes.transportCard.title}
                </Text>
                <TransportCard
                  locale={locale}
                  student={model.student}
                  enrollment={model.enrollment}
                  qr={model.cards.transport.qr}
                />
              </View>
            )}

            {model.cards.setram === null ? null : (
              <Panel
                kind="setram"
                title={copy.cartes.setramCard.title}
                alt={copy.cartes.setramCard.qrAlt}
                detail={model.cards.setram.expires}
                qr={model.cards.setram.qr}
              />
            )}

            {model.cards.accommodation === null ? null : (
              <Panel
                kind="accommodation"
                title={copy.cartes.accommodation.title}
                alt={copy.cartes.accommodation.qrAlt}
                detail={null}
                qr={model.cards.accommodation.qr}
              />
            )}
          </>
        ) : null}
      </View>
    </GuidePage>
  )
}

/** The code as drawn on a panel; `QrCode` rounds its modules down to whole pixels. */
const PANEL_QR = 156

/** A card MESRS issues only as a code (SETRAM, accommodation): its title, its date, its code. */
function Panel({
  kind,
  title,
  alt,
  detail,
  qr,
}: {
  readonly kind: 'setram' | 'accommodation'
  readonly title: string
  readonly alt: string
  readonly detail: string | null
  readonly qr: QrSymbol | null
}) {
  const styles = useStyles()
  const guide = useGuideFrameStyles()
  return (
    <View style={[guide.sheet, styles.panel]} testID={`cartes:${kind}`}>
      <View style={styles.panelBody}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        {detail === null ? null : <Text style={styles.detail}>{detail}</Text>}
      </View>
      {qr === null ? null : (
        // Dark modules on a light ground in both schemes, with a four-module quiet zone.
        <View style={[styles.qrMount, { padding: 4 * moduleSize(qr, PANEL_QR) }]} testID="cartes:qr-mount">
          <QrCode symbol={qr} size={PANEL_QR} label={alt} />
        </View>
      )}
    </View>
  )
}

const useStyles = themedStyles((colours) => ({
  card: {
    gap: space.sm,
  },
  title: {
    ...type.section,
    color: colours.ink,
    paddingHorizontal: space.xs,
  },
  detail: {
    ...type.label,
    color: colours.secondary,
    paddingHorizontal: space.xs,
  },
  panel: {
    gap: space.sm,
    padding: space.md,
  },
  panelBody: {
    gap: space.xs,
  },
  qrMount: {
    alignSelf: 'center',
    backgroundColor: studentCard.qrGround,
    borderRadius: space.xs,
  },
}))
