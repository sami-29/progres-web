import type { Enrollment, LocalizedText, Student } from '@progres/client'
import { interpolate, messages, pickLocalized, type Locale } from '@progres/i18n'
import { useState } from 'react'
import { Image, StyleSheet, Text, View } from 'react-native'
import cardBg from '../../assets/cardbg.jpg'
import crest from '../../assets/logo-grey.png'
import type { QrSymbol } from '../qr'
import { studentCard as print } from '../theme'

import { QrCode } from './QrCode'

export interface StudentCardProps {
  readonly locale: Locale
  /** The student the card belongs to; `null` while the screen has no identity to print. */
  readonly student: Pick<Student, 'name' | 'firstName' | 'birth'> | null
  readonly program: Pick<Enrollment['program'], 'domain' | 'field'> | null
  /** A `data:` URL, or `null` when MESRS has no photo on file. */
  readonly photo: string | null
  readonly qr: QrSymbol | null
  readonly matricule: string | null
  /** Shown on the photo ground when there is no photo. */
  readonly initials: string | null
  readonly label: string
  readonly qrLabel: string
  readonly noPhoto: string
  readonly noQr: string
  /** The Accueil card carries the foil; a still copy (Cartes) does not. */
  readonly foil?: boolean
}

/** Lays the print out before the first `onLayout`; the card is re-set at its measured width. */
const NOMINAL_WIDTH = 328

const arabic = (text: LocalizedText | null | undefined): string => text?.ar ?? text?.fr ?? ''

const latin = (text: LocalizedText | null | undefined): string => text?.fr ?? ''

/** Unicode isolates, the phone's `<bdi dir="ltr">`: a Latin run inside an Arabic line. */
const isolateLtr = (text: string): string => `⁦${text}⁩`

const birthLine = (student: Pick<Student, 'birth'>): string => {
  const date = student.birth.date ?? ''
  return [date === '' ? '' : isolateLtr(date), arabic(student.birth.place)]
    .filter((part) => part !== '')
    .join(' — ')
}

/**
 * The foil student card of Accueil candidate A, reused by Cartes for the enrolment code. It is
 * an Arabic document with fixed physical geometry: crest top-left, QR left, photo right, the
 * matricule bottom-left. The card lays itself out LTR so React Native's RTL left/right swap
 * (the App root is RTL in Arabic) cannot mirror it; the Arabic is set right-aligned and RTL
 * inside that geometry. Printed values stay in Arabic with the Latin names beside them; only
 * the labels follow the screen's language. Every size is a fraction of the measured width, as
 * the comp sizes its print in `cqw`, so the card reads the same on every phone.
 */
export function StudentCard(props: StudentCardProps) {
  const copy = messages[props.locale].accueil.card
  const [width, setWidth] = useState(0)
  const { student } = props
  const name =
    student === null
      ? ''
      : [pickLocalized(student.name, props.locale), pickLocalized(student.firstName, props.locale)]
          .filter((part): part is string => part !== null && part !== '')
          .join(' ')

  // #55: inside a ScrollView an aspectRatio-only parent has no height for percentage children
  // on Android, so every box is set in whole dp from the measured width.
  const w = width === 0 ? NOMINAL_WIDTH : width
  const h = w / print.aspectRatio
  const x = (fraction: number) => Math.round(w * fraction)
  const y = (fraction: number) => Math.round(h * fraction)
  const size = (fraction: number) => Math.round(w * fraction * 10) / 10

  const crestWidth = x(print.crest.width)
  const crestBox = {
    left: x(print.crest.left),
    top: y(print.crest.top),
    width: crestWidth,
    height: Math.round(crestWidth / print.crest.aspectRatio),
  }
  const photoBox = {
    right: x(print.photo.right),
    top: y(print.photo.top),
    width: x(print.photo.width),
    height: y(print.photo.height),
  }
  const qrPadding = x(print.qr.padding)
  const qrMount = { left: x(print.qr.left), top: y(print.qr.top), width: x(print.qr.width) }
  const qrSize = qrMount.width - 2 * qrPadding

  const type = {
    label: { fontSize: size(print.type.label) },
    value: { fontSize: size(print.type.value) },
    latin: { fontSize: size(print.type.latin), letterSpacing: size(print.type.latin) * 0.02 },
    single: { fontSize: size(print.type.single) },
    gap: { gap: x(print.fields.pairGap), marginTop: size(print.fields.valueTop) },
  }
  const matriculeSize = size(print.type.matricule)

  return (
    <View
      accessible={false}
      accessibilityLabel={props.label}
      style={[styles.card, width > 0 ? { height: Math.round(h) } : null]}
      onLayout={(event) => {
        const next = Math.round(event.nativeEvent.layout.width)
        setWidth((prev) => (prev === next ? prev : next))
      }}
      testID="student-card"
    >
      <View style={styles.sheet}>
        <Image source={cardBg} style={styles.background} resizeMode="stretch" resizeMethod="resize" />
        <Image
          source={crest}
          style={[styles.crest, crestBox]}
          resizeMode="contain"
          resizeMethod="resize"
          testID="student-card-crest"
        />

        {props.photo === null ? (
          <View
            accessible
            accessibilityLabel={props.noPhoto}
            style={[styles.photo, styles.noPhoto, photoBox]}
            testID="student-card-no-photo"
          >
            {props.initials === null ? null : (
              <Text allowFontScaling={false} style={[styles.initials, { fontSize: size(0.03) }]}>
                {props.initials}
              </Text>
            )}
          </View>
        ) : (
          <View style={[styles.photo, photoBox]} testID="student-card-photo">
            <Image
              source={{ uri: props.photo }}
              style={[styles.photoImage, { width: photoBox.width, height: photoBox.height }]}
              resizeMode="cover"
              accessibilityLabel={interpolate(copy.photoAlt, { name })}
            />
          </View>
        )}

        {props.qr === null ? (
          <Text
            allowFontScaling={false}
            style={[styles.noQr, qrMount, { fontSize: size(print.type.noQr) }]}
            testID="student-card-no-qr"
          >
            {props.noQr}
          </Text>
        ) : (
          <View style={[styles.qr, qrMount, { padding: qrPadding }]} testID="student-card-qr">
            <QrCode symbol={props.qr} size={qrSize} label={props.qrLabel} />
          </View>
        )}

        <View
          accessible={false}
          style={[
            styles.fields,
            {
              gap: size(print.fields.gap),
              left: x(print.fields.left),
              right: x(print.fields.right),
              top: y(print.fields.top),
            },
          ]}
          testID="student-card-fields"
        >
          <NameField
            id="lastName"
            label={copy.lastName}
            text={student?.name ?? null}
            type={type}
          />
          <NameField
            id="firstName"
            label={copy.firstName}
            text={student?.firstName ?? null}
            type={type}
          />
          <SingleField
            id="birth"
            label={copy.birth}
            value={student === null ? '' : birthLine(student)}
            type={type}
          />
          <SingleField
            id="domain"
            label={copy.domain}
            value={props.program === null ? '' : arabic(props.program.domain)}
            type={type}
          />
          <SingleField
            id="field"
            label={copy.field}
            value={props.program === null ? '' : arabic(props.program.field)}
            type={type}
          />
        </View>

        {props.matricule === null ? null : (
          <Text
            allowFontScaling={false}
            accessibilityLabel={copy.matricule}
            style={[
              styles.matricule,
              {
                bottom: y(print.matricule.bottom),
                fontSize: matriculeSize,
                left: x(print.matricule.left),
                letterSpacing: Math.round(matriculeSize * print.matricule.tracking * 100) / 100,
              },
            ]}
            testID="student-card-matricule"
          >
            {props.matricule}
          </Text>
        )}

        {props.foil === true ? (
          <View pointerEvents="none" style={styles.foil} testID="student-card-foil" />
        ) : null}
      </View>
    </View>
  )
}

