import type { Enrollment } from '@progres/client'
import { type Locale } from '@progres/i18n'
import { messages } from '../copy'
import { CARD_PRINT, CardQr, IdentityRows, PrintCard, type CardIdentity } from './PrintCard'

export interface TransportCardProps {
  locale: Locale
  student: CardIdentity | null
  enrollment: Pick<Enrollment, 'yearCode'> | null
  /** The `/checkTransport/{uuid}` QR as an SVG data URL, or `null` when it cannot be drawn. */
  qr: string | null | undefined
}

/**
 * The Transport card on the official MESRS layout: no photo, four printed fields, and the QR code
 * campus scanners read. The QR payload is the official app's own and is built by the caller.
 */
export function TransportCard(props: TransportCardProps) {
  const copy = messages[props.locale].cartes.transportCard
  return (
    <PrintCard
      kind="transport"
      title={CARD_PRINT.transportTitle}
      label={copy.title}
      yearCode={props.enrollment === null ? null : props.enrollment.yearCode}
    >
      <CardQr src={props.qr} alt={copy.qrAlt} missing={messages[props.locale].accueil.card.noQr} />
      <dl class="print-card-fields">
        <IdentityRows student={props.student} />
      </dl>
    </PrintCard>
  )
}
