/** @vitest-environment happy-dom */
import type { ProgresClient } from '@progres/client'
import { createQueryClient } from '@progres/hooks'
import { messages } from '@progres/i18n'
import { QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createReactNativeMock, createSafeAreaMock, mountReact, type MountedTree } from '../test/rnTestHarness'
import {
  PHOTO,
  UUID,
  academicYear,
  announcement,
  current,
  identity,
  memoryStore,
  student,
} from '../test/fixtures'

vi.mock('react-native', () => createReactNativeMock())
vi.mock('react-native-safe-area-context', () => createSafeAreaMock())

import { AppServicesContext, NavigationContext, type AppServices } from '../appContext'
import { createMobileShell } from '../cache/mobileShell'
import { createMobileYearSelection } from '../cache/yearSelection'
import { createLanguageSwitch, createLocalePreference } from '../i18n/locale'
import { HomeScreen } from './HomeScreen'

/** One identity object: the session snapshot must be stable between reads. */
const live = identity(UUID)

const clientWith = (announcements: readonly unknown[]): ProgresClient =>
  ({
    restore: async () => live,
    session: () => live,
    onSessionEnded: () => () => undefined,
    endSession: async () => undefined,
    getStudent: async () => student,
    getStudentPhoto: async () => PHOTO,
    getEnrollments: async () => [current],
    getCurrentYear: async () => academicYear(),
    listAnnouncements: async () => announcements,
    getTimetable: async () => [],
    getExamSchedule: async () => [],
    listPeriodReports: async () => [],
  }) as unknown as ProgresClient

const servicesFor = (client: ProgresClient): AppServices => {
  const store = memoryStore()
  const queryClient = createQueryClient()
  return {
    client,
    queryClient,
    shell: createMobileShell({ client, store, queryClient, onStatus: () => undefined }),
    store,
    yearSelection: createMobileYearSelection(store),
    language: createLanguageSwitch({ preference: createLocalePreference(store), initial: 'fr' }),
    status: 'signedIn',
  }
}

const mounted: MountedTree[] = []

afterEach(async () => {
  while (mounted.length > 0) await mounted.pop()?.unmount()
})

async function mountHome(client: ProgresClient): Promise<MountedTree> {
  const services = servicesFor(client)
  const tree = await mountReact(
    <AppServicesContext.Provider value={services}>
      <QueryClientProvider client={services.queryClient}>
        <NavigationContext.Provider value={{ open: () => undefined }}>
          <HomeScreen />
        </NavigationContext.Provider>
      </QueryClientProvider>
    </AppServicesContext.Provider>,
  )
  mounted.push(tree)
  await tree.flush(12)
  return tree
}

const copy = messages.fr

describe('phone Accueil', () => {
  it('leaves the student card to Cartes', async () => {
    const tree = await mountHome(clientWith([announcement]))

    expect(tree.container.textContent).toContain('BEN ALI AMINA')
    expect(tree.container.querySelector('[data-testid="print-card:student"]')).toBeNull()
  })

  it('sets the Cartes shortcut like the other shortcuts, not in sun', async () => {
    const tree = await mountHome(clientWith([]))

    const toolbar = tree.container.querySelector('[role="toolbar"]') as Element
    const shortcuts = [...toolbar.querySelectorAll('button:not([disabled])')]
    const cards = shortcuts.find((button) => button.textContent === copy.destinations.cards)
    const others = shortcuts.filter((button) => button !== cards)

    expect(cards).toBeDefined()
    expect(others.length).toBeGreaterThan(0)
    // The Meaning Rule keeps sun (#f5e211) for the account and the language.
    expect(cards?.getAttribute('data-bg')).not.toBe('#f5e211')
    for (const other of others) expect(cards?.getAttribute('data-bg')).toBe(other.getAttribute('data-bg'))
  })

  it('hides the announcements, heading included, when there are none', async () => {
    const tree = await mountHome(clientWith([]))

    expect(tree.container.textContent).toContain('BEN ALI AMINA')
    expect(tree.container.textContent).not.toContain(copy.accueil.announcements.title)
    expect(tree.container.textContent).not.toContain(copy.accueil.announcements.empty)
  })

  it('shows the announcements under their heading when there are some', async () => {
    const tree = await mountHome(clientWith([announcement]))

    expect(tree.container.textContent).toContain(copy.accueil.announcements.title)
    expect(tree.container.textContent).toContain('Rentrée universitaire')
  })

  it('lists the services, each named by its screen’s own title', async () => {
    const tree = await mountHome(clientWith([]))
    const text = tree.container.textContent ?? ''

    for (const title of [
      copy.examSchedule.title,
      copy.releve.title,
      copy.situation.title,
      copy.discharge.title,
      copy.enrollments.title,
      copy.transport.title,
      copy.hebergement.title,
    ]) {
      expect(text).toContain(title)
    }
  })
})
