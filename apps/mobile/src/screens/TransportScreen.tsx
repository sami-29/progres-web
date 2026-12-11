import type { ProgresClient, SetramCard, TransportRequest } from '@progres/client'
import { useProgresQuery } from '@progres/hooks'
import { DEFAULT_LOCALE, type Locale } from '@progres/i18n'
import { StyleSheet, Text } from 'react-native'
import { ScreenFrame } from '../components/ScreenFrame'
import { Card, Field, Section } from '../components/parts'
import { YearLine } from '../components/YearLine'
import { COLORS } from '../components/theme'
import {
  combineQueries,
  noStudentKey,
  queryPart,
  screenView,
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
} from './transport'
import { useAcademicFrame } from './useAcademicFrame'

export interface TransportScreenProps {
  readonly client: ProgresClient
  readonly locale?: Locale
}

/**
 * Transport on the phone: the SETRAM card, the request status and the wilaya of registration,
 * all display-only. `transportPayed` false gates the whole feature, with the reason and no
 * action (inventory, "Gates"). A Saved copy shows the same three sections read-only.
 */
export function TransportScreen({ client, locale = DEFAULT_LOCALE }: TransportScreenProps) {
  const academic = useAcademicFrame(client, locale)
  const scope = academic.frame.scope
  const keys = academic.keys
  const diaId = scope?.diaId ?? null

  const request = useProgresQuery(client, {
    key: keys !== null && scope !== null ? keys.transportRequest(scope.diaId) : noStudentKey('transport-request'),
    tier: TRANSPORT_TIER,
    fetch: ({ session }) =>
      diaId === null
        ? Promise.resolve<TransportRequest | null>(null)
        : client.getTransportRequest(session.uuid, diaId),
  })
  const card = useProgresQuery(client, {
    key: keys !== null && scope !== null ? keys.transport(scope.diaId) : noStudentKey('transport'),
    tier: TRANSPORT_TIER,
    fetch: ({ session }) =>
      diaId === null ? Promise.resolve<SetramCard | null>(null) : client.getSetramCard(session.uuid, diaId),
  })
  const wilaya = useProgresQuery(client, {
    key: keys !== null && scope !== null ? keys.transportWilaya(scope.diaId) : noStudentKey('transport-wilaya'),
    tier: TRANSPORT_TIER,
    fetch: () => (diaId === null ? Promise.resolve<string | null>(null) : client.getRegistrationWilaya(diaId)),
  })

  const query = combineQueries<TransportData>(
    [queryPart(request), queryPart(card), queryPart(wilaya)],
    (values) => ({
      request: (values[0] as TransportRequest | null | undefined) ?? null,
      card: (values[1] as SetramCard | null | undefined) ?? null,
      wilaya: (values[2] as string | null | undefined) ?? null,
    }),
  )
  const loaded = query.data ?? null
  const gate = academic.frame.gate ?? (loaded === null ? null : transportGate(loaded))

  const view = screenView<TransportData>(
    {
      frame: academic.context,
      query,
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
  const content = transportView(locale, view.data ?? { request: null, card: null, wilaya: null })

  return (
    <ScreenFrame
      locale={locale}
      title={copy.title}
      kind={view.kind}
      states={TRANSPORT_STATES}
      banner={view.banner}
      message={stateMessage(view.kind, view.gate, copy.empty)}
      onRetry={() => {
        request.refetch(); card.refetch(); wilaya.refetch(); academic.refresh()
      }}
      header={<YearLine locale={locale} frame={academic} />}
    >
      <Section locale={locale} title={content.setramLabel}>
        {content.card === null ? (
          <Text style={styles.missing}>{content.noSetram}</Text>
        ) : (
          <Card>
            <Text style={styles.label}>{content.qrLabel}</Text>
            {content.card.qr === null ? (
              <Text style={styles.missing}>{content.notProvided}</Text>
            ) : (
              // The QR payload is a Latin identifier and keeps its own direction in Arabic.
              <Text style={styles.qr} testID="transport:qr">
                {content.card.qr}
              </Text>
            )}
            <Field locale={locale} label={content.expiresLabel} value={content.card.expiresAt} />
          </Card>
        )}
      </Section>

      <Section locale={locale} title={content.requestLabel}>
        {content.request === null ? (
          <Text style={styles.missing}>{content.noRequest}</Text>
        ) : (
          <Card>
            <Field locale={locale} label={content.statusLabel} value={content.request.status} />
            <Field
              locale={locale}
              label={content.requestedLabel}
              value={content.request.requestedAt}
            />
          </Card>
        )}
      </Section>

      <Section locale={locale} title={content.wilayaLabel}>
        {content.wilaya === null ? (
          <Text style={styles.missing}>{content.noWilaya}</Text>
        ) : (
          <Text style={styles.wilaya}>{content.wilaya}</Text>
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
  label: {
    color: COLORS.muted,
    fontSize: 14,
  },
  qr: {
    color: COLORS.ink,
    fontFamily: 'Courier',
    fontSize: 13,
    writingDirection: 'ltr',
  },
  wilaya: {
    color: COLORS.ink,
    fontSize: 16,
    fontWeight: '500',
    writingDirection: 'ltr',
  },
})
