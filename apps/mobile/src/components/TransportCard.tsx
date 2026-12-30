import type { Enrollment } from '@progres/client'
import { messages, type Locale } from '@progres/i18n'
import type { QrSymbol } from '../qr'
import { CardFields, CardQr, IdentityRows, PrintCard, type CardIdentity } from './PrintCard'

export interface TransportCardProps {
  readonly locale: Locale
  readonly student: CardIdentity | null
  readonly enrollment: Pick<Enrollment, 'yearCode'> | null
  /** The `/checkTransport/{uuid}` code, or `null` when it cannot be drawn. */
  readonly qr: QrSymbol | null
}

/**
 * The Transport card on the official MESRS layout: no photo and no logo, the three identity rows
 * and the academic year, and the code campus scanners read. The payload is the official app's own.
 */
export function TransportCard(props: TransportCardProps) {
  const copy = messages[props.locale]
  return (
    <PrintCard kind="transport" label={copy.cartes.transportCard.title} yearCode={props.enrollment?.yearCode ?? null}>
      {(box) => (
        <>
          <CardQr box={box} qr={props.qr} label={copy.cartes.transportCard.qrAlt} missing={copy.accueil.card.noQr} />
          <CardFields box={box}>
            <IdentityRows student={props.student} box={box} />
          </CardFields>
        </>
      )}
    </PrintCard>
  )
}
