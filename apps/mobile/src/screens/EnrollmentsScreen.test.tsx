/** @vitest-environment happy-dom */
import { createQueryClient } from '@progres/hooks'
import type { ProgresClient } from '@progres/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createReactNativeMock,
  createSafeAreaMock,
  mountReact,
  press,
  type MountedTree,
} from '../test/rnTestHarness'
import { CURRENT, UUID, identity, memoryStore } from '../test/fixtures'

vi.mock('react-native', () => createReactNativeMock())
vi.mock('react-native-safe-area-context', () => createSafeAreaMock())
vi.mock('./enrollments', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./enrollments')>()),
  loadEnrollments: vi.fn(),
}))

import { AppServicesContext, type AppServices } from '../appContext'
import { createMobileYearSelection } from '../cache/yearSelection'
import { createLanguageSwitch, createLocalePreference } from '../i18n/locale'
import { EnrollmentsScreen } from './EnrollmentsScreen'
import {
  initialEnrollments,
  loadEnrollments,
  type EnrollmentRow,
  type EnrollmentsModel,
} from './enrollments'

const PREVIOUS = '2025-2026'

const row = (id: number, yearCode: string): EnrollmentRow => ({
  id,
  yearCode,
  field: `Filière ${id}`,
  current: yearCode === CURRENT,
  selected: yearCode === CURRENT,
  groups: [],
  selection: { uuid: UUID, diaId: id, yearCode },
})

const readyModel: EnrollmentsModel = {
  ...initialEnrollments('fr'),
  state: 'ready',
  rows: [row(11, PREVIOUS), row(12, CURRENT)],
  yearOptions: [
    { diaId: 12, yearCode: CURRENT, label: 'Filière 12' },
    { diaId: 11, yearCode: PREVIOUS, label: 'Filière 11' },
  ],
  currentYearCode: CURRENT,
  selected: { uuid: UUID, diaId: 12, yearCode: CURRENT },
  canSelect: true,
}

const titled = (title: string): EnrollmentsModel => ({
  ...initialEnrollments('fr'),
  state: 'empty',
  title,
  empty: title,
})

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

function services(): AppServices {
  const store = memoryStore()
  return {
    client: { session: () => identity(UUID) } as unknown as ProgresClient,
    queryClient: createQueryClient(),
    shell: {} as AppServices['shell'],
    store,
    yearSelection: createMobileYearSelection(store),
    language: createLanguageSwitch({ preference: createLocalePreference(store), initial: 'fr' }),
    status: 'signedIn',
  }
}

const mounted: MountedTree[] = []
const load = vi.mocked(loadEnrollments)

afterEach(async () => {
  load.mockReset()
  while (mounted.length > 0) await mounted.pop()?.unmount()
})

describe('Mes inscriptions reload path', () => {
  it('loads once for a year change, not once from the subscription and once from the choice', async () => {
    load.mockResolvedValue(readyModel)
    const tree = await mountReact(
      <AppServicesContext.Provider value={services()}>
        <EnrollmentsScreen />
      </AppServicesContext.Provider>,
    )
    mounted.push(tree)
    expect(load).toHaveBeenCalledTimes(1)

    await press(tree.container.querySelector('[data-testid="year-picker"]')!)
    const button = [...tree.container.querySelectorAll('[data-testid^="year-picker:"]')].find((entry) =>
      entry.textContent?.includes(PREVIOUS),
    )
    await press(button!)

    expect(load).toHaveBeenCalledTimes(2)
  })

  it('keeps the newer load when an older one finishes after it', async () => {
    const pending = [deferred<EnrollmentsModel>(), deferred<EnrollmentsModel>()]
    load.mockImplementation(() => pending[load.mock.calls.length - 1]!.promise)
    const app = services()
    const tree = await mountReact(
      <AppServicesContext.Provider value={app}>
        <EnrollmentsScreen />
      </AppServicesContext.Provider>,
    )
    mounted.push(tree)

    await app.yearSelection!.choose({ uuid: UUID, diaId: 11, yearCode: PREVIOUS })
    await tree.flush()
    expect(load).toHaveBeenCalledTimes(2)

    pending[1]!.resolve(titled('newer'))
    await tree.flush()
    pending[0]!.resolve(titled('older'))
    await tree.flush()

    expect(tree.container.textContent).toContain('newer')
    expect(tree.container.textContent).not.toContain('older')
  })
})
