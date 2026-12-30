import type { LocalizedText, Student } from '@progres/client'
import { CARD_PRINT, cardArabic } from '@progres/i18n'
import { useState, type ReactNode } from 'react'
import { Image, StyleSheet, View } from 'react-native'
import cardGround from '../../assets/card-ground.jpg'
import crest from '../../assets/logo-grey.png'
import type { QrSymbol } from '../qr'
import { studentCard as print } from '../theme'
import { QrCode } from './QrCode'
import { Text } from './Text'

/** Lays the print out before the first `onLayout`; the card is re-set at its measured width. */
const NOMINAL_WIDTH = 328

/** Unicode isolates, the phone's `<bdi dir="ltr">`: a Latin run inside an Arabic line. */
export const isolateLtr = (text: string): string => `⁦${text}⁩`

/** The card's measured box, and the sizes the print takes from it. */
export interface PrintBox {
  readonly x: (fraction: number) => number
  readonly y: (fraction: number) => number
  /** A type size: a share of the width, never under the card's 9px floor. */
  readonly text: (fraction: number, min?: number) => number
}

const boxOf = (width: number): PrintBox => {
  const w = width === 0 ? NOMINAL_WIDTH : width
  const h = w / print.aspectRatio
  return {
    x: (fraction) => Math.round(w * fraction),
    y: (fraction) => Math.round(h * fraction),
    text: (fraction, min = print.minText) => Math.max(min, Math.round(w * fraction * 10) / 10),
  }
}

export interface PrintCardProps {
  readonly kind: 'student' | 'transport'
  /** The card's accessible name, in the app's language. */
  readonly label: string
  /** A `data:` logo, or `null` for the ministry crest. The transport card carries none. */
  readonly logo?: string | null
  readonly yearCode: string | null
  /** The Registration number, printed raw; the transport card carries none. */
  readonly registrationNumber?: string | null
  readonly children: (box: PrintBox) => ReactNode
}

/**
 * The printed face the Student card and the Transport card share, on the official MESRS layout:
 * the republic and ministry header, the Arabic title, the academic year and, on the student card,
 * the establishment logo and the Registration number. It is a fixed print: its own colours in
 * both themes, and physical geometry the app's RTL root cannot mirror.
 */
export function PrintCard(props: PrintCardProps) {
  const [width, setWidth] = useState(0)
  const box = boxOf(width)
  const student = props.kind === 'student'
  const logoWidth = box.x(print.logo.width)
  const headSize = box.text(print.head.size)
  const footSize = box.text(print.foot.size, print.foot.min)
  const number = props.registrationNumber ?? ''

  return (
    <View
      accessible
      accessibilityLabel={props.label}
      style={[styles.card, width > 0 ? { height: Math.round(width / print.aspectRatio) } : null]}
      onLayout={(event) => {
        const next = Math.round(event.nativeEvent.layout.width)
        setWidth((prev) => (prev === next ? prev : next))
      }}
      testID={`print-card:${props.kind}`}
    >
      <View style={styles.sheet}>
        <Image source={cardGround} style={styles.ground} resizeMode="stretch" resizeMethod="resize" />

        <View
          style={[styles.centred, { top: box.y(print.head.top), left: box.x(print.head.inset), right: box.x(print.head.inset) }]}
          testID="print-card-head"
        >
          <Text allowFontScaling={false} style={[styles.head, { fontSize: headSize }]}>
            {CARD_PRINT.republic}
          </Text>
          <Text allowFontScaling={false} style={[styles.head, { fontSize: headSize }]}>
            {CARD_PRINT.ministry}
          </Text>
        </View>

        {student ? (
          <Image
            source={props.logo == null ? crest : { uri: props.logo }}
            style={[
              styles.logo,
              { top: box.y(print.logo.top), right: box.x(print.logo.right), width: logoWidth, height: logoWidth },
            ]}
            resizeMode="contain"
            resizeMethod="resize"
            testID={props.logo == null ? 'print-card-crest' : 'print-card-logo'}
          />
        ) : null}

        <Text
          allowFontScaling={false}
          style={[
            styles.centred,
            styles.title,
            {
              top: box.y(print.title.top),
              left: box.x(print.title.inset),
              right: box.x(print.title.inset),
              fontSize: box.text(print.title.size, print.title.min),
            },
          ]}
          testID="print-card-title"
        >
          {student ? CARD_PRINT.studentTitle : CARD_PRINT.transportTitle}
        </Text>

        {props.children(box)}

        <View
          style={[
            styles.foot,
            {
              bottom: box.y(print.foot.bottom),
              left: box.x(print.foot.inset),
              right: box.x(print.foot.inset),
              gap: box.x(print.foot.gap),
            },
          ]}
          testID="print-card-foot"
        >
          <View style={[styles.year, { gap: box.x(print.foot.yearGap) }]}>
            <Text allowFontScaling={false} style={[styles.footText, { fontSize: footSize }]}>
              {CARD_PRINT.year}
            </Text>
            {props.yearCode === null || props.yearCode === '' ? null : (
              <Text allowFontScaling={false} style={[styles.footText, styles.ltr, { fontSize: footSize }]} testID="print-card-year">
                {props.yearCode}
              </Text>
            )}
          </View>
          {!student || number === '' ? null : (
            <Text
              allowFontScaling={false}
              style={[styles.footText, styles.ltr, { fontSize: footSize, letterSpacing: footSize * print.foot.tracking }]}
              testID="print-card-registration"
            >
              {number}
            </Text>
          )}
        </View>
      </View>
    </View>
  )
}

