import Svg, { Circle, Path, Rect } from 'react-native-svg'
import type { TabRoute } from '../navigation'

/**
 * The tab bar's icons: the same Lucide shapes (ISC licence) the web's tab bar draws, from
 * `apps/web/src/icons.tsx`. Without them React Navigation drew its "?" placeholder (device pass, #57).
 */
const SHAPES: Record<TabRoute, readonly Shape[]> = {
  home: [
    { path: 'M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8' },
    { path: 'M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' },
  ],
  cards: [
    { rect: [3, 3, 5, 5] },
    { rect: [16, 3, 5, 5] },
    { rect: [3, 16, 5, 5] },
    { path: 'M21 16h-3a2 2 0 0 0-2 2v3' },
    { path: 'M21 21v.01' },
    { path: 'M12 7v3a2 2 0 0 1-2 2H7' },
    { path: 'M3 12h.01' },
    { path: 'M12 3h.01' },
    { path: 'M12 16v.01' },
    { path: 'M16 12h1' },
    { path: 'M21 12v.01' },
    { path: 'M12 21v-1' },
  ],
  profile: [{ circle: [12, 8, 5] }, { path: 'M20 21a8 8 0 0 0-16 0' }],
}

type Shape =
  | { readonly path: string }
  | { readonly rect: readonly [number, number, number, number] }
  | { readonly circle: readonly [number, number, number] }

export function TabIcon({ route, color, size }: { route: TabRoute; color: string; size: number }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      testID={`tab-icon-${route}`}
    >
      {SHAPES[route].map((shape, index) =>
        'path' in shape ? (
          <Path key={index} d={shape.path} />
        ) : 'rect' in shape ? (
          <Rect
            key={index}
            x={shape.rect[0]}
            y={shape.rect[1]}
            width={shape.rect[2]}
            height={shape.rect[3]}
            rx={1}
          />
        ) : (
          <Circle key={index} cx={shape.circle[0]} cy={shape.circle[1]} r={shape.circle[2]} />
        ),
      )}
    </Svg>
  )
}
