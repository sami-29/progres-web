import type { Enrollment, Student } from '@progres/client'
import { CARD_PRINT, cardArabic as arabic, interpolate, type Locale } from '@progres/i18n'
import { messages } from '../copy'
import { CardField, CardQr, IdentityRows, PrintCard } from './PrintCard'
import { nameOf } from './studentName'

/** The identity facts the card prints; `Student` fits it. */
export type StudentCardIdentity = Pick<Student, 'name' | 'firstName' | 'birth'>

export interface StudentCardProps {
  locale: Locale
  /** The student the card belongs to; `null` while the screen has no identity to print. */
  student: StudentCardIdentity | null
  /** The selected enrollment; `null` when the student has none. */
  enrollment: Pick<Enrollment, 'program' | 'yearCode' | 'registrationNumber'> | null
  /** A `data:` URL, or `null` when MESRS has no photo on file. */
  photo: string | null
  /** The establishment's logo as a `data:` URL; `null` prints the ministry crest. */
  logo: string | null
  /** The enrollment QR as inline SVG markup, or `null` when the enrollment carries no uuid. */
  qr: string | null | undefined
}

/**
 * The Student card on the official MESRS layout (`GLOSSARY.md`): the QR in the pale left band, the
 * photo and the fields at the right, the logo top-right and the Registration number at the foot.
 * It is the one card component: nothing about the card is written twice.
 */
export function StudentCard(props: StudentCardProps) {
  const copy = messages[props.locale].accueil.card
  const { student, locale, enrollment } = props
  const fullName = student === null ? '' : nameOf(student, locale)
  const program = enrollment === null ? null : enrollment.program

  return (
    <PrintCard
      kind="student"
      title={CARD_PRINT.studentTitle}
      label={copy.label}
      logo={props.logo}
      yearCode={enrollment === null ? null : enrollment.yearCode}
      registrationNumber={enrollment === null ? null : enrollment.registrationNumber}
    >
      {props.photo === null ? (
        <span
          class="print-card-photo print-card-no-photo"
          data-no-photo=""
          aria-hidden="true"
        />
      ) : (
        <span class="print-card-photo">
          <img data-photo="" src={props.photo} alt={interpolate(copy.photoAlt, { name: fullName })} />
        </span>
      )}

      <CardQr src={props.qr} alt={copy.qrAlt} missing={copy.noQr} />

      <dl class="print-card-fields">
        <IdentityRows student={student} />
        <CardField name="domain" label={CARD_PRINT.domain}>
          {program === null ? null : arabic(program.domain)}
        </CardField>
        <CardField name="field" label={CARD_PRINT.field}>
          {program === null ? null : arabic(program.field)}
        </CardField>
      </dl>
    </PrintCard>
  )
}