/** One printed row: the Arabic label on the right, its value after it. */
export function CardField({
  name,
  label,
  box,
  children,
}: {
  readonly name: string
  readonly label: string
  readonly box: PrintBox
  readonly children: ReactNode
}) {
  const size = box.text(print.fields.size)
  return (
    <View style={[styles.row, { gap: box.x(print.fields.columnGap) }]} testID={`print-card-field-${name}`}>
      <Text allowFontScaling={false} style={[styles.label, { fontSize: size }]}>
        {label}
      </Text>
      <View style={[styles.value, { columnGap: box.x(print.fields.latinGap) }]} testID={`print-card-field-${name}-value`}>
        {children}
      </View>
    </View>
  )
}

/** A value run of a printed row. */
export function CardValue({ box, latin = false, children }: { readonly box: PrintBox; readonly latin?: boolean; readonly children: string }) {
  const size = box.text(print.fields.size)
  return (
    <Text
      allowFontScaling={false}
      style={[styles.valueText, latin ? styles.latin : styles.arabic, { fontSize: size }, latin ? { letterSpacing: size * 0.02 } : null]}
    >
      {children}
    </Text>
  )
}

/** The Arabic form of a name with its uppercase Latin form beside it. */
function CardName({ text, box }: { readonly text: LocalizedText; readonly box: PrintBox }) {
  const arabic = cardArabic(text) ?? ''
  const latin = text.fr ?? ''
  return (
    <>
      <CardValue box={box}>{arabic}</CardValue>
      {latin === '' || latin === arabic ? null : (
        <CardValue box={box} latin>
          {latin}
        </CardValue>
      )}
    </>
  )
}

export type CardIdentity = Pick<Student, 'name' | 'firstName' | 'birth'>

/** The three identity rows both cards print: surname, first name, birth date and place. */
export function IdentityRows({ student, box }: { readonly student: CardIdentity | null; readonly box: PrintBox }) {
  const place = student === null ? null : cardArabic(student.birth.place)
  const date = student?.birth.date ?? null
  const birth = [date === null || date === '' ? '' : isolateLtr(date), place ?? '']
    .filter((part) => part !== '')
    .join(' — ')
  return (
    <>
      <CardField name="lastName" label={CARD_PRINT.lastName} box={box}>
        {student === null ? null : <CardName text={student.name} box={box} />}
      </CardField>
      <CardField name="firstName" label={CARD_PRINT.firstName} box={box}>
        {student === null ? null : <CardName text={student.firstName} box={box} />}
      </CardField>
      <CardField name="birth" label={CARD_PRINT.birth} box={box}>
        {birth === '' ? null : <CardValue box={box}>{birth}</CardValue>}
      </CardField>
    </>
  )
}

