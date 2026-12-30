import { printedCardInk } from '@progres/guide-map'
import { CARD_PRINT, messages } from '@progres/i18n'
import { describe, expect, it, vi } from 'vitest'
import {
  collectElements,
  flattenStyle,
  hookCursor,
  textOf,
  type ElementNode,
} from './test/elementTree'
import { current, student } from './test/fixtures'

/**
 * The phone's printed cards against the official MESRS layout the web prints (`printCardCss`).
 * There is no phone here, so these tests pin the print: what each card says, in which language,
 * and where each part sits on the physical card.
 */
vi.mock('react', async () => {
  const { mockReactHooks } = await import('./test/elementTree')
  return mockReactHooks(await vi.importActual<typeof import('react')>('react'))
})

vi.mock('react-native', async () => (await import('./test/elementTree')).createNativeNameMock())

import { StudentCard, type StudentCardProps } from './components/StudentCard'
import { TransportCard, type TransportCardProps } from './components/TransportCard'
import { qrSymbol } from './qr'

/** A Pixel-class phone: the card is 328 dp wide on the screen's 16 dp gutters. */
const WIDTH = 328
const HEIGHT = WIDTH / 1.59

const LOGO = 'data:image/png;base64,bG9nbw=='

const props = (overrides: Partial<StudentCardProps> = {}): StudentCardProps => ({
  locale: 'fr',
  student,
  enrollment: { ...current, registrationNumber: '202634026481' },
  photo: 'data:image/jpeg;base64,/9j/4AAQ',
  logo: null,
  qr: qrSymbol('/checkInscription/00000000-0000-4000-8000-000000000012'),
  ...overrides,
})

/** Renders a card, reports its measured width, and renders it again as the device would. */
const measured = (render: () => unknown, kind: 'student' | 'transport'): ElementNode[] => {
  hookCursor.reset()
  hookCursor.beginRender()
  const first = collectElements(render(), { renderComponents: true })
  const card = first.find((el) => el.props?.testID === `print-card:${kind}`)
  const onLayout = card?.props?.onLayout as
    | ((event: { nativeEvent: { layout: { width: number; height: number } } }) => void)
    | undefined
  onLayout?.({ nativeEvent: { layout: { width: WIDTH, height: HEIGHT } } })
  hookCursor.beginRender()
  return collectElements(render(), { renderComponents: true })
}

const student_ = (overrides: Partial<StudentCardProps> = {}) => measured(() => StudentCard(props(overrides)), 'student')

const transport = (overrides: Partial<TransportCardProps> = {}) =>
  measured(
    () =>
      TransportCard({
        locale: 'fr',
        student,
        enrollment: current,
        qr: qrSymbol('/checkTransport/00000000-0000-4000-8000-000000000012'),
        ...overrides,
      }),
    'transport',
  )

const byId = (elements: readonly ElementNode[], id: string): ElementNode => {
  const found = elements.find((el) => el.props?.testID === id)
  expect(found, `no element with testID ${id}`).toBeDefined()
  return found as ElementNode
}

const has = (elements: readonly ElementNode[], id: string): boolean =>
  elements.some((el) => el.props?.testID === id)

const styleOf = (elements: readonly ElementNode[], id: string) => flattenStyle(byId(elements, id).props?.style)

/** Every string the card prints, in order. */
const printed = (elements: readonly ElementNode[]): string =>
  elements
    .filter((el) => el.type === 'Text')
    .map((el) => textOf(el.props?.children))
    .join(' | ')

/** A position on the card, within a dp of the web's percentage of its width or height. */
const near = (value: unknown, expected: number) => {
  expect(typeof value, `expected a number near ${expected}`).toBe('number')
  expect(Math.abs((value as number) - expected)).toBeLessThanOrEqual(1)
}

