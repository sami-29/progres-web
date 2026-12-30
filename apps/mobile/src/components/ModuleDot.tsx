import { guideFieldModules, guideModules } from '@progres/guide-map'
import { View } from 'react-native'
import { useGuideColours, useGuideMode } from '../theme'

type HueToken = keyof (typeof guideModules)['light']

/**
 * The module colour key's mark, the web's `ModuleDot`: a 10px dot before a module's name, in the
 * hue `moduleHue` picks. It is decorative, since the name beside it carries the meaning, and a
 * module with no name has none. On the land field it takes the field's darker hues; on a coral
 * exam row it carries a 1px on-bright ring.
 */
export function ModuleDot({
  hue,
  onField = false,
  ringed = false,
}: {
  readonly hue: number | null
  readonly onField?: boolean
  readonly ringed?: boolean
}) {
  const mode = useGuideMode()
  const colours = useGuideColours()
  if (hue === null) return null
  const palette = onField ? guideFieldModules[mode] : guideModules[mode]
  const colour = palette[`module-${hue}` as HueToken]
  return (
    <View
      testID="module-dot"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: DOT,
        height: DOT,
        borderRadius: DOT / 2,
        backgroundColor: colour,
        ...(ringed ? { borderWidth: 1, borderColor: colours['on-bright'] } : {}),
      }}
    />
  )
}

const DOT = 10
