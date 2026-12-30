/** @vitest-environment happy-dom */
import {
  asStudentUuid,
  cookieAuth,
  createProgresClient,
  type Accommodation,
  type Enrollment,
  type SessionIdentity,
  type SetramCard,
  type SessionStore,
  type Student,
  type TransportRequest,
} from '@progres/client'
import {
  createQueryClient,
  createQueryPersistence,
  createStudentKeys,
  noStudentKey,
  type KeyValueStore,
  type QueryKey,
} from '@progres/hooks/cache'
import { formatDate, interpolate, messages } from '@progres/i18n'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createReadOnlyQueryCache } from '../session/queryCache'
import { Cartes, CARTES_STATES, type CartesClient, type CartesProps } from './Cartes'
import {
  CURRENT,
  UUID,
  academicYear,
  current,
  identity as session,
  memoryStorage,
  previous,
  selectionStore,
} from './screens.fixtures'

const QR = 'data:image/svg+xml;charset=utf-8,%3Csvg%20viewBox%3D%220%200%2021%2021%22%3E%3C%2Fsvg%3E'
const PHOTO = 'data:image/png;base64,aGVsbG8='

const identity: SessionIdentity = { ...session, matricule: '2026 16 0481742' }

const student: Student = {
  id: 7,
  uuid: UUID,
  name: { fr: 'BEN ALI', ar: 'بن علي' },
  firstName: { fr: 'AMINA', ar: 'أمينة' },
  birth: { date: '12/03/2004', place: { fr: 'Alger', ar: 'الجزائر' } },
  nationalId: null,
  termsAccepted: true,
}

const record: Accommodation = {
  year: CURRENT,
  provider: 'ONOU',
  residence: 'Résidence A',
  pavilion: 'Pavillon B',
}

const LOGO = 'data:image/png;base64,bG9nbw=='
const REGISTRATION = '2026240001734'
const enrolled: Enrollment = {
  ...current,
  establishmentId: 2,
  registrationNumber: REGISTRATION,
}

const paid: TransportRequest = {
  id: 5,
  requestedAt: '2026-09-20',
  cardExpiresAt: null,
  qrCode: null,
  paid: true,
}
const setram: SetramCard = { qrCode: 'setram-qr', expiresAt: '2027-06-30' }
const transportEntry = { request: paid, card: setram, wilaya: '31' }

const copy = messages.fr.cartes

interface Seed {
  /** Which student's keys the copy belongs to; the default is the signed-in one. */
  studentUuid?: string
  enrollments?: Enrollment[] | null
  profile?: Student | null
  photo?: string | null
  logo?: string | null
  accommodation?: Accommodation[] | null
  /** What an earlier Transport read left; `null` records the captured empty. */
  transport?: { request: TransportRequest | null; card: SetramCard | null; wilaya: string | null } | null
}

const seedStore = async (seed: Seed = {}): Promise<KeyValueStore> => {
  const store = memoryStorage()
  const client = createQueryClient()
  const keys = createStudentKeys(seed.studentUuid ?? UUID)
  const put = (key: QueryKey, data: unknown): void => {
    client.setQueryData(key, data)
  }
  const enrollments = seed.enrollments === undefined ? [enrolled, previous] : seed.enrollments
  put(keys.enrollments(), enrollments)
  put(keys.profile(), seed.profile === undefined ? student : seed.profile)
  put(keys.photo(), seed.photo === undefined ? PHOTO : seed.photo)
  put(keys.currentYear(), academicYear())
  put(keys.logo(2), seed.logo === undefined ? null : seed.logo)
  put(keys.accommodation(current.id), seed.accommodation === undefined ? [record] : seed.accommodation)
  put(keys.transportFacts(current.id), seed.transport === undefined ? transportEntry : seed.transport)
  await createQueryPersistence({ queryClient: client, store }).save()
  return store
}

interface OpenOptions {
  seed?: Seed
  props?: Partial<CartesProps>
  selection?: { diaId: number; yearCode: string }
}

