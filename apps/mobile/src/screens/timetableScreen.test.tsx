/** @vitest-environment happy-dom */
import type { ProgresClient, TimetableSession } from '@progres/client'
import { guideModules } from '@progres/guide-map'
import { createQueryClient, moduleHue, type KeyValueStore } from '@progres/hooks'
import { messages } from '@progres/i18n'
import { QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createReactNativeMock, createSafeAreaMock, mountReact, press, type MountedTree } from '../test/rnTestHarness'
import { UUID, academicYear, current, identity, memoryStore } from '../test/fixtures'

vi.mock('react-native', () => createReactNativeMock())
vi.mock('react-native-safe-area-context', () => createSafeAreaMock())

import { AppServicesContext, NavigationContext, type AppServices } from '../appContext'
import { createMobileShell } from '../cache/mobileShell'
import { createMobileYearSelection } from '../cache/yearSelection'
import { createLanguageSwitch, createLocalePreference } from '../i18n/locale'
import { TimetableScreen } from './TimetableScreen'

const session: TimetableSession = {
  id: 1,
  day: 1,
  startsAt: '08:30',
  endsAt: '10:00',
  room: 'Salle 1',
  module: { fr: 'Réseaux', ar: 'الشبكات' },
  period: { fr: 'Semestre 1', ar: 'السداسي 1' },
}

/** One identity object: the session snapshot must be stable between reads. */
const live = identity(UUID)

const clientWith = (sessions: readonly TimetableSession[]): ProgresClient =>
  ({
    restore: async () => live,
    session: () => live,
    onSessionEnded: () => () => undefined,
    endSession: async () => undefined,
    getEnrollments: async () => [current],
    getCurrentYear: async () => academicYear(),
    getTimetable: async () => sessions,
  }) as unknown as ProgresClient

const mounted: MountedTree[] = []
afterEach(async () => {
  while (mounted.length > 0) await mounted.pop()?.unmount()
})

async function mountTimetable(client: ProgresClient): Promise<MountedTree> {
  // The phone's store answers asynchronously, as SQLite does.
  const memory = memoryStore()
  const store: KeyValueStore = {
    getItem: async (key) => memory.getItem(key),
    setItem: async (key, value) => memory.setItem(key, value),
    removeItem: async (key) => memory.removeItem(key),
  }
  const queryClient = createQueryClient()
  const services: AppServices = {
    client,
    queryClient,
    shell: createMobileShell({ client, store, queryClient, onStatus: () => undefined }),
    store,
    yearSelection: createMobileYearSelection(store),
    language: createLanguageSwitch({ preference: createLocalePreference(store), initial: 'fr' }),
    status: 'signedIn',
  }
  const tree = await mountReact(
    <AppServicesContext.Provider value={services}>
      <QueryClientProvider client={queryClient}>
        <NavigationContext.Provider value={{ open: () => undefined }}>
          <TimetableScreen client={client} locale="fr" />
        </NavigationContext.Provider>
      </QueryClientProvider>
    </AppServicesContext.Provider>,
  )
  mounted.push(tree)
  await tree.flush(12)
  return tree
}

const copy = messages.fr.timetable

describe('phone Emploi du temps', () => {
  it('says once that no timetable is posted, with no view tabs and no weekday strip', async () => {
    const tree = await mountTimetable(clientWith([]))
    const text = tree.container.textContent ?? ''

    expect(text.split(copy.empty)).toHaveLength(2)
    expect(tree.container.querySelector('[role="tablist"]')).toBeNull()
    expect(text).not.toContain(copy.viewDay)
    expect(text).not.toContain(copy.noSession)
    expect(text).not.toContain(copy.weekFinished)
  })

  it('keeps "No class" for a free day in a real timetable', async () => {
    const tree = await mountTimetable(clientWith([session]))

    expect(tree.container.querySelectorAll('[role="tablist"]').length).toBeGreaterThan(0)
    expect(tree.container.textContent).not.toContain(copy.empty)
  })

  it('marks each class with its module\'s colour, as the web does', async () => {
    const tree = await mountTimetable(clientWith([session]))

    const dots = [...tree.container.querySelectorAll('[data-testid="module-dot"]')]
    expect(dots.length).toBeGreaterThan(0)
    expect(dots[0]?.getAttribute('data-bg')).toBe(
      guideModules.light[`module-${moduleHue(session.module)}` as keyof typeof guideModules.light],
    )
  })

  it('says "Salle" before a bare room code, and never twice', async () => {
    const bare = { ...session, id: 2, day: 2, room: 'B12' }
    const tree = await mountTimetable(clientWith([session, bare]))
    await press(tree.container.querySelectorAll('[role="tab"]')[1]!)
    const rooms = [...tree.container.querySelectorAll('[data-testid="session-room"]')].map(
      // The code keeps its own direction inside an isolate; the words are what is read.
      (room) => room.textContent?.replace(/[\u2066-\u2069]/gu, ''),
    )

    expect(rooms).toEqual(['Salle 1', 'Salle B12'])
  })
})
