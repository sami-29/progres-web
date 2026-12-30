import type { ProgresClient } from '@progres/client'
import { readTransportFacts, useProgresQuery } from '@progres/hooks'
import { DEFAULT_LOCALE, type Locale } from '@progres/i18n'
import { useMemo } from 'react'
import { View } from 'react-native'
import { Text } from '../components/Text'
import { ScreenFrame } from '../components/ScreenFrame'
import { useGuideFrameStyles } from '../components/GuideFrame'
import { SkeletonBlock } from '../components/notices'
import { Field, Section } from '../components/parts'
import { YearPicker } from '../components/YearPicker'
import { moduleSize, QrCode } from '../components/QrCode'
import { qrSymbol } from '../qr'
import { radius, space, studentCard, themedStyles, type } from '../theme'
import {
  frameGate,
  keepHeld,
  noStudentKey,
  queryPart,
  screenView,
  singleQuery,
  stateMessage,
  staleTimeOf,
} from './academic'
import {
  TRANSPORT_STATES,
  TRANSPORT_TIER,
  transportGate,
  transportIsEmpty,
  transportText,
  transportView,
  type TransportData,
  type TransportView,
} from './transport'
import { useAcademicFrame } from './useAcademicFrame'

export interface TransportScreenProps {
  readonly client: ProgresClient
  readonly locale?: Locale
}

const NO_FACTS: TransportData = { request: null, card: null, wilaya: null }

/**
 * Transport on the phone: the SETRAM card, the request status and the wilaya of registration,
 * all display-only. `transportPayed` false gates the whole feature, with the reason and no
 * action (inventory, "Gates"). A Saved copy shows the same three sections read-only.
 */
export function TransportScreen({ client, locale = DEFAULT_LOCALE }: TransportScreenProps) {
  const styles = useStyles()
  const guide = useGuideFrameStyles()
  const academic = useAcademicFrame(client, locale)
  const scope = academic.frame.scope
  const keys = academic.keys
  const diaId = scope?.diaId ?? null

  // The one entry web Transport and both apps' Cartes read too (`TransportFacts`).
  const facts = useProgresQuery(client, {
    key: keys !== null && scope !== null ? keys.transportFacts(scope.diaId) : noStudentKey('transport-facts'),
    tier: TRANSPORT_TIER,
    fetch: ({ session }) =>
      diaId === null ? Promise.resolve<TransportData>(NO_FACTS) : readTransportFacts(client, session.uuid, diaId),
  })
  const read = singleQuery<TransportData>(queryPart(facts))
  const held =
    scope === null || facts.data === undefined || facts.data === null
      ? null
      : { data: facts.data, dataUpdatedAt: facts.dataUpdatedAt }
  const kept = keepHeld(academic.context, read, held)
  const loaded = kept.query.data ?? null
  const gate =
    frameGate(academic.context, academic.frame) ?? (loaded === null ? null : transportGate(loaded))

  const view = screenView<TransportData>(
    {
      ...kept,
      session: academic.session,
      online: academic.online,
      now: Date.now(),
      staleTime: staleTimeOf(TRANSPORT_TIER, scope, academic.currentYearCode),
      gate,
      isEmpty: transportIsEmpty,
    },
    locale,
  )

  const copy = transportText(locale)
  const content = transportView(locale, view.data ?? NO_FACTS)
  const notActivated = view.kind === 'gated' && gate?.reason === 'transport-not-activated'
  const shows = view.kind === 'ready' || view.kind === 'cached' || view.kind === 'saved-copy'
  // The field states these two, so the frame does not say them again below it.
  const onField = notActivated ? view.gate : view.kind === 'empty' ? copy.empty : null

  return (
    <ScreenFrame
      locale={locale}
      title={copy.title}
      kind={view.kind}
      states={TRANSPORT_STATES}
      banner={view.banner}
      message={onField === null ? stateMessage(view.kind, view.gate, copy.empty) : null}
      onRetry={() => {
        facts.refetch(); academic.refresh()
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
        ) : onField !== null ? (
          <Text style={guide.sentence}>{onField}</Text>
        ) : shows ? (
          <RequestStanding locale={locale} content={content} />
        ) : null
      }
    >
      <View style={[guide.sheet, styles.sheet]}>
        <Section locale={locale} title={content.setramLabel}>
          {content.card === null ? (
            <Text style={guide.muted}>{content.noSetram}</Text>
          ) : (
            <>
              <Text style={guide.muted}>{content.qrLabel}</Text>
              {content.card.qr === null ? (
                <Text style={guide.muted}>{content.notProvided}</Text>
              ) : (
                <SetramQr payload={content.card.qr} label={content.qrLabel} />
              )}
              <Field locale={locale} label={content.expiresLabel} value={content.card.expiresAt} first />
            </>
          )}
        </Section>
        <View style={guide.rule} />
        <Section locale={locale} title={content.wilayaLabel}>
          {content.wilaya === null ? (
            <Text style={guide.muted}>{content.noWilaya}</Text>
          ) : (
            <Text style={styles.wilaya}>{content.wilaya}</Text>
          )}
        </Section>
      </View>
    </ScreenFrame>
  )
}

/** The code as drawn, the size Cartes draws it; `QrCode` rounds its modules down to whole pixels. */
const SETRAM_QR = 156

/**
 * The SETRAM code drawn as a QR code, as the web draws it, with a four-module quiet zone on a
 * light ground in both schemes. A payload the encoder refuses stays readable as its text.
 */
function SetramQr({ payload, label }: { readonly payload: string; readonly label: string }) {
  const styles = useStyles()
  const symbol = useMemo(() => {
    try {
      return qrSymbol(payload)
    } catch {
      return null
    }
  }, [payload])
  if (symbol === null) {
    // The payload is a Latin identifier and keeps its own direction in Arabic.
    return (
      <Text style={styles.payload} testID="transport:qr">
        {payload}
      </Text>
    )
  }
  return (
    <View style={[styles.qrMount, { padding: 4 * moduleSize(symbol, SETRAM_QR) }]} testID="transport:qr">
      <QrCode symbol={symbol} size={SETRAM_QR} label={label} />
    </View>
  )
}

/** The request status on the field, from `demandeTransport`; MESRS may have no request. */
function RequestStanding({
  locale,
  content,
}: {
  readonly locale: Locale
  readonly content: TransportView
}) {
  const guide = useGuideFrameStyles()
  return (
    <Section locale={locale} title={content.requestLabel}>
      {content.request === null ? (
        <Text style={guide.sentence}>{content.noRequest}</Text>
      ) : (
        <>
          <Text style={guide.hiddenTitle}>{content.statusLabel}</Text>
          <Text style={guide.display}>{content.request.status}</Text>
          <View style={guide.meta}>
            <Text style={guide.fieldText}>{content.requestedLabel}</Text>
            <Text style={guide.fieldText}>{content.request.requestedAt}</Text>
          </View>
        </>
      )}
    </Section>
  )
}

const useStyles = themedStyles((colours) => ({
  sheet: {
    gap: space.md,
    padding: space.md,
  },
  qrMount: {
    alignSelf: 'flex-start',
    backgroundColor: studentCard.qrGround,
    borderRadius: radius.qr,
  },
  payload: {
    ...type.body,
    color: colours.ink,
    writingDirection: 'ltr',
  },
  wilaya: {
    ...type.body,
    color: colours.ink,
    fontWeight: '800',
  },
}))