const open = async (options: OpenOptions = {}) => {
  const store = await seedStore(options.seed)
  const client: CartesClient = options.props?.client ?? {
    restore: vi.fn(async () => identity),
  }
  const onLeave = vi.fn()
  const cache = options.props?.cache ?? createReadOnlyQueryCache({ store })
  const result = render(
    <Cartes
      locale="fr"
      signIn="/fr/connexion"
      client={client}
      cache={cache}
      store={selectionStore(options.selection ?? { diaId: current.id, yearCode: CURRENT })}
      isOnline={() => false}
      renderQr={async () => QR}
      onLeave={onLeave}
      {...options.props}
    />,
  )
  return { ...result, client, onLeave, cache, store }
}

const main = (): HTMLElement => screen.getByRole('main')
const state = (): string | null => main().getAttribute('data-state')
const reached = async (kind: string): Promise<void> => {
  await waitFor(() => expect(state()).toBe(kind))
}

const card = (key: string): HTMLElement => {
  const element = document.querySelector(`[data-card="${key}"]`)
  if (element === null) throw new Error(`No ${key} card`)
  return element as HTMLElement
}
const shown = (): (string | null)[] =>
  [...document.querySelectorAll('[data-card]')].map((element) => element.getAttribute('data-card'))

/** A client that can make every live read; each one is a spy, so a test says what was asked. */
const liveClient = (overrides: Partial<CartesClient> = {}) => ({
  restore: vi.fn(async () => identity),
  getEnrollments: vi.fn(async () => [enrolled, previous]),
  getCurrentYear: vi.fn(async () => academicYear()),
  getStudent: vi.fn(async () => student),
  getStudentPhoto: vi.fn(async () => PHOTO),
  getEstablishmentLogo: vi.fn(async () => LOGO),
  getTransportRequest: vi.fn(async () => paid),
  getSetramCard: vi.fn(async () => setram),
  getRegistrationWilaya: vi.fn(async () => '31'),
  listAccommodationRequests: vi.fn(async () => [record]),
  ...overrides,
})

