import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { messages } from '@progres/i18n'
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
 * The mobile student card against the approved comp (`StudentCard.astro`, candidate A). There is
 * no phone here, so these tests pin the card's structure: where each part sits on the physical
 * card, the order and direction of the Arabic fields, the foil, and the print tokens.
 */
vi.mock('react', async () => {
  const { mockReactHooks } = await import('./test/elementTree')
  return mockReactHooks(await vi.importActual<typeof import('react')>('react'))
})

vi.mock('react-native', async () => (await import('./test/elementTree')).createNativeNameMock())

import { StudentCard, type StudentCardProps } from './components/StudentCard'
import { qrSymbol } from './qr'

const collectCard = (node: unknown): ElementNode[] =>
  collectElements(node, { renderComponents: true })

/** A Pixel-class phone: the card is 328 dp wide on Accueil's 16 dp gutters. */
const WIDTH = 328
const HEIGHT = WIDTH / 1.59

const props = (overrides: Partial<StudentCardProps> = {}): StudentCardProps => ({
  locale: 'fr',
  student,
  program: current.program,
  photo: 'data:image/jpeg;base64,/9j/4AAQ',
  qr: qrSymbol('00000000-0000-4000-8000-000000000001'),
  matricule: '2026 16 0481742',
  initials: 'BA',
  label: messages.fr.accueil.card.label,
  qrLabel: messages.fr.accueil.card.qrAlt,
  noPhoto: messages.fr.accueil.card.noPhoto,
  noQr: messages.fr.accueil.card.noQr,
  ...overrides,
})

/** Renders the card, reports its measured width, and renders it again as the device would. */
const render = (cardProps: StudentCardProps): ElementNode[] => {
  hookCursor.reset()
  hookCursor.beginRender()
  const first = collectCard(StudentCard(cardProps))
  const card = first.find((el) => el.props?.testID === 'student-card')
  const onLayout = card?.props?.onLayout as
    | ((event: { nativeEvent: { layout: { width: number; height: number } } }) => void)
    | undefined
  onLayout?.({ nativeEvent: { layout: { width: WIDTH, height: HEIGHT } } })
  hookCursor.beginRender()
  return collectCard(StudentCard(cardProps))
}

const byId = (elements: readonly ElementNode[], id: string): ElementNode => {
  const found = elements.find((el) => el.props?.testID === id)
  expect(found, `no element with testID ${id}`).toBeDefined()
  return found as ElementNode
}

const styleOf = (elements: readonly ElementNode[], id: string) => flattenStyle(byId(elements, id).props?.style)

/** A position on the card, within a dp of the comps' percentage of its width or height. */
const near = (value: unknown, expected: number) => {
  expect(typeof value, `expected a number near ${expected}`).toBe('number')
  expect(Math.abs((value as number) - expected)).toBeLessThanOrEqual(1)
}

const card = messages.fr.accueil.card

