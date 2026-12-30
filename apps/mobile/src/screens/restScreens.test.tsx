/** @vitest-environment happy-dom */
import { UpstreamError, type Accommodation, type Discharge, type ProgresClient, type TransportRequest } from '@progres/client'
import { createQueryClient } from '@progres/hooks'
import { guideColours } from '@progres/guide-map'
import { interpolate, messages, type Locale } from '@progres/i18n'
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
import {
  CURRENT,
  UUID,
  academicYear,
  current,
  group,
  identity,
  memoryStore,
  previous,
  student,
} from '../test/fixtures'

const appearance = vi.hoisted(() => ({ mode: 'light' as 'light' | 'dark' }))
vi.mock('react-native', () => ({
  ...createReactNativeMock(),
  useColorScheme: () => appearance.mode,
}))
vi.mock('react-native-safe-area-context', () => createSafeAreaMock())

import { AppServicesContext, NavigationContext, type AppServices } from '../appContext'
import { createMobileShell } from '../cache/mobileShell'
import { createMobileYearSelection } from '../cache/yearSelection'
import { createLanguageSwitch, createLocalePreference } from '../i18n/locale'
import { CardsScreen } from './CardsScreen'
import { CguScreen } from './CguScreen'
import { EnrollmentsScreen } from './EnrollmentsScreen'
import { HebergementScreen } from './HebergementScreen'
import { ProfileScreen } from './ProfileScreen'
import { QuitusScreen } from './QuitusScreen'
import { SignInScreen } from './SignInScreen'
import { SituationScreen } from './SituationScreen'
import { TransportScreen } from './TransportScreen'

const discharge = (
  status: 'cleared' | 'blocked' | 'unknown',
  library: 'cleared' | 'blocked' | 'unknown' = status,
): Discharge => ({
  department: { status, rejectionReason: null },
  faculty: { status, rejectionReason: null },
  library: { status: library, rejectionReason: library === 'blocked' ? 'Livre non rendu' : null },
  residence: { status, rejectionReason: null },
  scholarship: { status, rejectionReason: null },
})

const request: TransportRequest = { paid: true, requestedAt: '2026-10-02' } as TransportRequest

const accommodation = [
  { year: CURRENT, provider: 'DOU Alger', residence: 'Cité 1', pavilion: 'B' },
] as unknown as Accommodation[]

function fakeClient(overrides: Record<string, unknown> = {}) {
  const session = identity(UUID)
  const raw: Record<string, unknown> = {
    restore: async () => session,
    session: () => session,
    onSessionEnded: () => () => undefined,
    endSession: async () => undefined,
    getStudent: async () => ({ ...student }),
    getStudentPhoto: async () => null,
    getEnrollments: async () => [previous, current],
    getCurrentYear: async () => academicYear(),
    getGroups: async (id: number) => [group(id, 'Groupe 1', 'Section A')],
    getDischarge: async () => discharge('cleared', 'blocked'),
    listAbsences: async () => [{}],
    listExclusions: async () => null,
    getAcademicLeave: async () => null,
    listDebts: async () => null,
    getTransportRequest: async () => request,
    getSetramCard: async () => null,
    getRegistrationWilaya: async () => '16',
    listAccommodationRequests: async () => accommodation,
    acceptTerms: async () => undefined,
    getMfaStatus: async () => false,
    ...overrides,
  }
  return raw as unknown as ProgresClient
}

function servicesFor(client: ProgresClient, locale: Locale = 'fr'): AppServices {
  const store = memoryStore()
  const queryClient = createQueryClient()
  const shell = createMobileShell({ client, store, queryClient, onStatus: () => undefined })
  const language = createLanguageSwitch({ preference: createLocalePreference(store), initial: locale })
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
      <QueryClientProvider client={services.queryClient}>
        <NavigationContext.Provider value={{ open: () => undefined }}>{screen}</NavigationContext.Provider>
      </QueryClientProvider>
    </AppServicesContext.Provider>,
  )
  mounted.push(tree)
  await tree.flush()
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20))
  })
  return tree
}

