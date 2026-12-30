/** @vitest-environment happy-dom */
import { describe, expect, it, vi } from 'vitest'
import { TAB_ROUTES } from '../navigation'
import { mountReact } from '../test/rnTestHarness'
import { TabIcon } from './TabIcon'

describe('the tab bar icons', () => {
  it('draws a shape for every tab, in the colour and size the tab bar asks for', async () => {
    for (const route of TAB_ROUTES) {
      const tree = await mountReact(<TabIcon route={route} color="#123456" size={22} />)
      const svg = tree.container.querySelector(`[data-testid="tab-icon-${route}"]`)
      expect(svg, route).not.toBeNull()
      expect(svg?.getAttribute('stroke'), route).toBe('#123456')
      expect(svg?.getAttribute('width'), route).toBe('22')
      expect(svg?.querySelectorAll('path, rect, circle').length, route).toBeGreaterThan(0)
      await tree.unmount()
    }
  })
})