describe('StudentCard matches comps candidate A', () => {
  it('lays the card out in fixed physical geometry, whatever direction the app root has', () => {
    const tree = render(props())
    const frame = styleOf(tree, 'student-card')
    // The App root sets `direction: rtl` for Arabic, and React Native swaps left/right under
    // RTL; a fixed LTR layout keeps the crest top-left in both languages, as the comp prints it.
    expect(frame.direction).toBe('ltr')
    expect(frame.aspectRatio).toBe(1.59)
    expect(frame.borderRadius).toBe(17.6)
    expect(String(frame.boxShadow)).toContain('0 24px 44px -18px rgba(7, 63, 37, 0.55)')
  })

  it('prints the grayscale crest top-left at 3% / 4%, 16% wide', () => {
    const tree = render(props())
    const crest = byId(tree, 'student-card-crest')
    // A pre-greyed asset: RN's `filter: grayscale()` does not apply on iOS without SwiftUI filters.
    expect(String(crest.props?.source)).toContain('logo-grey.png')
    const style = flattenStyle(crest.props?.style)
    near(style.left, 0.03 * WIDTH)
    near(style.top, 0.04 * HEIGHT)
    near(style.width, 0.16 * WIDTH)
    expect(style.right).toBeUndefined()
    expect(style.filter).toBeUndefined()
    expect(style.opacity).toBeUndefined()
  })

  it('puts the photo on the right, 21% x 42% at 29% from the top, on the photo ground', () => {
    const tree = render(props())
    const style = styleOf(tree, 'student-card-photo')
    near(style.right, 0.04 * WIDTH)
    near(style.top, 0.29 * HEIGHT)
    near(style.width, 0.21 * WIDTH)
    near(style.height, 0.42 * HEIGHT)
    expect(style.left).toBeUndefined()
    expect(style.backgroundColor).toBe('#e7e5e4')
  })

  it('names a missing photo in place instead of hiding it, even without initials', () => {
    const tree = render(props({ photo: null, initials: null }))
    const missing = byId(tree, 'student-card-no-photo')
    expect(missing.props?.accessibilityLabel).toBe(card.noPhoto)
    const style = flattenStyle(missing.props?.style)
    near(style.right, 0.04 * WIDTH)
    near(style.width, 0.21 * WIDTH)
  })

  it('sizes the no-photo initials at 3% of the card width, the comp\'s 3cqw', () => {
    const tree = render(props({ photo: null }))
    const initials = tree.find((el) => textOf(el) === 'BA' && el.type === 'Text')
    near(flattenStyle(initials?.props?.style).fontSize, 0.03 * WIDTH)
  })

  it('mounts the QR on white on the left, 17% wide at 29% from the top', () => {
    const tree = render(props())
    const mount = styleOf(tree, 'student-card-qr')
    near(mount.left, 0.04 * WIDTH)
    near(mount.top, 0.29 * HEIGHT)
    near(mount.width, 0.17 * WIDTH)
    near(mount.padding, 0.01 * WIDTH)
    expect(mount.right).toBeUndefined()
    expect(mount.backgroundColor).toBe('#ffffff')
    // DESIGN.md: the QR's white mount is 4px (the 2px radius belongs to the quiet zone).
    expect(mount.borderRadius).toBe(4)
    const code = tree.find((el) => el.props?.symbol !== undefined)
    near(code?.props?.size, (0.17 - 0.02) * WIDTH)
  })

  it('names a missing QR in the same place on the left', () => {
    const tree = render(props({ qr: null }))
    const missing = byId(tree, 'student-card-no-qr')
    expect(textOf(missing)).toBe(card.noQr)
    const style = flattenStyle(missing.props?.style)
    near(style.left, 0.04 * WIDTH)
    near(style.top, 0.29 * HEIGHT)
  })

  it('sets the field block between QR and photo, 25% from the left and 27% from the right', () => {
    const tree = render(props())
    const style = styleOf(tree, 'student-card-fields')
    near(style.top, 0.28 * HEIGHT)
    near(style.left, 0.25 * WIDTH)
    near(style.right, 0.27 * WIDTH)
  })

  it('prints the five fields in the comp order with the screen-language labels', () => {
    const tree = render(props())
    const fields = tree
      .map((el) => el.props?.testID)
      .filter((id): id is string => typeof id === 'string' && /^student-card-field-[a-zA-Z]+$/.test(id))
    expect(fields).toEqual([
      'student-card-field-lastName',
      'student-card-field-firstName',
      'student-card-field-birth',
      'student-card-field-domain',
      'student-card-field-field',
    ])
    const labels = fields.map((id) => {
      const label = collectCard(byId(tree, id)).find((el) => el.type === 'Text')
      return textOf(label)
    })
    expect(labels).toEqual([card.lastName, card.firstName, card.birth, card.domain, card.field])
  })

  it('reads the name rows right to left: Arabic on the right, uppercase Latin on the left', () => {
    const tree = render(props())
    for (const [key, text] of [
      ['lastName', student.name],
      ['firstName', student.firstName],
    ] as const) {
      const row = byId(tree, `student-card-field-${key}-value`)
      const style = flattenStyle(row.props?.style)
      expect(style.flexDirection).toBe('row-reverse')
      expect(style.justifyContent).toBe('space-between')
      const [arabic, latin] = collectCard(row.props?.children).filter((el) => el.type === 'Text')
      expect(textOf(arabic)).toBe(text.ar)
      expect(flattenStyle(arabic?.props?.style).writingDirection).toBe('rtl')
      expect(textOf(latin)).toBe(text.fr)
      const latinStyle = flattenStyle(latin?.props?.style)
      expect(latinStyle.writingDirection).toBe('ltr')
      expect(latinStyle.textTransform).toBe('uppercase')
    }
  })

  it('isolates the Latin birth date inside the Arabic birth line', () => {
    const tree = render(props())
    const value = byId(tree, 'student-card-field-birth-value')
    expect(textOf(value)).toBe(`⁦${student.birth.date}⁩ — ${student.birth.place.ar}`)
    const style = flattenStyle(value.props?.style)
    expect(style.writingDirection).toBe('rtl')
    expect(style.textAlign).toBe('right')
  })

  it('prints the domain and field values in Arabic', () => {
    const tree = render(props())
    expect(textOf(byId(tree, 'student-card-field-domain-value'))).toBe(current.program.domain.ar)
    expect(textOf(byId(tree, 'student-card-field-field-value'))).toBe(current.program.field.ar)
  })

  it('sizes the print in card units, as the comp does in cqw', () => {
    const tree = render(props())
    const label = collectCard(byId(tree, 'student-card-field-lastName')).find((el) => el.type === 'Text')
    const [arabic, latin] = collectCard(byId(tree, 'student-card-field-lastName-value').props?.children).filter(
      (el) => el.type === 'Text',
    )
    const near05 = (value: unknown, expected: number) =>
      expect(Math.abs((value as number) - expected)).toBeLessThanOrEqual(0.5)
    near05(flattenStyle(label?.props?.style).fontSize, 0.02 * WIDTH)
    near05(flattenStyle(arabic?.props?.style).fontSize, 0.025 * WIDTH)
    near05(flattenStyle(latin?.props?.style).fontSize, 0.021 * WIDTH)
    near05(styleOf(tree, 'student-card-field-domain-value').fontSize, 0.021 * WIDTH)
    near05(styleOf(tree, 'student-card-matricule').fontSize, 0.023 * WIDTH)
  })

  it('prints the matricule bottom-left, left to right, tracked 0.12em', () => {
    const tree = render(props())
    const matricule = byId(tree, 'student-card-matricule')
    expect(textOf(matricule)).toBe('2026 16 0481742')
    const style = flattenStyle(matricule.props?.style)
    near(style.left, 0.04 * WIDTH)
    near(style.bottom, 0.04 * HEIGHT)
    expect(style.right).toBeUndefined()
    expect(style.writingDirection).toBe('ltr')
    expect(Math.abs((style.letterSpacing as number) - 0.12 * (style.fontSize as number))).toBeLessThan(0.05)
  })

  it('uses the card print tokens and never gold for type', () => {
    const tree = render(props())
    const texts = tree.filter((el) => el.type === 'Text').map((el) => flattenStyle(el.props?.style))
    const colours = new Set(texts.map((style) => String(style.color).toLowerCase()))
    expect(colours).toEqual(new Set(['#1c1917', '#57534e']))
    const label = collectCard(byId(tree, 'student-card-field-lastName')).find((el) => el.type === 'Text')
    expect(flattenStyle(label?.props?.style).color).toBe('#57534e')
    expect(styleOf(tree, 'student-card-matricule').color).toBe('#1c1917')
  })
})