const field = (tree: MountedTree): string =>
  tree.container.querySelector('[data-testid="guide:field"]')?.textContent ?? ''

const buttonNamed = (tree: MountedTree, name: string): HTMLButtonElement | undefined =>
  [...tree.container.querySelectorAll('button')].find((button) => button.textContent === name)

afterEach(async () => {
  appearance.mode = 'light'
  while (mounted.length > 0) await mounted.pop()?.unmount()
})

describe('phone profile and cards', () => {
  it('puts the name and the initials on the field of the profile', async () => {
    const client = fakeClient()
    const tree = await mount(servicesFor(client), <ProfileScreen />)

    expect(field(tree)).toContain('BEN ALI AMINA')
    expect(field(tree)).toContain('BA')
    expect(field(tree)).toContain(messages.fr.profil.noPhoto)
    expect(tree.container.querySelectorAll('[role="radio"]')).toHaveLength(3)
    await press(buttonNamed(tree, messages.fr.profil.signOut)!)
    expect(tree.container.querySelector('[role="alert"]')?.textContent).toContain(
      messages.fr.profil.signOutQuestion,
    )
  })

  it('says on Profil that two-factor is off, asking by the sign-in name', async () => {
    const asked: string[] = []
    const client = fakeClient({
      getMfaStatus: async (username: string) => {
        asked.push(username)
        return false
      },
    })
    const tree = await mount(servicesFor(client), <ProfileScreen />)

    expect(asked).toEqual(['Amina'])
    expect(tree.container.querySelector('[data-testid="profile:two-factor"]')?.textContent).toBe(
      messages.fr.profil.twoFactorOff,
    )
  })

  it('puts the student name on the field of the cards', async () => {
    const client = fakeClient()
    const services = servicesFor(client)
    // Cartes reads only the cache: Profil fills it.
    await mount(services, <ProfileScreen />)
    const tree = await mount(services, <CardsScreen />)

    expect(field(tree)).toContain('BEN ALI AMINA')
    expect(tree.container.querySelector('[data-testid="print-card:student"]')).not.toBeNull()
  })

  it('stacks the cards the account has, read by Cartes itself, with no descriptive line', async () => {
    const client = fakeClient({
      getSetramCard: async () => ({ qrCode: 'SETRAM-1', expiresAt: '2027-06-30' }),
      listAccommodationRequests: async () => [],
    })
    const tree = await mount(servicesFor(client), <CardsScreen />)
    const shown = (id: string) => tree.container.querySelector(`[data-testid="cartes:${id}"]`) !== null

    expect(shown('inscription')).toBe(true)
    expect(shown('transport')).toBe(true)
    expect(tree.container.querySelector('[data-testid="print-card:transport"]')).not.toBeNull()
    expect(shown('setram')).toBe(true)
    // No accommodation record: no card and no "none recorded" placeholder.
    expect(shown('accommodation')).toBe(false)
    expect(tree.container.textContent).not.toContain(messages.fr.cartes.accommodation.none)
    expect(tree.container.textContent).not.toContain('Présentez ce code à l’entrée.')
    expect(tree.container.textContent).toContain(messages.fr.cartes.setramCard.title)
  })

  it('shows no transport card when transport is not paid', async () => {
    const client = fakeClient({ getTransportRequest: async () => ({ ...request, paid: false }) })
    const tree = await mount(servicesFor(client), <CardsScreen />)

    expect(tree.container.querySelector('[data-testid="cartes:transport"]')).toBeNull()
    expect(tree.container.querySelector('[data-testid="cartes:setram"]')).toBeNull()
  })

  it.each(['light', 'dark'] as const)('mounts every panel code on a light quiet zone in %s', async (mode) => {
    appearance.mode = mode
    const client = fakeClient()
    const services = servicesFor(client)
    await mount(services, <ProfileScreen />)
    await mount(services, <HebergementScreen client={client} locale="fr" />)
    const tree = await mount(services, <CardsScreen />)

    const mounts = [...tree.container.querySelectorAll('[data-testid="cartes:qr-mount"]')]
    expect(mounts.length).toBeGreaterThan(0)
    for (const entry of mounts) {
      expect(entry.getAttribute('data-bg')).toBe(guideColours.light.surface)
      expect(entry.querySelector('[data-testid="qr-code"]')).not.toBeNull()
    }
  })
})

