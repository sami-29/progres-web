import { guideType } from '@progres/guide-map'
import {
  Children,
  createContext,
  useContext,
  type ComponentProps,
  type ReactNode,
} from 'react'
import {
  StyleSheet,
  Text as NativeText,
  TextInput as NativeTextInput,
  type TextStyle,
} from 'react-native'
import { splitScriptRuns } from '../scriptRuns'
import { guideFontFamily, type GuideFontWeight } from '../theme'

export const GuideFontsAvailable = createContext(true)

/**
 * Android clips a Text to its line box, and Alexandria's deepest Arabic descenders (ي, ج) reach
 * 0.57em below the baseline, so the shared 1.2 display leading cut the bottom off an Arabic name
 * (device pass, #57). The web's line boxes overflow instead, so only the phone needs more.
 */
const ARABIC_DISPLAY_LEADING = 1.45

function containsArabic(text: ReactNode): boolean {
  if (typeof text === 'string') return /\p{Script=Arabic}/u.test(text)
  return Array.isArray(text) && text.some(containsArabic)
}

function fontWeight(weight: TextStyle['fontWeight']): GuideFontWeight {
  const numeric = weight === 'bold' ? 700 : Number(weight)
  if (numeric >= 800) return 800
  if (numeric >= 700) return 700
  if (numeric >= 600) return 600
  return guideType.body.weight
}

function guideFontStyle(
  content: ReactNode,
  style?: TextStyle | null,
  adjustLeading = false,
): TextStyle {
  const arabic = containsArabic(content)
  const weight = fontWeight(style?.fontWeight)
  const size = style?.fontSize
  const leading =
    size !== undefined && size >= guideType.blockTitle.size.min
      ? ARABIC_DISPLAY_LEADING
      : guideType.arabic.bodyLineHeight
  return {
    // Static faces give older Android versions every weight in the Guide Map type scale.
    ...(style?.fontFamily === undefined
      ? {
          fontFamily: guideFontFamily(arabic ? 'arabic' : 'latin', weight),
          fontWeight: `${weight}` as const,
        }
      : {}),
    ...(arabic ? { letterSpacing: guideType.arabic.tracking } : {}),
    ...(arabic && adjustLeading && size !== undefined
      ? { lineHeight: Math.max(style?.lineHeight ?? 0, Math.ceil(size * leading)) }
      : {}),
  }
}

/**
 * The bundled Alexandria faces hold Arabic letters only, so digits and Latin words in an Arabic
 * string would fall back to the system font. The web's font stack puts Bricolage Grotesque first
 * and lets Alexandria catch the Arabic glyphs; here the Latin and digit runs get their own nested
 * Text in Bricolage. A string in a single script stays one run, and nested elements pass through.
 */
function withLatinRuns(content: ReactNode, latinStyle: TextStyle): ReactNode {
  if (!containsArabic(content)) return content
  const parts: ReactNode[] = []
  let text = ''
  const flush = () => {
    const runs = splitScriptRuns(text)
    text = ''
    if (!runs.some((run) => run.script === 'latin')) {
      if (runs.length > 0) parts.push(runs.map((run) => run.text).join(''))
      return
    }
    for (const run of runs) {
      parts.push(
        run.script === 'latin' ? (
          <NativeText key={parts.length} style={latinStyle}>
            {run.text}
          </NativeText>
        ) : (
          run.text
        ),
      )
    }
  }
  for (const child of Children.toArray(content)) {
    if (typeof child === 'string' || typeof child === 'number') {
      text += child
    } else {
      flush()
      parts.push(child)
    }
  }
  flush()
  return parts.length === 0 || parts.every((part) => typeof part === 'string') ? content : parts
}

export function Text({ children, style, ...props }: ComponentProps<typeof NativeText>) {
  const fontsAvailable = useContext(GuideFontsAvailable)
  const flat = StyleSheet.flatten(style)
  const font = fontsAvailable
    ? guideFontStyle(children, flat, props.allowFontScaling !== false)
    : undefined
  const weight = fontWeight(flat?.fontWeight)
  const content =
    fontsAvailable && flat?.fontFamily === undefined
      ? withLatinRuns(children, {
          fontFamily: guideFontFamily('latin', weight),
          fontWeight: `${weight}`,
        })
      : children

  return (
    <NativeText {...props} style={[style, font]}>
      {content}
    </NativeText>
  )
}

export function TextInput({ style, ...props }: ComponentProps<typeof NativeTextInput>) {
  const fontsAvailable = useContext(GuideFontsAvailable)
  const content = props.value || props.defaultValue || props.placeholder
  const font = fontsAvailable ? guideFontStyle(content, StyleSheet.flatten(style)) : undefined

  return <NativeTextInput {...props} style={[style, font]} />
}
