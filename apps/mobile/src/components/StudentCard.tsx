import type { Enrollment } from '@progres/client'
import { CARD_PRINT, cardArabic, interpolate, messages, pickLocalized, type Locale } from '@progres/i18n'
import { Image, StyleSheet, View } from 'react-native'
import type { QrSymbol } from '../qr'
import { studentCard as print } from '../theme'
import {
  CardField,
  CardFields,
  CardQr,
  CardValue,
  IdentityRows,
  PrintCard,
  type CardIdentity,
  type PrintBox,
} from './PrintCard'

export interface StudentCardProps {
  readonly locale: Locale
  /** The student the card belongs to; `null` while the screen has no identity to print. */
  readonly student: CardIdentity | null
  /** The selected enrollment; `null` when the student has none. */
  readonly enrollment: Pick<Enrollment, 'program' | 'yearCode' | 'registrationNumber'> | null
  /** A `data:` URL, or `null` when MESRS has no photo on file. */
  readonly photo: string | null
  /** The establishment's logo as a `data:` URL; `null` prints the ministry crest. */
  readonly logo: string | null
  /** The enrollment code, or `null` when the enrollment carries no uuid. */
  readonly qr: QrSymbol | null
}

/**
 * The Student card on the official MESRS layout (`GLOSSARY.md`): the QR on the left, the photo and
 * the logo on the right, the printed rows between them, and the academic year and Registration
 * number at the foot. Labels are always Arabic, whatever the app's language.
 */
export function StudentCard(props: StudentCardProps) {
  const copy = messages[props.locale].accueil.card
  const { student, enrollment } = props
  const program = enrollment?.program ?? null
  const name =
    student === null
      ? ''
      : [pickLocalized(student.name, props.locale), pickLocalized(student.firstName, props.locale)]
          .filter((part): part is string => part !== null && part !== '')
          .join(' ')

  return (
    <PrintCard
      kind="student"
      label={copy.label}
      logo={props.logo}
      yearCode={enrollment?.yearCode ?? null}
      registrationNumber={enrollment?.registrationNumber ?? null}
    >
      {(box) => (
        <>
          <Photo box={box} photo={props.photo} alt={interpolate(copy.photoAlt, { name })} />
          <CardQr box={box} qr={props.qr} label={copy.qrAlt} missing={copy.noQr} />
          <CardFields box={box}>
            <IdentityRows student={student} box={box} />
            <CardField name="domain" label={CARD_PRINT.domain} box={box}>
              {program === null ? null : <CardValue box={box}>{cardArabic(program.domain) ?? ''}</CardValue>}
            </CardField>
            <CardField name="field" label={CARD_PRINT.field} box={box}>
              {program === null ? null : <CardValue box={box}>{cardArabic(program.field) ?? ''}</CardValue>}
            </CardField>
          </CardFields>
        </>
      )}
    </PrintCard>
  )
}

/** The photo in its official place on the right; an empty frame when MESRS has none on file. */
function Photo({ box, photo, alt }: { readonly box: PrintBox; readonly photo: string | null; readonly alt: string }) {
  const width = box.x(print.photo.width)
  const frame = {
    top: box.y(print.photo.top),
    right: box.x(print.photo.right),
    width,
    height: Math.round(width / print.photo.aspectRatio),
  }
  if (photo === null) {
    return <View style={[styles.photo, frame]} testID="print-card-no-photo" />
  }
  return (
    <View style={[styles.photo, frame]} testID="print-card-photo">
      <Image
        source={{ uri: photo }}
        style={[styles.photoImage, { width: frame.width, height: frame.height }]}
        resizeMode="cover"
        accessibilityLabel={alt}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  photo: {
    backgroundColor: print.photoGround,
    borderRadius: print.photoRadius,
    boxShadow: print.photoShadow,
    overflow: 'hidden',
    position: 'absolute',
  },
  photoImage: {
    aspectRatio: print.photo.aspectRatio,
    borderRadius: print.photoRadius,
  },
})
