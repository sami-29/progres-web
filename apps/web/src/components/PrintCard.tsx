import type { LocalizedText } from '@progres/client'
import type { ComponentChildren } from 'preact'
import { CREST_ASSETS } from '../crest'

/**
 * The words the official MESRS card prints. They are the card's own, in Arabic whatever the
 * site's language, so they live here and not in the locale copy.
 */
export const CARD_PRINT = {
  republic: 'الجمهورية الجزائرية الديمقراطية الشعبية',
  ministry: 'وزارة التعليم العالي والبحث العلمي',
  studentTitle: 'بطاقة الطالب',
  transportTitle: 'بطاقة النقل',
  lastName: 'اللقب',
  firstName: 'الإسم',
  birth: 'تاريخ و مكان الميلاد',
  domain: 'الميدان',
  field: 'الفرع',
  year: 'السنة الجامعية',
} as const

/** The identity facts both cards print. */
export interface CardIdentity {
  readonly name: LocalizedText
  readonly firstName: LocalizedText
  readonly birth: { readonly date: string | null; readonly place: LocalizedText }
}

/** The card is an Arabic document: Arabic values first, the Latin form beside the names. */
export const arabic = (text: LocalizedText): string | null => text.ar ?? text.fr

export interface PrintCardProps {
  readonly title: string
  /** The accessible name of the card, in the site's language. */
  readonly label: string
  /** `student` carries the logo and the Registration number; `transport` carries neither. */
  readonly kind: 'student' | 'transport'
  /** A `data:` logo, or `null` for the ministry crest. Ignored by the transport card. */
  readonly logo?: string | null
  readonly yearCode: string | null
  /** The Registration number, printed raw. */
  readonly registrationNumber?: string | null
  readonly children: ComponentChildren
}

/**
 * The printed face the Student card and the Transport card share: the official header, the title,
 * the academic year and, on the student card, the logo and the Registration number. The card is a
 * fixed right-to-left print and keeps its own colours in both themes.
 */
export function PrintCard(props: PrintCardProps) {
  const student = props.kind === 'student'
  return (
    <figure
      class={`print-card ${student ? 'student-card' : 'transport-card'}`}
      dir="rtl"
      lang="ar"
      aria-label={props.label}
    >
      <header class="print-card-head">
        <p>{CARD_PRINT.republic}</p>
        <p>{CARD_PRINT.ministry}</p>
      </header>
      {student ? (
        <img
          class="print-card-logo"
          data-logo={props.logo == null ? 'crest' : 'establishment'}
          src={props.logo ?? CREST_ASSETS.card.href}
          alt=""
          aria-hidden="true"
        />
      ) : null}
      <p class="print-card-title">{props.title}</p>
      {props.children}
      <p class="print-card-foot">
        <span class="print-card-year">
          <span>{CARD_PRINT.year}</span>
          {props.yearCode === null || props.yearCode === '' ? null : (
            <bdi dir="ltr" data-year-print="">
              {props.yearCode}
            </bdi>
          )}
        </span>
        {!student || props.registrationNumber == null || props.registrationNumber === '' ? null : (
          <bdi class="print-card-number" dir="ltr" data-registration="">
            {props.registrationNumber}
          </bdi>
        )}
      </p>
    </figure>
  )
}

export interface CardFieldProps {
  readonly name: string
  readonly label: string
  readonly children: ComponentChildren
}

/** One label and value row of the printed card. */
export function CardField(props: CardFieldProps) {
  return (
    <div class="print-card-row" data-field={props.name}>
      <dt>{props.label}</dt>
      <dd>{props.children}</dd>
    </div>
  )
}

/** The Arabic form of a name with its Latin form beside it. */
export function CardName(props: { readonly text: LocalizedText }) {
  return (
    <>
      <span>{arabic(props.text) ?? ''}</span>
      {props.text.fr === null || props.text.fr === '' || props.text.fr === arabic(props.text) ? null : (
        <bdi dir="ltr" class="print-card-latin">
          {props.text.fr}
        </bdi>
      )}
    </>
  )
}

/** The three identity rows both cards print: surname, first name, birth date and place. */
export function IdentityRows(props: { readonly student: CardIdentity | null }) {
  const student = props.student
  const place = student === null ? null : arabic(student.birth.place)
  return (
    <>
      <CardField name="lastName" label={CARD_PRINT.lastName}>
        {student === null ? null : <CardName text={student.name} />}
      </CardField>
      <CardField name="firstName" label={CARD_PRINT.firstName}>
        {student === null ? null : <CardName text={student.firstName} />}
      </CardField>
      <CardField name="birth" label={CARD_PRINT.birth}>
        {student === null || student.birth.date === null ? null : (
          <bdi dir="ltr">{student.birth.date}</bdi>
        )}
        {place === null || place === '' ? null : <> — {place}</>}
      </CardField>
    </>
  )
}

/** The slot a QR code (or the sentence that says it is missing) fills. */
export function CardQr(props: {
  /** `undefined` is a code still being drawn; `null` is one there is none of. */
  readonly src: string | null | undefined
  readonly alt: string
  readonly missing: string
}) {
  if (props.src === undefined) return <span class="print-card-qr print-card-qr-pending" aria-hidden="true" />
  return props.src === null ? (
    <p class="print-card-no-qr" data-no-qr="">
      {props.missing}
    </p>
  ) : (
    <div class="print-card-qr">
      {/* An SVG data URL: the QR is an image, never markup injected into the page. */}
      <img data-qr="" src={props.src} alt={props.alt} />
    </div>
  )
}
