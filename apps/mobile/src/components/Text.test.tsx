/** @vitest-environment happy-dom */
import { act, createElement, useState, type ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { mountReact } from '../test/rnTestHarness'
import { GuideFontsAvailable, Text, TextInput } from './Text'

// Each native part draws as a DOM namesake that keeps the style it was given.
vi.mock('react-native', () => {
  const host =
    (tag: string) =>
    ({ children, style }: { children?: ReactNode; style?: unknown }) =>
      createElement(tag, { 'data-style': JSON.stringify(style) }, children)
  const flatten = (style: unknown): Record<string, unknown> =>
    Array.isArray(style)
      ? Object.assign({}, ...style.map(flatten))
      : ((style as Record<string, unknown> | null | undefined) ?? {})
  return {
    Text: host('span'),
    TextInput: host('input'),
    StyleSheet: { flatten },
  }
})

const style = (element: Element): Record<string, unknown> => {
  const parsed = JSON.parse(element.getAttribute('data-style') ?? '{}') as object | object[]
  return Object.assign({}, ...(Array.isArray(parsed) ? parsed : [parsed]))
}

describe('Text in mixed Arabic and Latin', () => {
  it('sets digits and Latin words inside Arabic in their own Bricolage spans', async () => {
    const tree = await mountReact(<Text style={{ fontWeight: '700' }}>المعدل 14.52 اليوم</Text>)
    const outer = tree.container.firstElementChild as Element
    expect(style(outer).fontFamily).toBe('Alexandria-Bold')
    const spans = [...outer.children]
    expect(spans).toHaveLength(1)
    expect(spans[0]?.textContent).toBe('14.52 ')
    expect(style(spans[0] as Element).fontFamily).toBe('BricolageGrotesque-Bold')
    expect(outer.textContent).toBe('المعدل 14.52 اليوم')
    await tree.unmount()
  })

  it('sets a number child beside Arabic text in Bricolage', async () => {
    const tree = await mountReact(<Text>{12}{' طالب'}</Text>)
    const outer = tree.container.firstElementChild as Element
    expect(outer.children).toHaveLength(1)
    expect(outer.children[0]?.textContent).toBe('12 ')
    expect(outer.textContent).toBe('12 طالب')
    await tree.unmount()
  })

  it('leaves a pure Arabic string as one run with no nested spans', async () => {
    const tree = await mountReact(<Text>مرحبا بالعالم</Text>)
    const outer = tree.container.firstElementChild as Element
    expect(outer.children).toHaveLength(0)
    expect(style(outer).fontFamily).toBe('Alexandria-Medium')
    await tree.unmount()
  })

  // React Native clips a Text unless told otherwise, and the dots of a final ي fall outside its box.
  it.each(['منصوري', 'Mansouri', <Text key="name">منصوري</Text>])(
    'lets letters draw past their box, so a final ي keeps its dots',
    async (content) => {
      const tree = await mountReact(<Text style={{ fontSize: 16 }}>{content}</Text>)
      expect(style(tree.container.firstElementChild as Element).overflow).toBe('visible')
      await tree.unmount()
    },
  )

  // Android can draw the first frame of a changed label clipped, and then leaves it so.
  it.each([
    ['its words', { color: '#111' }, 'تسجيلاتي'],
    ['its colour', { color: '#eee' }, 'منصوري'],
  ])('draws an Arabic label afresh when it changes %s', async (_what, given, content) => {
    let change: () => void = () => undefined
    const Label = () => {
      const [changed, setChanged] = useState(false)
      change = () => setChanged(true)
      return <Text style={changed ? given : { color: '#111' }}>{changed ? content : 'منصوري'}</Text>
    }
    const tree = await mountReact(<Label />)
    const before = tree.container.firstElementChild
    await act(async () => change())
    const after = tree.container.firstElementChild
    expect(after?.textContent).toBe(content)
    expect(after).not.toBe(before)
    await tree.unmount()
  })

  it('still clips a Text whose style asks for it, such as a title only a screen reader reads', async () => {
    const tree = await mountReact(<Text style={{ width: 1, overflow: 'hidden' }}>منصوري</Text>)
    expect(style(tree.container.firstElementChild as Element).overflow).toBe('hidden')
    await tree.unmount()
  })

  it('keeps a typed Arabic value inside its field', async () => {
    const tree = await mountReact(<TextInput style={{ fontSize: 16 }} value="منصوري" />)
    expect(style(tree.container.firstElementChild as Element).overflow).toBeUndefined()
    await tree.unmount()
  })

  it('leaves a pure Latin string as one run in Bricolage', async () => {
    const tree = await mountReact(<Text>Room B4</Text>)
    const outer = tree.container.firstElementChild as Element
    expect(outer.children).toHaveLength(0)
    expect(style(outer).fontFamily).toBe('BricolageGrotesque-Medium')
    await tree.unmount()
  })

  it('keeps nested elements and leaves an explicit font family alone', async () => {
    const tree = await mountReact(
      <Text>
        سلام <Text style={{ fontFamily: 'Mono' }}>A1</Text>
      </Text>,
    )
    const outer = tree.container.firstElementChild as Element
    expect(outer.children).toHaveLength(1)
    expect(style(outer.children[0] as Element).fontFamily).toBe('Mono')
    await tree.unmount()

    const fixed = await mountReact(<Text style={{ fontFamily: 'Mono' }}>سلام 12</Text>)
    expect(fixed.container.firstElementChild?.children).toHaveLength(0)
    await fixed.unmount()
  })

  it('does not split when the Guide fonts are not loaded', async () => {
    const tree = await mountReact(
      <GuideFontsAvailable value={false}>
        <Text>سلام 12</Text>
      </GuideFontsAvailable>,
    )
    expect(tree.container.firstElementChild?.children).toHaveLength(0)
    await tree.unmount()
  })
})
