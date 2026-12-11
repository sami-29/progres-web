import {
  type SetramCard,
  type TransportRequest,
  type StudentUuid,
} from '@progres/client'
import { type Locale } from '@progres/i18n'
import { messages } from '../copy'
import type { YearSelectionStore } from '@progres/hooks/selection'
import type { ScreenGate, ScreenState } from '@progres/hooks/state'
import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { href } from '../routes'
import type { CguClient } from './CguGate'
import type { WebQueryCache } from '../session/queryCache'
import {
  AcademicScreen,
  type AcademicClient,
  type AcademicScope,
} from './AcademicScreen'
import { SCREEN_CLASS } from './ScreenFrame'
import { hasSetramCard } from './setramCard'
import { readableDate } from './readableDate'
import { formatWilaya } from './wilayas'

/** Transport is read-only; it declares the contract's set and both of its gates. */
export const TRANSPORT_STATES = [
  'loading',
  'empty',
  'error',
  'cached',
  'ready',
  'gated',
] as const

/** The three reads of inventory 14; SETRAM's non-empty shape was never captured. */
export interface TransportClient extends AcademicClient {
  getTransportRequest(uuid: StudentUuid, diaId: number): Promise<TransportRequest | null>
  getSetramCard(uuid: StudentUuid, diaId: number): Promise<SetramCard | null>
  getRegistrationWilaya(diaId: number): Promise<string | null>
}

export interface TransportProps {
  readonly locale: Locale
  readonly signIn?: string
  readonly client?: TransportClient
  /** Injected in tests; the page lets the screen create its own gate client. */
  readonly gateClient?: CguClient | null
  readonly cache?: WebQueryCache
  readonly store?: YearSelectionStore
  readonly isOnline?: () => boolean
  readonly now?: () => number
  readonly onLeave?: (href: string) => void
  /** Injected in tests; the page draws the QR with `qrcode` as an SVG data URL. */
  readonly renderQr?: (payload: string) => Promise<string>
}

/**
 * The QR library is the heaviest thing this screen could pull in, so it is fetched when the
 * code is drawn, not with the screen: Transport's first load stays under the weight ceiling.
 */
const drawQr = async (payload: string): Promise<string> => (await import('../qr')).qrDataUrl(payload)

interface SetramQrProps {
  readonly payload: string
  readonly alt: string
  readonly renderQr: (payload: string) => Promise<string>
}

/** The payload as text until the code is drawn, and again if drawing fails. */
function SetramQr(props: SetramQrProps) {
  const [src, setSrc] = useState<string | null>(null)
  const renderQrRef = useRef(props.renderQr)
  renderQrRef.current = props.renderQr

  useEffect(() => {
    let cancelled = false
    setSrc(null)
    void renderQrRef
      .current(props.payload)
      .then((url) => {
        if (!cancelled) setSrc(url)
      })
      .catch(() => {
        if (!cancelled) setSrc(null)
      })
    return () => {
      cancelled = true
    }
  }, [props.payload])

  return src === null ? (
    <bdi dir="ltr">{props.payload}</bdi>
  ) : (
    <img data-qr="" src={src} alt={props.alt} />
  )
}

interface TransportData {
  readonly request: TransportRequest | null
  readonly card: SetramCard | null
  readonly wilaya: string | null
}

const loadTransport = async (
  client: TransportClient,
  scope: AcademicScope,
): Promise<TransportData> => {
  const [request, card, wilaya] = await Promise.all([
    client.getTransportRequest(scope.uuid, scope.diaId),
    client.getSetramCard(scope.uuid, scope.diaId),
    client.getRegistrationWilaya(scope.diaId),
  ])
  return { request, card, wilaya }
}

const isEmpty = (data: TransportData): boolean =>
  data.request == null && data.card == null && data.wilaya == null

/**
 * Transport: the SETRAM card, the request status and the wilaya of registration, all read-only.
 * When `transportPayed` is false the whole feature is gated with the reason and no action.
 */
export function Transport(props: TransportProps) {
  const locale = props.locale
  const copy = messages[locale].transport
  const gates = messages[locale].gates

  const figure = (value: string | null): string =>
    value === null ? copy.notProvided : readableDate(value, locale)

  const statusLabel = (paid: boolean | null): string => {
    if (paid === true) return copy.activated
    if (paid === false) return copy.notActivated
    return copy.notProvided
  }

  const gateOf = (data: TransportData): ScreenGate | null =>
    data.request != null && data.request.paid === false
      ? { reason: 'transport-not-activated' }
      : null

  const body = (data: TransportData, state: ScreenState<TransportData>): ComponentChildren => {
    if (state.kind === 'gated') {
      return (
        <p data-gate="transport-not-activated">{gates.transportNotActivated}</p>
      )
    }

    return (
      <div>
        <section aria-labelledby="transport-setram">
          <h2 id="transport-setram">{copy.setram}</h2>
          {hasSetramCard(data.card) ? (
            <figure data-qr={data.card.qrCode ?? ''}>
              <figcaption>{copy.qr}</figcaption>
              {data.card.qrCode === null ? (
                <p>{copy.notProvided}</p>
              ) : (
                <SetramQr
                  payload={data.card.qrCode}
                  alt={copy.qr}
                  renderQr={props.renderQr ?? drawQr}
                />
              )}
              <dl>
                <dt>{copy.expiresAt}</dt>
                <dd>{figure(data.card.expiresAt)}</dd>
              </dl>
            </figure>
          ) : (
            <p>{copy.noSetram}</p>
          )}
        </section>

        <section aria-labelledby="transport-request">
          <h2 id="transport-request">{copy.request}</h2>
          {data.request == null ? (
            <p>{copy.noRequest}</p>
          ) : (
            <dl>
              <dt>{copy.status}</dt>
              <dd>{statusLabel(data.request.paid)}</dd>
              <dt>{copy.requestedAt}</dt>
              <dd>{figure(data.request.requestedAt)}</dd>
            </dl>
          )}
        </section>

        <section aria-labelledby="transport-wilaya">
          <h2 id="transport-wilaya">{copy.wilaya}</h2>
          {data.wilaya == null ? (
            <p>{copy.noWilaya}</p>
          ) : (
            <p>{formatWilaya(data.wilaya, locale, copy.unknownWilaya)}</p>
          )}
        </section>
      </div>
    )
  }

  return (
    <AcademicScreen<TransportData, TransportClient>
      locale={locale}
      frame={{ className: SCREEN_CLASS.transport, skeleton: 'list' }}
      title={copy.title}
      signIn={props.signIn ?? href(locale, 'signIn')}
      states={TRANSPORT_STATES}
      {...(props.client === undefined ? {} : { client: props.client })}
      {...(props.gateClient === undefined ? {} : { gateClient: props.gateClient })}
      empty={copy.empty}
      emptyDetail={copy.noSetram}
      load={loadTransport}
      queryKey={(keys, scope) => keys.transport(scope.diaId)}
      isEmpty={isEmpty}
      gateOf={gateOf}
      {...(props.cache === undefined ? {} : { cache: props.cache })}
      {...(props.store === undefined ? {} : { store: props.store })}
      {...(props.isOnline === undefined ? {} : { isOnline: props.isOnline })}
      {...(props.now === undefined ? {} : { now: props.now })}
      {...(props.onLeave === undefined ? {} : { onLeave: props.onLeave })}
      children={body}
    />
  )
}
