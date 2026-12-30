import { createRequire } from 'node:module'
import { act, createElement, type ReactElement, type ReactNode } from 'react'

interface ReactDomRoot {
  render(children: ReactNode): void
  unmount(): void
}

interface ReactDomClient {
  createRoot(container: Element): ReactDomRoot
}

const require = createRequire(import.meta.url)

let cachedReactDom: ReactDomClient | null = null

/**
 * Loads `react-dom/client` from Expo's dependency graph (already pinned to React 19.3.0 in
 * `pnpm-lock.yaml`) so mobile component tests mount real React trees in happy-dom without
 * adding a new package to the mobile bundle.
 */
function reactDomClient(): ReactDomClient {
  if (cachedReactDom === null) {
    const expoRequire = createRequire(require.resolve('expo/package.json'))
    cachedReactDom = expoRequire('react-dom/client') as ReactDomClient
  }
  return cachedReactDom
}

export interface MountedTree {
  readonly container: HTMLDivElement
  rerender(element: ReactElement): Promise<void>
  unmount(): Promise<void>
  flush(turns?: number): Promise<void>
}

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

export async function flushMicrotasks(turns = 6): Promise<void> {
  await act(async () => {
    for (let i = 0; i < turns; i += 1) {
      await Promise.resolve()
      await tick()
    }
  })
}

export async function mountReact(element: ReactElement): Promise<MountedTree> {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = reactDomClient().createRoot(container)
  await act(async () => {
    root.render(element)
  })
  await flushMicrotasks()

  return {
    container,
    rerender: async (next: ReactElement) => {
      await act(async () => {
        root.render(next)
      })
      await flushMicrotasks()
    },
    unmount: async () => {
      await act(async () => {
        root.unmount()
      })
      container.remove()
    },
    flush: flushMicrotasks,
  }
}

export async function press(element: Element): Promise<void> {
  await act(async () => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  await flushMicrotasks()
}

type StyleValue = Record<string, unknown> | null | undefined | false | readonly StyleValue[]

function flattenStyle(style: StyleValue): Record<string, unknown> {
  if (!style) return {}
  if (Array.isArray(style)) {
    return Object.assign({}, ...style.map((part) => flattenStyle(part as StyleValue)))
  }
  return typeof style === 'object' ? (style as Record<string, unknown>) : {}
}

interface RnProps {
  readonly children?: ReactNode
  readonly testID?: string
  readonly accessibilityLabel?: string
  readonly accessibilityRole?: string
  readonly accessibilityState?: {
    readonly selected?: boolean
    readonly disabled?: boolean
    readonly checked?: boolean
    readonly expanded?: boolean
  }
  readonly disabled?: boolean
  readonly onPress?: () => void
  readonly style?: StyleValue | ((state: { pressed: boolean }) => StyleValue)
}

function commonDomProps(props: RnProps): Record<string, unknown> {
  const resolvedStyle =
    typeof props.style === 'function' ? props.style({ pressed: false }) : props.style
  const flat = flattenStyle(resolvedStyle)
  const dom: Record<string, unknown> = {}
  if (props.testID !== undefined) dom['data-testid'] = props.testID
  if (props.accessibilityLabel !== undefined) dom['aria-label'] = props.accessibilityLabel
  if (props.accessibilityRole !== undefined) dom.role = props.accessibilityRole
  if (props.accessibilityState?.selected !== undefined) {
    dom['aria-selected'] = String(props.accessibilityState.selected)
  }
  if (props.accessibilityState?.checked !== undefined) {
    dom['aria-checked'] = String(props.accessibilityState.checked)
  }
  if (props.accessibilityState?.expanded !== undefined) {
    dom['aria-expanded'] = String(props.accessibilityState.expanded)
  }
  if (props.disabled !== undefined) dom.disabled = props.disabled
  if (typeof flat.color === 'string') dom['data-color'] = flat.color
  if (typeof flat.backgroundColor === 'string') dom['data-bg'] = flat.backgroundColor
  if (typeof flat.alignSelf === 'string') dom['data-align-self'] = flat.alignSelf
  return dom
}

/** Lightweight DOM shim for `react-native` so real mobile screens mount in happy-dom. */
export function createReactNativeMock() {
  const View = (props: RnProps) => createElement('div', commonDomProps(props), props.children)
  const ScrollView = (props: RnProps) => createElement('div', commonDomProps(props), props.children)
  const Text = (props: RnProps) => createElement('span', commonDomProps(props), props.children)
  const Pressable = (props: RnProps) =>
    createElement(
      'button',
      {
        type: 'button',
        ...commonDomProps(props),
        onClick: props.disabled ? undefined : props.onPress,
      },
      props.children,
    )
  const Image = (props: RnProps & { readonly source?: unknown }) =>
    createElement('img', {
      ...commonDomProps(props),
      alt: props.accessibilityLabel ?? '',
      ...(typeof props.source === 'string' && props.source !== '' ? { src: props.source } : {}),
    })
  const ActivityIndicator = () => createElement('div', { 'data-testid': 'activity-indicator' })
  const KeyboardAvoidingView = (props: RnProps) =>
    createElement('div', commonDomProps(props), props.children)
  const TextInput = (props: RnProps & { readonly value?: string }) =>
    createElement('input', { ...commonDomProps(props), value: props.value ?? '', readOnly: true })

  return {
    ActivityIndicator,
    Image,
    KeyboardAvoidingView,
    Platform: {
      OS: 'android',
      select: <T,>(spec: { android?: T; default?: T }): T | undefined =>
        spec.android ?? spec.default,
    },
    Pressable,
    ScrollView,
    StyleSheet: {
      absoluteFill: {},
      create: <T extends Record<string, unknown>>(styles: T): T => styles,
      flatten: flattenStyle,
      hairlineWidth: 1,
    },
    Text,
    TextInput,
    View,
    useColorScheme: () => 'light',
  }
}

/** react-native-svg's source does not load in vitest; each part draws as its SVG namesake. */
export function createSvgMock() {
  const part =
    (tag: string) =>
    ({ children, testID, ...props }: { readonly children?: ReactNode; readonly testID?: string }) =>
      createElement(tag, { ...props, 'data-testid': testID }, children)
  return { default: part('svg'), Path: part('path'), Rect: part('rect'), Circle: part('circle') }
}

export function createSafeAreaMock() {
  const SafeAreaView = (props: RnProps & { readonly edges?: readonly string[] }) =>
    createElement(
      'div',
      { ...commonDomProps(props), 'data-edges': (props.edges ?? ['top', 'right', 'bottom', 'left']).join(' ') },
      props.children,
    )
  const SafeAreaProvider = (props: { readonly children?: ReactNode }) =>
    createElement('div', null, props.children)
  const useSafeAreaInsets = () => ({ top: 0, right: 0, bottom: 0, left: 0 })
  return { SafeAreaProvider, SafeAreaView, useSafeAreaInsets }
}