describe('the Student card on the official layout', () => {
  it('prints in the card inks Guide Map defines once for web and phone', async () => {
    const { studentCard } = await import('./theme')
    expect({ ground: studentCard.ground, ink: studentCard.ink, muted: studentCard.muted }).toEqual(printedCardInk)
  })

  it('prints the republic, the ministry and the Arabic title, whatever the app language', () => {
    for (const locale of ['fr', 'en', 'ar'] as const) {
      const text = printed(student_({ locale }))
      expect(text).toContain(CARD_PRINT.republic)
      expect(text).toContain(CARD_PRINT.ministry)
      expect(textOf(byId(student_({ locale }), 'print-card-title').props?.children)).toBe(CARD_PRINT.studentTitle)
    }
  })

  it('labels every row in Arabic, never in the app language', () => {
    const fields = student_({ locale: 'en' })
    const labels = ['lastName', 'firstName', 'birth', 'domain', 'field'].map((name) =>
      textOf(
        collectElements(byId(fields, `print-card-field-${name}`).props?.children, { renderComponents: true }).find(
          (el) => el.type === 'Text',
        )?.props?.children,
      ),
    )
    expect(labels).toEqual([
      CARD_PRINT.lastName,
      CARD_PRINT.firstName,
      CARD_PRINT.birth,
      CARD_PRINT.domain,
      CARD_PRINT.field,
    ])
    expect(printed(fields)).not.toContain('Surname')
  })

  it('prints each name in Arabic with its Latin form beside it, and the domain and field in Arabic', () => {
    const text = printed(student_())
    expect(text).toContain('بن علي | BEN ALI')
    expect(text).toContain('أمينة | AMINA')
    expect(text).toContain('الرياضيات والإعلام الآلي')
    expect(text).toContain('الإعلام الآلي')
  })

  it('prints the academic year and the Registration number at the foot, not the matricule', () => {
    const card = student_()
    expect(printed(card)).toContain(CARD_PRINT.year)
    expect(textOf(byId(card, 'print-card-year').props?.children)).toBe('2026-2027')
    expect(textOf(byId(card, 'print-card-registration').props?.children)).toBe('202634026481')
    expect(printed(card)).not.toContain('2026 16 0481742')
  })

  it('prints no number when the enrollment carries none', () => {
    const card = student_({ enrollment: { ...current, registrationNumber: null } })
    expect(has(card, 'print-card-registration')).toBe(false)
    expect(has(card, 'print-card-year')).toBe(true)
  })

  it('prints the establishment logo top-right, and the ministry crest when there is no logo', () => {
    const withLogo = student_({ logo: LOGO })
    expect(byId(withLogo, 'print-card-logo').props?.source).toEqual({ uri: LOGO })
    expect(has(withLogo, 'print-card-crest')).toBe(false)
    const logo = styleOf(withLogo, 'print-card-logo')
    near(logo.right, WIDTH * 0.035)
    near(logo.top, HEIGHT * 0.03)
    near(logo.width, WIDTH * 0.16)

    const withCrest = student_({ logo: null })
    expect(String(byId(withCrest, 'print-card-crest').props?.source)).toContain('logo-grey.png')
  })

  it('puts the photo on the right and the QR on the left, under the title', () => {
    const card = student_()
    const photo = styleOf(card, 'print-card-photo')
    near(photo.right, WIDTH * 0.035)
    near(photo.top, HEIGHT * 0.3)
    near(photo.width, WIDTH * 0.2)
    near(photo.height, (WIDTH * 0.2 * 4) / 3)

    const qr = styleOf(card, 'print-card-qr')
    near(qr.left, WIDTH * 0.045)
    near(qr.top, HEIGHT * 0.3)
    near(qr.width, WIDTH * 0.165)

    const fields = styleOf(card, 'print-card-fields')
    near(fields.right, WIDTH * 0.25)
    near(fields.left, WIDTH * 0.215)
  })

  it('keeps an empty photo frame and says the QR is missing in its place', () => {
    const card = student_({ photo: null, qr: null })
    expect(has(card, 'print-card-no-photo')).toBe(true)
    expect(textOf(byId(card, 'print-card-no-qr').props?.children)).toBe(messages.fr.accueil.card.noQr)
  })

  it('lays the card out in fixed physical geometry, whatever direction the app root has', () => {
    expect(styleOf(student_(), 'print-card:student').direction).toBe('ltr')
  })

  it('sets no text on the card below 9px', () => {
    const sizes = student_()
      .filter((el) => el.type === 'Text')
      .map((el) => flattenStyle(el.props?.style).fontSize)
      .filter((size): size is number => typeof size === 'number')
    expect(sizes.length).toBeGreaterThan(5)
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(9)
  })
})

describe('the Transport card on the official layout', () => {
  it('prints the transport title, the identity rows and the year, with no photo, logo or number', () => {
    const card = transport()
    expect(textOf(byId(card, 'print-card-title').props?.children)).toBe(CARD_PRINT.transportTitle)
    expect(printed(card)).toContain('بن علي | BEN ALI')
    expect(textOf(byId(card, 'print-card-year').props?.children)).toBe('2026-2027')
    for (const id of ['print-card-photo', 'print-card-no-photo', 'print-card-logo', 'print-card-crest', 'print-card-registration']) {
      expect(has(card, id), id).toBe(false)
    }
    expect(has(card, 'print-card-qr')).toBe(true)
  })
})
