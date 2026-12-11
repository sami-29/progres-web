import type { SetramCard, TransportRequest } from '@progres/client'
import { messages, type Locale } from '@progres/i18n'
import type { FreshnessTier } from '@progres/hooks'
import { SCREEN_STATES, type FrameGate, type ScreenKind } from './academic'

/** Transport is read-only: the contract's set and both of its gates. */
export const TRANSPORT_STATES: readonly ScreenKind[] = SCREEN_STATES

/** The card and the request are Slow: they change by administrative action (ADR 0004). */
export const TRANSPORT_TIER: FreshnessTier = 'slow'

export interface TransportData {
  readonly request: TransportRequest | null
  readonly card: SetramCard | null
  readonly wilaya: string | null
}

/** All three answers absent is the one Empty; any one of them is content. */
export const transportIsEmpty = (data: TransportData): boolean =>
  data.request === null && data.card === null && data.wilaya === null

/** A card with neither figure is no card: nothing is invented from an empty object. */
export const hasSetramCard = (card: SetramCard | null): card is SetramCard =>
  card !== null && (card.qrCode !== null || card.expiresAt !== null)

/**
 * `transportPayed` gates the whole feature for this enrolment, with the reason and no action
 * (inventory, "Gates"). An unanswered flag is not a refusal, so it does not gate.
 */
export const transportGate = (data: TransportData): FrameGate | null =>
  data.request !== null && data.request.paid === false
    ? { reason: 'transport-not-activated' }
    : null

export interface TransportText {
  readonly title: string
  readonly empty: string
}

export const transportText = (locale: Locale): TransportText => ({
  title: messages[locale].transport.title,
  empty: messages[locale].transport.empty,
})

export interface TransportView {
  readonly setramLabel: string
  readonly qrLabel: string
  readonly expiresLabel: string
  readonly noSetram: string
  readonly requestLabel: string
  readonly noRequest: string
  readonly statusLabel: string
  readonly requestedLabel: string
  readonly wilayaLabel: string
  readonly noWilaya: string
  readonly notProvided: string
  readonly card: { readonly qr: string | null; readonly expiresAt: string } | null
  readonly request: { readonly status: string; readonly requestedAt: string } | null
  readonly wilaya: string | null
}

/**
 * The three sections of inventory 14, display-only: the SETRAM card with its QR, the request's
 * status, and the wilaya of registration. Nothing here writes, so a Saved copy shows all of it.
 */
export function transportView(locale: Locale, data: TransportData): TransportView {
  const copy = messages[locale].transport

  const status = (paid: boolean | null): string => {
    if (paid === true) return copy.activated
    if (paid === false) return copy.notActivated
    return copy.notProvided
  }

  return {
    setramLabel: copy.setram,
    qrLabel: copy.qr,
    expiresLabel: copy.expiresAt,
    noSetram: copy.noSetram,
    requestLabel: copy.request,
    noRequest: copy.noRequest,
    statusLabel: copy.status,
    requestedLabel: copy.requestedAt,
    wilayaLabel: copy.wilaya,
    noWilaya: copy.noWilaya,
    notProvided: copy.notProvided,
    card: hasSetramCard(data.card)
      ? { qr: data.card.qrCode, expiresAt: data.card.expiresAt ?? copy.notProvided }
      : null,
    request:
      data.request === null
        ? null
        : {
            status: status(data.request.paid),
            requestedAt: data.request.requestedAt ?? copy.notProvided,
          },
    wilaya: data.wilaya,
  }
}