describe('phone quitus', () => {
  it('says the certificate is refused when one level is blocked', async () => {
    const client = fakeClient()
    const tree = await mount(servicesFor(client), <QuitusScreen client={client} locale="fr" />)

    expect(field(tree)).toContain(messages.fr.discharge.blocked)
    expect(field(tree)).not.toContain(messages.fr.discharge.cleared)
    expect(tree.container.textContent).toContain('Livre non rendu')
  })

  it('puts a status chip only on a level that is not délivré, and still reads the others', async () => {
    const client = fakeClient({ getDischarge: async () => discharge('cleared', 'blocked') })
    const tree = await mount(servicesFor(client), <QuitusScreen client={client} locale="fr" />)
    const chips = [...tree.container.querySelectorAll('[data-testid^="quitus:chip:"]')]

    expect(chips.map((chip) => chip.getAttribute('data-testid'))).toEqual(['quitus:chip:library'])
    expect(chips[0]?.textContent).toBe(messages.fr.discharge.blocked)
    expect(
      tree.container.querySelector('[data-testid="quitus:faculty"]')?.textContent,
    ).toContain(messages.fr.discharge.cleared)
  })

  it('says the certificate is delivered only when all five levels are cleared', async () => {
    const client = fakeClient({ getDischarge: async () => discharge('cleared') })
    const tree = await mount(servicesFor(client), <QuitusScreen client={client} locale="fr" />)

    expect(field(tree)).toContain(messages.fr.discharge.cleared)
  })
})

describe('phone situation', () => {
  it('reads all four sections on entry and lists only the one with entries', async () => {
    const client = fakeClient()
    const tree = await mount(servicesFor(client), <SituationScreen client={client} locale="fr" />)
    const copy = messages.fr.situation

    expect(field(tree)).toContain(copy.onRecord)
    expect(buttonNamed(tree, copy.attendance)).toBeDefined()
    for (const label of [copy.exclusions, copy.leave, copy.debts]) {
      expect(buttonNamed(tree, label)).toBeUndefined()
    }
    await press(buttonNamed(tree, copy.attendance)!)

    expect(tree.container.textContent).toContain(copy.unknown)
  })

  it('says once that nothing is on record, with no section to open', async () => {
    const client = fakeClient({ listAbsences: async () => null })
    const tree = await mount(servicesFor(client), <SituationScreen client={client} locale="fr" />)
    const copy = messages.fr.situation

    expect(field(tree)).toContain(copy.empty)
    expect(tree.container.textContent?.split(copy.empty).length).toBe(2)
    for (const label of [copy.attendance, copy.exclusions, copy.leave, copy.debts]) {
      expect(buttonNamed(tree, label)).toBeUndefined()
    }
  })
})