interface FieldType {
  readonly label: { readonly fontSize: number }
  readonly value: { readonly fontSize: number }
  readonly latin: { readonly fontSize: number; readonly letterSpacing: number }
  readonly single: { readonly fontSize: number }
  readonly gap: { readonly gap: number; readonly marginTop: number }
}

/** A name: the Arabic form on the right, its uppercase Latin form on the left. */
function NameField({
  id,
  label,
  text,
  type,
}: {
  readonly id: string
  readonly label: string
  readonly text: LocalizedText | null
  readonly type: FieldType
}) {
  const latinForm = latin(text)
  return (
    <View testID={`student-card-field-${id}`}>
      <Text allowFontScaling={false} style={[styles.label, type.label]}>
        {label}
      </Text>
      <View style={[styles.pair, type.gap]} testID={`student-card-field-${id}-value`}>
        <Text allowFontScaling={false} numberOfLines={1} style={[styles.value, styles.arabic, type.value]}>
          {arabic(text)}
        </Text>
        <Text allowFontScaling={false} numberOfLines={1} style={[styles.value, styles.latin, type.latin]}>
          {latinForm === arabic(text) ? '' : latinForm}
        </Text>
      </View>
    </View>
  )
}

function SingleField({
  id,
  label,
  value,
  type,
}: {
  readonly id: string
  readonly label: string
  readonly value: string
  readonly type: FieldType
}) {
  return (
    <View testID={`student-card-field-${id}`}>
      <Text allowFontScaling={false} style={[styles.label, type.label]}>
        {label}
      </Text>
      <Text
        allowFontScaling={false}
        style={[
          styles.value,
          styles.arabic,
          styles.single,
          type.single,
          { marginTop: type.gap.marginTop },
        ]}
        testID={`student-card-field-${id}-value`}
      >
        {value}
      </Text>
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
    borderRadius: print.radius,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
    position: 'absolute',
    right: 0,
    top: 0,
  },
  background: {
    bottom: 0,
    height: '100%',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    width: '100%',
  },
  crest: {
    aspectRatio: print.crest.aspectRatio,
    position: 'absolute',
  },
  photo: {
    backgroundColor: print.photoGround,
    borderRadius: print.photoRadius,
    boxShadow: print.photoShadow,
    position: 'absolute',
  },
  photoImage: {
    aspectRatio: (print.photo.width * print.aspectRatio) / print.photo.height,
    borderRadius: print.photoRadius,
  },
  noPhoto: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    color: print.muted,
    fontWeight: '800',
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
  label: {
    color: print.muted,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  pair: {
    alignItems: 'baseline',
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
  },
  value: {
    color: print.ink,
    fontWeight: '700',
  },
  arabic: {
    flexShrink: 1,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  latin: {
    flexShrink: 0,
    textAlign: 'left',
    textTransform: 'uppercase',
    writingDirection: 'ltr',
  },
  single: {
    width: '100%',
  },
  matricule: {
    color: print.ink,
    fontWeight: '700',
    position: 'absolute',
    writingDirection: 'ltr',
  },
  foil: {
    backgroundImage: print.foil.image,
    backgroundPosition: print.foil.position,
    backgroundSize: print.foil.size,
    bottom: 0,
    left: 0,
    mixBlendMode: 'multiply',
    opacity: print.foil.opacity,
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 10,
  },
})
