/** @vitest-environment happy-dom */
import type { ProgresClient } from '@progres/client'
import { guideFieldModules, guideModules } from '@progres/guide-map'
import { createQueryClient, createStudentKeys, moduleHue, type KeyValueStore } from '@progres/hooks'
import { messages } from '@progres/i18n'
import { QueryClientProvider } from '@tanstack/react-query'
import { act, type ReactElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createReactNativeMock,
  createSafeAreaMock,
  mountReact,
  press,
  type MountedTree,
} from '../test/rnTestHarness'
import { identity as testIdentity } from '../test/fixtures'
import { annualReport, ccRow, current, examRow, period, periodReport, text } from './fixtures'

vi.mock('react-native', () => createReactNativeMock())
vi.mock('react-native-safe-area-context', () => createSafeAreaMock())

import { AppServicesContext, type AppServices } from '../appContext'
import { createMobileShell } from '../cache/mobileShell'
import { createMobileYearSelection } from '../cache/yearSelection'
import { createLanguageSwitch, createLocalePreference } from '../i18n/locale'
import { AppealScreen } from './AppealScreen'
import { GradeDetailScreen } from './GradeDetailScreen'
import { NotesScreen } from './NotesScreen'
import { ReleveScreen } from './ReleveScreen'

const STUDENT = '3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a'

const memoryStore = (): KeyValueStore => {
  const entries = new Map<string, unknown>()
  return {
    get: async (key: string) => entries.get(key) ?? null,
    set: async (key: string, value: unknown) => {
      entries.set(key, value)
    },
    remove: async (key: string) => {
      entries.delete(key)
    },
  } as unknown as KeyValueStore
}

function fakeClient(moduleId = 101) {
  const session = testIdentity(STUDENT as ReturnType<typeof testIdentity>['uuid'])
  const appealExamGrade = vi.fn(async () => undefined)
  const client = {
    restore: async () => session,
    session: () => session,
    onSessionEnded: () => () => undefined,
    endSession: async () => undefined,
    getEnrollments: async () => [current],
    getCurrentYear: async () => ({ id: 4, code: current.yearCode }),
    getPeriods: async () => [period(1, 'Semestre 1', 'السداسي 1')],
    getExamGrades: async () => [
      examRow(moduleId, 'Algorithmique', 'الخوارزميات', { score: 9.75, period: text('Semestre 1', 'السداسي 1') }),
    ],
    getCcGrades: async () => [ccRow('Algorithmique', 'الخوارزميات', { score: 12 })],
    listPeriodReports: async () => [periodReport({ average: 12.84 })],
    getAnnualReport: async () => annualReport({ average: 12.31 }),
    appealExamGrade,
    appealAssessmentGrade: vi.fn(async () => undefined),
  }
  return { client: client as unknown as ProgresClient, raw: client, appealExamGrade }
}

function servicesFor(client: ProgresClient): AppServices {
  const store = memoryStore()
  const queryClient = createQueryClient()
  const shell = createMobileShell({ client, store, queryClient, onStatus: () => undefined })
  const language = createLanguageSwitch({ preference: createLocalePreference(store), initial: 'fr' })
  return {
    client,
    queryClient,
    shell,
    store,
    yearSelection: createMobileYearSelection(store),
    language,
    status: 'signedIn',
  }
}

const mounted: MountedTree[] = []

async function mount(services: AppServices, screen: ReactElement): Promise<MountedTree> {
  const tree = await mountReact(
    <AppServicesContext.Provider value={services}>
      <QueryClientProvider client={services.queryClient}>{screen}</QueryClientProvider>
    </AppServicesContext.Provider>,
  )
  mounted.push(tree)
  await tree.flush()
  return tree
}

const buttonNamed = (tree: MountedTree, name: string): HTMLButtonElement | undefined =>
  [...tree.container.querySelectorAll('button')].find((button) => button.textContent === name)

afterEach(async () => {
  while (mounted.length > 0) await mounted.pop()?.unmount()
})