describe('phone enrollments, transport and housing', () => {
  it('puts the current year’s enrollment on the field', async () => {
    const client = fakeClient()
    const tree = await mount(servicesFor(client), <EnrollmentsScreen />)

    expect(field(tree)).toContain('Informatique')
    expect(field(tree)).toContain(CURRENT)
    expect(field(tree)).toContain('Licence 3')
  })

  it('says so when the current year has no enrollment', async () => {
    const client = fakeClient({ getEnrollments: async () => [previous] })
    const tree = await mount(servicesFor(client), <EnrollmentsScreen />)

    expect(field(tree)).toContain(interpolate(messages.fr.gates.noEnrollment, { year: CURRENT }))
  })

  it('puts the request status on the transport field', async () => {
    const client = fakeClient()
    const tree = await mount(servicesFor(client), <TransportScreen client={client} locale="fr" />)

    expect(field(tree)).toContain(messages.fr.transport.activated)
    expect(field(tree)).toContain('Vendredi 2 octobre 2026')
  })

  it('draws the SETRAM code as a QR code, not as text', async () => {
    const client = fakeClient({
      getSetramCard: async () => ({ qrCode: '/checkTransport/enrollment-12', expiresAt: '2027-06-30' }),
    })
    const tree = await mount(servicesFor(client), <TransportScreen client={client} locale="fr" />)

    const qr = tree.container.querySelector('[data-testid="qr-code"]')
    expect(qr?.getAttribute('aria-label')).toBe(messages.fr.transport.qr)
    expect(tree.container.textContent).not.toContain('/checkTransport/enrollment-12')
  })

  it('says no request is on record on the transport field', async () => {
    const client = fakeClient({ getTransportRequest: async () => null })
    const tree = await mount(servicesFor(client), <TransportScreen client={client} locale="fr" />)

    expect(field(tree)).toContain(messages.fr.transport.noRequest)
  })

  it('puts the gate on the transport field, once', async () => {
    const client = fakeClient({ getTransportRequest: async () => ({ paid: false, requestedAt: null }) })
    const tree = await mount(servicesFor(client), <TransportScreen client={client} locale="fr" />)

    expect(field(tree)).toContain(messages.fr.gates.transportNotActivated)
    expect(tree.container.textContent?.split(messages.fr.gates.transportNotActivated)).toHaveLength(2)
  })

  it('says on the field that a housing record exists', async () => {
    const client = fakeClient()
    const tree = await mount(servicesFor(client), <HebergementScreen client={client} locale="fr" />)

    expect(field(tree)).toContain(messages.fr.hebergement.onRecord)
    expect(tree.container.textContent).toContain('Cité 1')
  })
  it('lists only the selected year’s housing, as the web does', async () => {
    const client = fakeClient({
      listAccommodationRequests: async () => [
        ...accommodation,
        { year: '2025/2026', provider: 'DOU Alger', residence: 'Cité ancienne', pavilion: 'A' },
      ],
    })
    const tree = await mount(servicesFor(client), <HebergementScreen client={client} locale="fr" />)

    expect(tree.container.textContent).toContain('Cité 1')
    expect(tree.container.textContent).not.toContain('Cité ancienne')
  })

  it('lets the student pick the housing year, now that the list follows it', async () => {
    const client = fakeClient()
    const tree = await mount(servicesFor(client), <HebergementScreen client={client} locale="fr" />)

    expect(tree.container.querySelector('[data-testid="year-picker:fixed"]')).toBeNull()
  })
})