describe('StudentCard foil', () => {
  it('lays two foil gradients over the card, multiplied at 0.6', () => {
    const tree = render(props({ foil: true }))
    const foil = byId(tree, 'student-card-foil')
    expect(foil.props?.pointerEvents).toBe('none')
    const style = flattenStyle(foil.props?.style)
    expect(style.mixBlendMode).toBe('multiply')
    expect(style.opacity).toBe(0.6)
    expect(style.backgroundSize).toBe('260% 260%, 220% 220%')
    // The resting position of the foil, the pointer at the centre.
    expect(style.backgroundPosition).toBe('50% 50%, -30% 50%')
    const gradients = String(style.backgroundImage)
      .split(/,\s*(?=linear-gradient)/)
      .map((gradient) => gradient.trim())
    expect(gradients).toHaveLength(2)
    // The web card no longer foils, so these gradients are the mobile card's own.
    for (const gradient of gradients) expect(gradient).toMatch(/^linear-gradient\(/)
    // Painted last, over everything else on the card.
    const inner = tree.filter((el) => el.props?.testID?.toString().startsWith('student-card-'))
    expect(inner.at(-1)?.props?.testID).toBe('student-card-foil')
  })

  it('leaves the foil off a still copy', () => {
    const tree = render(props())
    expect(tree.some((el) => el.props?.testID === 'student-card-foil')).toBe(false)
  })

  it('foils the Accueil card and keeps the Cartes copy still', () => {
    const source = (path: string) =>
      readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
    const cardIn = (code: string) => /<StudentCard\b[\s\S]*?\/>/.exec(code)?.[0] ?? ''
    expect(cardIn(source('./screens/HomeScreen.tsx'))).toMatch(/\n\s*foil\n/)
    expect(cardIn(source('./screens/CardsScreen.tsx'))).not.toMatch(/\bfoil\b/)
  })
})