const sessionStore = (value: SessionIdentity | null): SessionStore => ({
  load: () => value,
  save: () => undefined,
  clear: () => undefined,
})

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('Cartes', () => {
  it('declares Ready and Gated, and no Loading, Error or mobile Saved copy', async () => {
    await open()
    await reached('ready')

    expect(CARTES_STATES).toEqual(['ready', 'gated'])
    expect(main().getAttribute('data-states')).toBe(CARTES_STATES.join(' '))
    expect(main().getAttribute('data-state')).not.toBe('loading')
    expect(main().getAttribute('data-state')).not.toBe('error')
  })

  it('carries the year picker under the title, and the cards follow the year it picks', async () => {
    const { container } = await open()
    await reached('ready')

    expect(container.querySelector('h1 + [data-year-bar]')).toBeTruthy()
    const trigger = screen.getByRole('button', { name: messages.fr.yearSelector.label })
    expect(trigger.textContent).toContain(CURRENT)
    expect(card('inscription').textContent).toContain(CURRENT)
    expect(container.textContent).not.toContain('Lecture seule')

    fireEvent.click(trigger)
    fireEvent.click(screen.getAllByRole('option')[1] as HTMLElement)

    await waitFor(() => expect(card('inscription').textContent).toContain(previous.yearCode ?? ''))
    expect(
      screen.getByRole('button', { name: messages.fr.yearSelector.label }).textContent,
    ).toContain(previous.yearCode ?? '')
    // The accommodation held for the current enrollment is not this year's, so no card shows.
    expect(document.querySelector('[data-card="accommodation"]')).toBeNull()
  })

  it('stacks the student card, the transport card, the SETRAM card and the accommodation card', async () => {
    const { container } = await open()
    await reached('ready')
    await waitFor(() => expect(container.querySelectorAll('img[data-qr]')).toHaveLength(4))

    expect(shown()).toEqual(['inscription', 'transport', 'setram', 'accommodation'])
    expect(card('inscription').querySelector('.student-card')).toBeTruthy()
    expect(card('transport').querySelector('.transport-card')).toBeTruthy()
    expect(screen.getAllByText('بن علي')).toHaveLength(2)
    expect(card('inscription').querySelector('[data-registration]')?.textContent).toBe(REGISTRATION)
    expect(card('inscription').querySelector('[data-year-print]')?.textContent).toBe(CURRENT)

    expect(card('inscription').querySelector('h2')?.textContent).toBe(messages.fr.accueil.card.label)
    expect(card('transport').querySelector('h2')?.textContent).toBe(copy.transportCard.title)
    expect(card('setram').querySelector('h2')?.textContent).toBe(copy.setramCard.title)
    expect(card('accommodation').querySelector('h2')?.textContent).toBe(copy.accommodation.title)
    expect(card('setram').textContent).toContain(
      interpolate(copy.setramCard.expires, { date: '30/06/2027' }),
    )
    for (const key of ['inscription', 'transport', 'setram', 'accommodation']) {
      expect(card(key).querySelector('img[data-qr]')?.getAttribute('src'), key).toBe(QR)
    }
  })

  it('shows no descriptive line: no instruction, no programme line, no residence detail', async () => {
    await open()
    await reached('ready')
    await waitFor(() => expect(document.querySelectorAll('img[data-qr]')).toHaveLength(4))

    const text = main().textContent ?? ''
    for (const line of [
      'Présentez ce code à l’entrée.',
      copy.codeUnavailable,
      'Licence 2 · ',
      'Résidence A',
      'Pavillon B',
    ]) {
      expect(text).not.toContain(line)
    }
  })

  it('sets the student’s name on the field, outside the cards and between the year and the pile', async () => {
    const { container } = await open()
    await reached('ready')

    const name = container.querySelector('.cartes-name')
    expect(name?.textContent).toBe('BEN ALI AMINA')
    expect(name?.classList.contains('guide-display')).toBe(true)
    // Not a heading: the screen keeps its own title and one heading for each card.
    expect(name?.tagName).toBe('P')
    expect(name?.closest('[data-card]')).toBeNull()
    // Offline, the cached-data banner sits under the year, as on every other screen.
    expect(container.querySelector('[data-year-bar] + .guide-cached + .cartes-name + .cartes-stack')).not.toBeNull()
  })

  it('writes the name in the language of the screen, and writes none it does not have', async () => {
    const arabicScreen = await open({ props: { locale: 'ar' } })
    await reached('ready')
    expect(document.querySelector('.cartes-name')?.textContent).toBe('بن علي أمينة')
    arabicScreen.unmount()

    await open({ seed: { profile: null } })
    await reached('ready')
    expect(document.querySelector('.cartes-name')).toBeNull()
  })

  it('lays the panels and the gate on Guide Map sheets', async () => {
    const ready = await open()
    await reached('ready')
    for (const key of ['setram', 'accommodation']) {
      expect(card(key).classList.contains('guide-sheet'), key).toBe(true)
    }
    ready.unmount()

    await open({ seed: { enrollments: [] } })
    await reached('gated')
    expect(main().querySelector('.cartes-gate.guide-sheet')).not.toBeNull()
  })

  it('builds every payload from the enrollment uuid in the official form, and the SETRAM code as sent', async () => {
    const renderQr = vi.fn(async (_payload: string) => QR)
    await open({ props: { renderQr } })
    await reached('ready')
    await waitFor(() => expect(renderQr.mock.calls.length).toBeGreaterThanOrEqual(4))

    const payloads = new Set(renderQr.mock.calls.map((call) => call[0]))
    expect(payloads).toEqual(
      new Set([
        `/checkInscription/${current.uuid}`,
        `checkHebergement/${current.uuid}`,
        `/checkTransport/${current.uuid}`,
        'setram-qr',
      ]),
    )
  })

  it('prints the logo the cache holds, and the crest otherwise', async () => {
    const withLogo = await open({ seed: { logo: LOGO } })
    await reached('ready')
    expect(document.querySelector('[data-logo]')?.getAttribute('data-logo')).toBe('establishment')
    expect(document.querySelector('[data-logo]')?.getAttribute('src')).toBe(LOGO)
    withLogo.unmount()
    cleanup()

    await open()
    await reached('ready')
    expect(document.querySelector('[data-logo]')?.getAttribute('data-logo')).toBe('crest')
  })

  it('offline makes no request: every live read of the client stays uncalled', async () => {
    const client = liveClient()
    const { restore, ...reads } = client
    const { container } = await open({ props: { client, isOnline: () => false, gateClient: null } })
    await reached('ready')

    expect(restore).toHaveBeenCalledTimes(1)
    for (const [name, spy] of Object.entries(reads)) {
      expect(spy, name).not.toHaveBeenCalled()
    }
    await waitFor(() => expect(container.querySelectorAll('img[data-qr]')).toHaveLength(4))
  })

  it('offline shows the saved cards, not the terms notice, when the saved profile has accepted them', async () => {
    const gateClient = {
      restore: vi.fn(async () => identity),
      getStudent: vi.fn(async () => student),
      acceptTerms: vi.fn(async () => undefined),
    }
    await open({ props: { isOnline: () => false, gateClient } })
    await reached('ready')

    expect(screen.queryByText(messages.fr.cgu.offline)).toBeNull()
    expect(gateClient.getStudent).not.toHaveBeenCalled()
    expect(gateClient.acceptTerms).not.toHaveBeenCalled()
  })

  it('offline shows the saved cards under the cached-data banner, dated, as other screens do', async () => {
    await open({ props: { isOnline: () => false } })
    await reached('ready')

    const banner = await screen.findByRole('status')
    expect(banner.classList.contains('guide-cached')).toBe(true)
    expect(banner.textContent).toBe(
      interpolate(messages.fr.banner.offline, { date: formatDate('fr', Date.now()) }),
    )
    expect(shown()).toEqual(['inscription', 'transport', 'setram', 'accommodation'])
  })

  it('online shows the dated banner when a live read fails over the copy, and none when every read lands', async () => {
    const failing = liveClient({
      getSetramCard: vi.fn(async () => {
        throw new Error('down')
      }),
    })
    await open({ props: { client: failing, isOnline: () => true, gateClient: null } })
    await waitFor(() => expect(failing.getSetramCard).toHaveBeenCalled())

    const banner = await screen.findByRole('status')
    expect(banner.textContent).toBe(
      interpolate(messages.fr.banner.stale, { date: formatDate('fr', Date.now()) }),
    )
    cleanup()

    const landing = liveClient()
    await open({ props: { client: landing, isOnline: () => true, gateClient: null } })
    await waitFor(() => expect(landing.listAccommodationRequests).toHaveBeenCalled())
    await reached('ready')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('offline still blocks on the terms notice when no saved profile shows acceptance', async () => {
    const gateClient = {
      restore: vi.fn(async () => identity),
      getStudent: vi.fn(async () => student),
      acceptTerms: vi.fn(async () => undefined),
    }
    await open({
      seed: { profile: { ...student, termsAccepted: false } },
      props: { isOnline: () => false, gateClient },
    })

    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(messages.fr.cgu.offline))
    expect(main().getAttribute('data-state')).toBe('offline')
  })

  it('never reaches the network through the real client while offline', async () => {
    const fetchSpy = vi.fn(async () => {
      throw new Error('network')
    })
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store: sessionStore(identity),
      fetch: fetchSpy,
    })

    await open({ props: { client, gateClient: null } })
    await reached('ready')

    expect(fetchSpy).not.toHaveBeenCalled()
    await waitFor(() => expect(document.querySelectorAll('img[data-qr]')).toHaveLength(4))
  })

  it('online reads transport, the SETRAM card, accommodation and the logo itself, with nothing cached', async () => {
    const client = liveClient()
    await open({
      seed: { enrollments: [], transport: undefined },
      props: { client, cache: createReadOnlyQueryCache({ store: memoryStorage() }), isOnline: () => true, gateClient: null },
    })
    await reached('ready')
    await waitFor(() => expect(document.querySelectorAll('img[data-qr]')).toHaveLength(4))

    expect(shown()).toEqual(['inscription', 'transport', 'setram', 'accommodation'])
    expect(client.getTransportRequest).toHaveBeenCalledWith(identity.uuid, current.id)
    expect(client.getSetramCard).toHaveBeenCalledWith(identity.uuid, current.id)
    expect(client.listAccommodationRequests).toHaveBeenCalledWith(identity.uuid)
    expect(client.getEstablishmentLogo).toHaveBeenCalledWith(2)
    expect(document.querySelector('[data-logo]')?.getAttribute('src')).toBe(LOGO)
  })

  it('online with an empty device waits for the live reads, then shows only what they confirm', async () => {
    const client = liveClient({
      getTransportRequest: vi.fn(async () => null),
      getSetramCard: vi.fn(async () => null),
      listAccommodationRequests: vi.fn(async () => []),
      getEstablishmentLogo: vi.fn(async () => null),
    })
    const cache = createReadOnlyQueryCache({ store: memoryStorage() })
    const flush = vi.spyOn(cache, 'flush')
    render(
      <Cartes
        locale="fr"
        client={client}
        cache={cache}
        store={selectionStore({ diaId: current.id, yearCode: CURRENT })}
        isOnline={() => true}
        gateClient={null}
        renderQr={async () => QR}
      />,
    )
    expect(state()).not.toBe('ready')
    await reached('ready')

    expect(shown()).toEqual(['inscription'])
    expect(document.querySelector('[data-logo]')?.getAttribute('data-logo')).toBe('crest')
    expect(flush).toHaveBeenCalledTimes(1)
  })

  it('refreshes a copy cached before the Registration number existed', async () => {
    const client = liveClient()
    await open({
      seed: { enrollments: [current, previous] },
      props: { client, isOnline: () => true, gateClient: null },
    })
    await reached('ready')

    await waitFor(() =>
      expect(card('inscription').querySelector('[data-registration]')?.textContent).toBe(REGISTRATION),
    )
  })

  it('keeps the persisted card when a live read fails', async () => {
    const client = liveClient({
      getTransportRequest: vi.fn(async () => {
        throw new Error('down')
      }),
      listAccommodationRequests: vi.fn(async () => {
        throw new Error('down')
      }),
    })
    await open({ props: { client, isOnline: () => true, gateClient: null } })
    await reached('ready')
    await waitFor(() => expect(client.listAccommodationRequests).toHaveBeenCalled())

    await waitFor(() => expect(shown()).toEqual(['inscription', 'transport', 'setram', 'accommodation']))
  })

  it('does not read live data under another student’s copy', async () => {
    const client = liveClient()
    const cache = createReadOnlyQueryCache({
      store: await seedStore({ studentUuid: asStudentUuid('9a8b7c6d-5e4f-4a3b-2c1d-0e9f8a7b6c5d') }),
    })
    await open({ props: { client, cache, isOnline: () => true, gateClient: null } })
    await reached('gated')

    expect(main().getAttribute('data-gate')).toBe('no-cache')
    expect(client.getTransportRequest).not.toHaveBeenCalled()
  })

  it('still renders from the persisted copy when every client method throws', async () => {
    const client = new Proxy(
      {},
      {
        get: () => () => {
          throw new Error('unavailable')
        },
      },
    ) as unknown as CartesClient

    const { container } = await open({ props: { client, gateClient: null } })
    await reached('ready')

    await waitFor(() => expect(container.querySelectorAll('img[data-qr]')).toHaveLength(4))
    expect(card('accommodation').textContent).toContain(copy.accommodation.title)
  })

  it('hides the accommodation card when the enrollment has no record', async () => {
    for (const accommodation of [[], null]) {
      const { container } = await open({ seed: { accommodation } })
      await reached('ready')
      await waitFor(() => expect(container.querySelectorAll('img[data-qr]')).toHaveLength(3))

      expect(shown()).toEqual(['inscription', 'transport', 'setram'])
      expect(main().textContent).not.toContain(copy.accommodation.title)
      cleanup()
    }
  })

  it('hides the transport card unless MESRS says the transport is paid', async () => {
    for (const request of [null, { ...paid, paid: false }, { ...paid, paid: null }]) {
      await open({ seed: { transport: { request, card: setram, wilaya: null } } })
      await reached('ready')
      await waitFor(() => expect(document.querySelectorAll('img[data-qr]')).toHaveLength(3))

      expect(shown()).toEqual(['inscription', 'setram', 'accommodation'])
      cleanup()
    }
  })

  it('hides the SETRAM card when MESRS holds none', async () => {
    for (const card of [null, { qrCode: null, expiresAt: null }]) {
      await open({ seed: { transport: { request: paid, card, wilaya: null } } })
      await reached('ready')
      await waitFor(() => expect(document.querySelectorAll('img[data-qr]')).toHaveLength(3))

      expect(shown()).toEqual(['inscription', 'transport', 'accommodation'])
      cleanup()
    }
  })

  it('shows only the student card when the device never read transport or accommodation', async () => {
    await open({ seed: { transport: null, accommodation: null } })
    await reached('ready')

    expect(shown()).toEqual(['inscription'])
    expect(document.body.textContent).not.toMatch(/SETRAM|Hébergement|Carte de transport/)
  })

  it('shows a SETRAM card with an expiry and no code as unavailable, never an invented one', async () => {
    const renderQr = vi.fn(async (_payload: string) => QR)
    await open({
      seed: { transport: { request: null, card: { qrCode: null, expiresAt: '2027-06-30' }, wilaya: null } },
      props: { renderQr },
    })
    await reached('ready')

    expect(card('setram').querySelector('img[data-qr]')).toBeNull()
    expect(card('setram').textContent).toContain(copy.codeUnavailable)
    expect(renderQr).not.toHaveBeenCalledWith(null)
  })

  it('invents no payload for a missing uuid and says each card’s code is unavailable', async () => {
    const renderQr = vi.fn(async (_payload: string) => QR)
    const { container } = await open({
      seed: { enrollments: [{ ...enrolled, uuid: null }] },
      props: { renderQr },
    })
    await reached('ready')
    await waitFor(() => expect(renderQr).toHaveBeenCalledWith('setram-qr'))

    expect(renderQr).toHaveBeenCalledTimes(1)
    expect(container.querySelectorAll('img[data-qr]').length).toBeLessThanOrEqual(1)
    expect(card('inscription').textContent).toContain(messages.fr.accueil.card.noQr)
    expect(card('accommodation').textContent).toContain(copy.codeUnavailable)
  })

  it('reads the persisted year selection, not the first enrollment', async () => {
    const renderQr = vi.fn(async (_payload: string) => QR)
    await open({
      selection: { diaId: previous.id, yearCode: previous.yearCode ?? '' },
      props: { renderQr },
    })
    await reached('ready')
    await waitFor(() => expect(renderQr.mock.calls.length).toBeGreaterThanOrEqual(1))

    const payloads = new Set(renderQr.mock.calls.map((call) => call[0]))
    expect(payloads).toContain(`/checkInscription/${previous.uuid}`)
    expect(payloads).not.toContain(`/checkInscription/${current.uuid}`)
    expect(card('inscription').querySelector('[data-year-print]')?.textContent).toBe('2025-2026')
    // Nothing was read for the earlier year, so no other card is confirmed.
    expect(shown()).toEqual(['inscription'])
  })

  it('gates with the no-enrollment gate and one action when the cached answer is empty', async () => {
    await open({ seed: { enrollments: [] } })
    await reached('gated')

    expect(main().getAttribute('data-gate')).toBe('no-enrollment')
    expect(screen.getByText(interpolate(messages.fr.gates.noEnrollment, { year: CURRENT }))).toBeTruthy()
    const links = screen.getAllByRole('link')
    expect(links).toHaveLength(1)
    expect(links[0]?.getAttribute('href')).toBe('/fr/inscriptions')
    expect(links[0]?.textContent).toBe(messages.fr.gates.noEnrollmentAction)
  })

  it('says the codes are not on this device when nothing was ever cached', async () => {
    const cache = createReadOnlyQueryCache({ store: memoryStorage() })
    await open({ props: { cache } })
    await reached('gated')

    expect(main().getAttribute('data-gate')).toBe('no-cache')
    expect(screen.getByText(copy.notCached)).toBeTruthy()
    const links = screen.getAllByRole('link')
    expect(links).toHaveLength(1)
    expect(links[0]?.getAttribute('href')).toBe('/fr/')
    expect(links[0]?.textContent).toBe(copy.openHome)
  })

  it('fails closed on a mixed cache instead of picking one student', async () => {
    const store = memoryStorage()
    const client = createQueryClient()
    const mine = createStudentKeys(UUID)
    const other = createStudentKeys(asStudentUuid('9a8b7c6d-5e4f-4a3b-2c1d-0e9f8a7b6c5d'))
    client.setQueryData(mine.enrollments(), [current])
    client.setQueryData(other.enrollments(), [current])
    client.setQueryData(mine.profile(), student)
    await createQueryPersistence({ queryClient: client, store }).save()

    const cache = createReadOnlyQueryCache({ store })
    const { container } = await open({ props: { cache } })
    await reached('gated')

    expect(main().getAttribute('data-gate')).toBe('no-cache')
    expect(container.querySelectorAll('img[data-qr]')).toHaveLength(0)
  })

  it('ignores a disabled placeholder key when it attributes the copy', async () => {
    const store = memoryStorage()
    const client = createQueryClient()
    const keys = createStudentKeys(UUID)
    client.setQueryData(keys.enrollments(), [current])
    client.setQueryData(keys.profile(), student)
    client.setQueryData(keys.currentYear(), academicYear())
    client.setQueryData(keys.photo(), PHOTO)
    client.setQueryData(noStudentKey('enrollments'), [])
    await createQueryPersistence({ queryClient: client, store }).save()

    const cache = createReadOnlyQueryCache({ store })
    await open({ props: { cache } })
    await reached('ready')

    expect(screen.getByText('BEN ALI')).toBeTruthy()
  })

  it('never shows another student’s cached copy', async () => {
    const cache = createReadOnlyQueryCache({
      store: await seedStore({ studentUuid: asStudentUuid('9a8b7c6d-5e4f-4a3b-2c1d-0e9f8a7b6c5d') }),
    })
    const { container } = await open({ props: { cache } })
    await reached('gated')

    expect(main().getAttribute('data-gate')).toBe('no-cache')
    expect(container.querySelectorAll('img[data-qr]')).toHaveLength(0)
  })

  it('sends a student with no session to sign in and shows no code', async () => {
    const { container, onLeave } = await open({
      props: { client: { restore: vi.fn(async () => null) } },
    })

    await waitFor(() => expect(onLeave).toHaveBeenCalledWith('/fr/connexion'))
    expect(container.querySelectorAll('img[data-qr]')).toHaveLength(0)
  })

  it('writes the year as an isolated Latin identifier in Arabic', async () => {
    const { container } = await open({ props: { locale: 'ar' } })
    await reached('ready')

    expect(screen.getByText(messages.ar.cartes.title)).toBeTruthy()
    const year = container.querySelector('[data-year-print]')
    expect(year?.getAttribute('dir')).toBe('ltr')
    expect(year?.textContent).toBe('2026-2027')
  })

  it('never declares the mobile-only Saved copy on web', async () => {
    await open()
    await reached('ready')

    expect(CARTES_STATES).not.toContain('saved-copy')
    expect(main().getAttribute('data-states')).not.toContain('saved-copy')
    expect(screen.queryByText(/Déconnecté/)).toBeNull()
  })
})

