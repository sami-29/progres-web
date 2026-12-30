/**
 * Test support for suites that call a component as a plain function and read the element tree
 * it returns: a hook cursor that stands in for React's state, a `react-native` mock whose
 * components are plain strings, and walkers over the elements and their styles. The DOM-backed
 * harness in `rnTestHarness.ts` is for suites that mount real trees instead.
 */

export interface ElementNode {
  readonly type: unknown
  readonly props?: Record<string, unknown>
}

/** One hook cursor per test file: render, press, then render again to read the next state. */
export const hookCursor = {
  states: [] as unknown[],
  cursor: 0,
  contexts: new Map<unknown, unknown>(),
  effects: [] as Array<() => void | (() => void)>,
  reset() {
    this.states = []
    this.cursor = 0
    this.effects = []
  },
  beginRender() {
    this.cursor = 0
    this.effects = []
  },
}

/** The `react` module with its hooks answered from `hookCursor`; effects are collected, not run. */
export function mockReactHooks(actual: typeof import('react')): typeof import('react') {
  return {
    ...actual,
    useState: <T>(initial: T | (() => T)) => {
      const index = hookCursor.cursor++
      if (!(index in hookCursor.states)) {
        hookCursor.states[index] = typeof initial === 'function' ? (initial as () => T)() : initial
      }
      const setState = (next: T | ((prev: T) => T)) => {
        const now = hookCursor.states[index] as T
        hookCursor.states[index] =
          typeof next === 'function' ? (next as (prev: T) => T)(now) : next
      }
      return [hookCursor.states[index] as T, setState] as const
    },
    useMemo: <T>(factory: () => T) => factory(),
    useCallback: <T>(fn: T) => fn,
    useEffect: (effect: () => void | (() => void)) => {
      hookCursor.effects.push(effect)
    },
    useContext: <T>(context: { _currentValue?: T }) =>
      (hookCursor.contexts.has(context)
        ? hookCursor.contexts.get(context)
        : context._currentValue) as T,
  } as unknown as typeof import('react')
}

/** `react-native` whose components are their own names, so an element's `type` reads as one. */
export function createNativeNameMock() {
  const absoluteFillObject = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 } as const
  return {
    Image: 'Image',
    Pressable: 'Pressable',
    ScrollView: 'ScrollView',
    Text: 'Text',
    View: 'View',
    Platform: { OS: 'android' },
    StyleSheet: {
      absoluteFill: absoluteFillObject,
      absoluteFillObject,
      create: <T>(styles: T): T => styles,
      flatten: flattenStyle,
    },
    useColorScheme: () => 'light',
  }
}

export const isElement = (value: unknown): value is ElementNode =>
  typeof value === 'object' && value !== null && 'type' in value

/**
 * Every element under `node`, depth first. With `renderComponents`, plain function components
 * render in place (a `memo` part stays an element so its props can be read).
 */
export const collectElements = (
  node: unknown,
  options: { readonly renderComponents?: boolean } = {},
  out: ElementNode[] = [],
): ElementNode[] => {
  if (Array.isArray(node)) {
    for (const child of node) collectElements(child, options, out)
    return out
  }
  if (!isElement(node)) return out
  if (options.renderComponents === true && typeof node.type === 'function') {
    return collectElements((node.type as (props: unknown) => unknown)(node.props ?? {}), options, out)
  }
  out.push(node)
  if (node.props && 'children' in node.props) collectElements(node.props.children, options, out)
  return out
}

export const flattenStyle = (style: unknown): Record<string, unknown> => {
  if (Array.isArray(style)) return Object.assign({}, ...style.map(flattenStyle))
  if (typeof style === 'object' && style !== null) return { ...(style as Record<string, unknown>) }
  return {}
}

export const textOf = (node: unknown): string => {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isElement(node)) return textOf(node.props?.children)
  return ''
}