describe('phone Notes, grade detail, appeal and Relevé', () => {
  it('puts the semester average on the field and words every mark', async () => {
    const { client } = fakeClient()
    const open = vi.fn()
    const tree = await mount(servicesFor(client), <NotesScreen client={client} locale="fr" onOpenModule={open} />)

    const shown = tree.container.textContent ?? ''
    expect(shown).toContain(messages.fr.notes.average)
    expect(shown).toContain('12,84')
    expect(shown).toContain('9,75')
    expect(shown).toContain(messages.fr.grades.fail)
    expect(shown).toContain(messages.fr.grades.pass)
    const link = tree.container.querySelector('[role="link"]')
    expect(link?.textContent).toBe(messages.fr.notes.open)
    await press(link!)
    expect(open).toHaveBeenCalledWith('101')
    // Exam and continuous-assessment marks sit on the module's one row, as on the web: no tabs.
    expect(tree.container.querySelectorAll('[role="tab"]')).toHaveLength(0)
    expect(shown).toContain('12 / 20')
    expect(tree.container.querySelectorAll('[role="link"]')).toHaveLength(1)
  })

  it('marks each module row, and the module\'s fiche, with the module\'s colour', async () => {
    const { client } = fakeClient()
    const colour =
      guideModules.light[
        `module-${moduleHue(text('Algorithmique', 'الخوارزميات'))}` as keyof typeof guideModules.light
      ]
    const notes = await mount(servicesFor(client), <NotesScreen client={client} locale="fr" onOpenModule={() => undefined} />)
    expect(notes.container.querySelector('[data-testid="module-dot"]')?.getAttribute('data-bg')).toBe(colour)

    // The fiche's title sits on the land field, so its dot takes the field's hue.
    const fiche = await mount(
      servicesFor(client),
      <GradeDetailScreen client={client} locale="fr" moduleId="101" onFileAppeal={() => undefined} onBack={() => undefined} />,
    )
    const hue = moduleHue(text('Algorithmique', 'الخوارزميات'))
    expect(fiche.container.querySelector('[data-testid="module-dot"]')?.getAttribute('data-bg')).toBe(
      guideFieldModules.light[`module-${hue}` as keyof typeof guideFieldModules.light],
    )
  })

  it('keeps the marks when the bilan read fails', async () => {
    const { client, raw } = fakeClient()
    raw.listPeriodReports = async () => {
      throw new Error('500')
    }
    const tree = await mount(servicesFor(client), <NotesScreen client={client} locale="fr" onOpenModule={() => undefined} />)

    expect(tree.container.textContent).toContain('9,75')
    expect(tree.container.textContent).not.toContain(messages.fr.notes.average)
  })

  it('draws the skeleton while the year is still being read, not an empty screen', async () => {
    const { client, raw } = fakeClient()
    raw.getEnrollments = () => new Promise(() => {})
    const tree = await mount(servicesFor(client), <NotesScreen client={client} locale="fr" onOpenModule={() => undefined} />)

    expect(tree.container.querySelector(`[aria-label="${messages.fr.state.loading}"]`)).not.toBeNull()
    expect(tree.container.textContent).not.toContain(messages.fr.notes.empty)
  })

  it('keeps the held marks, dated, when a read of them fails again', async () => {
    const { client, raw } = fakeClient()
    const services = servicesFor(client)
    const keys = createStudentKeys(STUDENT as Parameters<typeof createStudentKeys>[0])
    const scope = { diaId: current.id, yearCode: current.yearCode }
    const held = { updatedAt: Date.UTC(2026, 0, 1) }
    services.queryClient.setQueryData(keys.examGrades(scope), await raw.getExamGrades(), held)
    services.queryClient.setQueryData(keys.ccGrades(scope), await raw.getCcGrades(), held)
    const offline = async () => {
      throw new TypeError('Network request failed')
    }
    raw.getExamGrades = offline
    raw.getCcGrades = offline
    const tree = await mount(services, <NotesScreen client={client} locale="fr" onOpenModule={() => undefined} />)
    // A read is retried once before it counts as failed.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1500))
    })

    expect(tree.container.textContent).toContain('9,75')
    expect(tree.container.querySelector('[role="alert"]')).not.toBeNull()
    expect(tree.container.textContent).not.toContain(messages.fr.notes.offlineDetail)
  })

  it('words both marks of a module on its fiche', async () => {
    const { client } = fakeClient()
    const tree = await mount(
      servicesFor(client),
      <GradeDetailScreen client={client} locale="fr" moduleId="101" onFileAppeal={() => undefined} onBack={() => undefined} />,
    )

    const shown = tree.container.textContent ?? ''
    expect(shown).toContain('9,75')
    expect(shown).toContain(messages.fr.grades.fail)
    expect(shown).toContain('12')
    expect(shown).toContain(messages.fr.grades.pass)
  })

  it('sends the appeal once, and offers no second send on the same screen or a new one', async () => {
    // A module id of its own: the "appeal sent" marker outlives a screen.
    const { client, appealExamGrade } = fakeClient(777)
    const services = servicesFor(client)
    const screen = <AppealScreen client={client} locale="fr" moduleId="777" onBack={() => undefined} />
    const tree = await mount(services, screen)
    const copy = messages.fr.gradeDetail

    await press(buttonNamed(tree, copy.reasons.markingError)!)
    await press(buttonNamed(tree, copy.appealAction)!)
    await press(buttonNamed(tree, copy.confirmAction)!)

    expect(appealExamGrade).toHaveBeenCalledTimes(1)
    const sent = (view: MountedTree) => {
      expect(view.container.textContent).toContain(messages.fr.appealWrite.sent)
      expect(buttonNamed(view, copy.confirmAction)).toBeUndefined()
      expect(buttonNamed(view, copy.appealAction)).toBeUndefined()
    }
    sent(tree)
    sent(await mount(services, screen))
    expect(appealExamGrade).toHaveBeenCalledTimes(1)
  })

  it('draws the transcript skeleton while the year is still being read', async () => {
    const { client, raw } = fakeClient()
    raw.getEnrollments = () => new Promise(() => {})
    const tree = await mount(servicesFor(client), <ReleveScreen client={client} locale="fr" />)

    expect(tree.container.querySelector('[role="progressbar"]')).not.toBeNull()
    expect(tree.container.querySelector('[data-testid^="screen:loading"]')).not.toBeNull()
  })

  it('keeps a held transcript, dated, when the phone goes offline', async () => {
    const { client, raw } = fakeClient()
    const services = servicesFor(client)
    const keys = createStudentKeys(STUDENT as Parameters<typeof createStudentKeys>[0])
    const scope = { diaId: current.id, yearCode: current.yearCode }
    const held = { updatedAt: Date.UTC(2026, 0, 1) }
    services.queryClient.setQueryData(keys.enrollments(), [current], held)
    services.queryClient.setQueryData(keys.currentYear(), { id: 4, code: current.yearCode }, held)
    services.queryClient.setQueryData(keys.bilan(scope), await raw.listPeriodReports(), held)
    services.queryClient.setQueryData(keys.annualReport(scope), await raw.getAnnualReport(), held)
    const offline = async () => {
      throw new TypeError('Network request failed')
    }
    raw.getEnrollments = offline
    raw.getCurrentYear = offline
    raw.listPeriodReports = offline
    raw.getAnnualReport = offline
    const tree = await mount(services, <ReleveScreen client={client} locale="fr" />)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1500))
    })

    expect(tree.container.querySelector('[data-testid^="screen:cached"]')).not.toBeNull()
    expect(tree.container.textContent).toContain('12,31')
    expect(tree.container.querySelector('[role="alert"]')).not.toBeNull()
  })

  it('puts the annual average on the field of the transcript with its word', async () => {
    const { client } = fakeClient()
    const tree = await mount(servicesFor(client), <ReleveScreen client={client} locale="fr" />)

    const shown = tree.container.textContent ?? ''
    expect(shown).toContain('12,31')
    expect(shown).toContain('12,84')
    expect(shown).not.toContain('12.31')
    expect(shown).not.toContain('12.84')
    expect(shown).toContain(messages.fr.grades.pass)
    expect(tree.container.querySelector('[role="header"]')?.textContent).toBe(messages.fr.releve.title)
    expect(tree.container.querySelector(`[data-testid="section:${messages.fr.releve.annual}"]`)).not.toBeNull()
    expect(tree.container.querySelector(`[data-testid="section:${messages.fr.releve.periods}"]`)).not.toBeNull()
  })
})