/** The block the printed rows sit in, between the QR on the left and the photo on the right. */
export function CardFields({ box, children }: { readonly box: PrintBox; readonly children: ReactNode }) {
  return (
    <View
      style={[
        styles.fields,
        { top: box.y(print.fields.top), left: box.x(print.fields.left), right: box.x(print.fields.right), gap: box.x(print.fields.rowGap) },
      ]}
      testID="print-card-fields"
    >
      {children}
    </View>
  )
}

/** The QR in its white mount on the left, or the sentence that says it is missing. */
export function CardQr({
  qr,
  label,
  missing,
  box,
}: {
  readonly qr: QrSymbol | null
  readonly label: string
  readonly missing: string
  readonly box: PrintBox
}) {
  const mount = { top: box.y(print.qr.top), left: box.x(print.qr.left), width: box.x(print.qr.width) }
  const padding = box.x(print.qr.padding)
  if (qr === null) {
    return (
      <Text
        allowFontScaling={false}
        style={[styles.noQr, mount, { fontSize: box.text(print.head.size) }]}
        testID="print-card-no-qr"
      >
        {missing}
      </Text>
    )
  }
  return (
    <View style={[styles.qr, mount, { padding }]} testID="print-card-qr">
      <QrCode symbol={qr} size={mount.width - 2 * padding} label={label} />
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    aspectRatio: print.aspectRatio,
    borderRadius: print.radius,
    boxShadow: print.shadow,
    // Fixed physical geometry; see the component comment.
    direction: 'ltr',
    width: '100%',
  },
  sheet: {
    backgroundColor: print.ground,
    borderRadius: print.radius,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
    position: 'absolute',
    right: 0,
    top: 0,
  },
  ground: {
    bottom: 0,
    height: '100%',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    width: '100%',
  },
  centred: {
    alignItems: 'center',
    position: 'absolute',
    textAlign: 'center',
  },
  head: {
    color: print.muted,
    fontWeight: '600',
    includeFontPadding: false,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  logo: {
    position: 'absolute',
  },
  title: {
    color: print.ink,
    fontWeight: '800',
    includeFontPadding: false,
    writingDirection: 'rtl',
  },
  qr: {
    backgroundColor: print.qrGround,
    borderRadius: print.qrMountRadius,
    position: 'absolute',
  },
  noQr: {
    color: print.muted,
    position: 'absolute',
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  fields: {
    position: 'absolute',
  },
  row: {
    alignItems: 'baseline',
    flexDirection: 'row-reverse',
  },
  label: {
    color: print.muted,
    flexShrink: 0,
    fontWeight: '600',
    // Android pads a line to the font's full extent; Alexandria's is taller than Bricolage's.
    includeFontPadding: false,
    writingDirection: 'rtl',
  },
  value: {
    alignItems: 'baseline',
    flexDirection: 'row-reverse',
    flexShrink: 1,
    flexWrap: 'wrap',
  },
  valueText: {
    color: print.ink,
    fontWeight: '800',
    includeFontPadding: false,
  },
  arabic: {
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  latin: {
    textTransform: 'uppercase',
    writingDirection: 'ltr',
  },
  foot: {
    alignItems: 'baseline',
    flexDirection: 'row-reverse',
    position: 'absolute',
  },
  year: {
    alignItems: 'baseline',
    flexDirection: 'row-reverse',
  },
  footText: {
    color: print.ink,
    fontWeight: '800',
    includeFontPadding: false,
  },
  ltr: {
    writingDirection: 'ltr',
  },
})
