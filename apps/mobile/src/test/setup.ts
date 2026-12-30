import { vi } from 'vitest'
import { createSvgMock } from './rnTestHarness'

// Icons and the year picker's chevron draw with react-native-svg, whose source vitest cannot load.
vi.mock('react-native-svg', () => createSvgMock())