describe('phone sign-in and terms', () => {
  it('shows the Sticker and the product name on the sign-in field', async () => {
    const client = fakeClient()
    const tree = await mount(servicesFor(client), <SignInScreen client={client} onSignedIn={() => undefined} />)

    expect(field(tree)).toContain('Progres')
    expect(
      tree.container.querySelector('[data-testid="guide:field"] img')?.getAttribute('src'),
    ).toMatch(/sticker\.png$/)
    expect(tree.container.textContent).toContain(messages.fr.signIn.title)
  })

  it('words sign-in in the language it is given, with the dark Sticker at night', async () => {
    appearance.mode = 'dark'
    const client = fakeClient()
    const tree = await mount(
      servicesFor(client, 'ar'),
      <SignInScreen client={client} locale="ar" onSignedIn={() => undefined} />,
    )

    expect(tree.container.textContent).toContain(messages.ar.signIn.title)
    expect(
      tree.container.querySelector('[data-testid="guide:field"] img')?.getAttribute('src'),
    ).toMatch(/sticker-dark\.png$/)
  })

  it.each([
    ['fr', 'non affiliée au MESRS'],
    ['en', 'not affiliated with MESRS'],
    ['ar', 'غير تابع للوزارة'],
  ] as const)('says in %s that the app is independent and where the login goes', async (locale, independence) => {
    const client = fakeClient()
    const tree = await mount(
      servicesFor(client, locale),
      <SignInScreen client={client} locale={locale} onSignedIn={() => undefined} />,
    )

    expect(tree.container.textContent).toContain(independence)
    expect(tree.container.textContent).toContain('progres.mesrs.dz')
    // The website's proxy is not on the phone's path.
    expect(tree.container.textContent).not.toContain('Cloudflare')
  })

  it('names each language in itself on sign-in, ahead of the form, and marks the current one', async () => {
    const client = fakeClient()
    const tree = await mount(
      servicesFor(client, 'ar'),
      <SignInScreen client={client} locale="ar" onSignedIn={() => undefined} />,
    )

    const choices = [...tree.container.querySelectorAll('[role="radio"]')]
    expect(choices.map((choice) => [choice.textContent, choice.getAttribute('aria-checked')])).toEqual([
      ['العربية', 'true'],
      ['Français', 'false'],
      ['English', 'false'],
    ])
    expect(tree.container.querySelector('[role="radiogroup"]')?.getAttribute('aria-label')).toBe(
      messages.ar.profil.language,
    )
    const text = tree.container.textContent ?? ''
    expect(text.indexOf('English')).toBeLessThan(text.indexOf(messages.ar.signIn.title))
  })

  it('sets the terms and their one action on the field', async () => {
    const client = fakeClient({ getStudent: async () => ({ ...student, termsAccepted: false }) })
    const tree = await mount(
      servicesFor(client),
      <CguScreen client={client} locale="fr" onAccepted={() => undefined} />,
    )

    expect(field(tree)).toContain(messages.fr.cgu.title)
    expect(field(tree)).toContain(messages.fr.cgu.accept)
    expect(tree.container.querySelector('[role="header"]')?.textContent).toBe(messages.fr.cgu.title)
  })
})

describe('phone year-bound screens while the year is read, and after a failed refetch', () => {
  const never = () => new Promise<never>(() => undefined)
  const unreachable = async (): Promise<never> => {
    throw new UpstreamError(null)
  }
  const screens = [
    ['quitus', QuitusScreen, 'Livre non rendu'],
    ['situation', SituationScreen, messages.fr.situation.attendance],
    ['transport', TransportScreen, 'Vendredi 2 octobre 2026'],
    ['housing', HebergementScreen, 'Cité 1'],
  ] as const

  it.each(screens)('does not call an unread enrollment list no enrollment (%s)', async (_, Screen) => {
    const client = fakeClient({ getEnrollments: never, getCurrentYear: never })
    const tree = await mount(servicesFor(client), <Screen client={client} locale="fr" />)

    expect(tree.container.textContent).not.toContain(messages.fr.gates.noEnrollmentNoYear)
  })

  it.each(screens)('keeps what the phone holds when the refetch fails (%s)', async (_, Screen, held) => {
    const overrides: Record<string, unknown> = {}
    const client = fakeClient(overrides)
    const services = servicesFor(client)
    const first = await mount(services, <Screen client={client} locale="fr" />)
    await first.unmount()
    mounted.pop()
    for (const key of Object.keys(client)) {
      if (/^(get|list)/.test(key)) Object.assign(client, { [key]: unreachable })
    }
    await services.queryClient.invalidateQueries({ refetchType: 'none' })

    const tree = await mount(services, <Screen client={client} locale="fr" />)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 3500))
    })

    expect(tree.container.textContent).toContain(held)
  }, 15_000)
})

describe('phone enrollments after a failed group read', () => {
  it('keeps the group the phone holds rather than calling it unpublished', async () => {
    const client = fakeClient()
    const services = servicesFor(client)
    const first = await mount(services, <EnrollmentsScreen />)
    await first.unmount()
    mounted.pop()
    Object.assign(client, {
      getGroups: async () => {
        throw new UpstreamError(null)
      },
    })
    await services.queryClient.invalidateQueries({ refetchType: 'none' })

    const tree = await mount(services, <EnrollmentsScreen />)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 3500))
    })

    expect(tree.container.textContent).toContain('Groupe 1')
    expect(tree.container.textContent).not.toContain(messages.fr.enrollments.groupMissing)
  }, 15_000)
})
