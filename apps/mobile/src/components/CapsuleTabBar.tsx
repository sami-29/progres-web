import { guideType } from '@progres/guide-map'
import { Pressable, View } from 'react-native'
import type { TabRoute } from '../navigation'
import { radius, space, themedStyles } from '../theme'
import { TabIcon } from './TabIcon'
import { Text } from './Text'

export interface CapsuleTab {
  readonly key: string
  readonly name: TabRoute
  readonly title: string
}

export interface CapsuleTabBarProps {
  readonly tabs: readonly CapsuleTab[]
  /** The index of the open tab. */
  readonly focused: number
  readonly onPress: (index: number) => void
  /** The device's bottom safe area, so the bar floats above the home indicator. */
  readonly bottomInset: number
}

/** The web's phone bar (`.masthead nav` under 670px): 20px icons over 12px labels. */
const ICON = 20

/**
 * The floating capsule bar the web draws on a phone: an ink capsule inset from the screen's
 * edges, one equal cell per destination, the open one a land capsule in on-bright ink and the
 * rest in on-bar ink. The ground shows around it, so it floats with no shadow standing in for
 * depth.
 */
export function CapsuleTabBar({ tabs, focused, onPress, bottomInset }: CapsuleTabBarProps) {
  const styles = useStyles()
  return (
    <View style={[styles.frame, { paddingBottom: space.sm + bottomInset }]}>
      <View accessibilityRole="tablist" style={styles.bar}>
        {tabs.map((tab, index) => {
          const open = index === focused
          return (
            <Pressable
              key={tab.key}
              accessibilityRole="tab"
              accessibilityLabel={tab.title}
              accessibilityState={{ selected: open }}
              onPress={() => onPress(index)}
              style={[styles.tab, open ? styles.open : null]}
            >
              <TabIcon route={tab.name} color={open ? styles.openInk.color : styles.ink.color} size={ICON} />
              <Text numberOfLines={1} style={[styles.label, open ? styles.openInk : styles.ink]}>
                {tab.title}
              </Text>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

const useStyles = themedStyles((colours) => ({
  frame: {
    backgroundColor: colours.ground,
    paddingHorizontal: space.sm,
  },
  bar: {
    backgroundColor: colours.bar,
    borderRadius: radius.capsule,
    flexDirection: 'row',
    gap: 2,
    minHeight: 64,
    padding: 6,
  },
  tab: {
    alignItems: 'center',
    borderRadius: radius.capsule,
    flex: 1,
    gap: 2,
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: 2,
    paddingVertical: 4,
  },
  open: { backgroundColor: colours['land-bright'] },
  label: {
    fontSize: guideType.tab.size,
    fontWeight: `${guideType.tab.weight}`,
    lineHeight: Math.ceil(guideType.tab.size * 1.15),
    textAlign: 'center',
  },
  ink: { color: colours['on-bar'] },
  openInk: { color: colours['on-bright'] },
}))
