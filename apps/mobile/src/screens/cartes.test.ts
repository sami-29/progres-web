import type { Enrollment, SetramCard, TransportRequest } from '@progres/client'
import { createQueryClient, createStudentKeys, createYearSelectionStore } from '@progres/hooks'
import { formatDate, interpolate, messages } from '@progres/i18n'
import { describe, expect, it, vi } from 'vitest'
import { savedCopyBannerText, savedCopyUpdatedAt } from '../cache/savedCopy'
import {
  CURRENT,
  NOW,
  PHOTO,
  UUID,
  academicYear,
  current,
  memoryStore,
  previous,
  student,
} from '../test/fixtures'
import { loadCartes, type CartesClient } from './cartes'

const keys = createStudentKeys(UUID)

const LOGO = 'data:image/png;base64,bG9nbw=='
const SETRAM: SetramCard = { qrCode: 'SETRAM-2026-0481742', expiresAt: '2027-06-30' }
const paidRequest = (paid: boolean | null): TransportRequest => ({
  id: 9,
  requestedAt: '2026-09-20',
  cardExpiresAt: null,
  qrCode: null,
  paid,
})
const withNumber = (entry: Enrollment, registrationNumber: string): Enrollment => ({
  ...entry,
  registrationNumber,
})
/** The enrollment as MESRS sends it today: it names its establishment, the logo's address. */
const atEstablishment = (entry: Enrollment): Enrollment => ({ ...entry, establishmentId: 3 })

/** The phone after a session end: exactly what #48 hydrated, nothing that needs a request. */
const savedCache = () => {
  const queryClient = createQueryClient()
  queryClient.setQueryData(keys.enrollments(), [previous, current])
  queryClient.setQueryData(keys.currentYear(), academicYear())
  queryClient.setQueryData(keys.profile(), student)
  queryClient.setQueryData(keys.photo(), PHOTO)
  return queryClient
}

const selectionStore = () => createYearSelectionStore({ store: memoryStore() })

/** The screen must never ask the network: make a fetch visible if one ever happens. */
const watchFetches = (queryClient: ReturnType<typeof createQueryClient>) => {
  const fetches: unknown[] = []
  const original = queryClient.fetchQuery.bind(queryClient)
  queryClient.fetchQuery = ((options: never) => {
    fetches.push(options)
    return original(options)
  }) as typeof queryClient.fetchQuery
  return fetches
}

/** A live client that answers every read Cartes makes, and records each call. */
const liveClient = (answers: {
  readonly enrollments?: readonly Enrollment[]
  readonly request?: TransportRequest | null
  readonly setram?: SetramCard | null
  readonly accommodation?: readonly unknown[]
  readonly logo?: string | null
  readonly fail?: boolean
} = {}) => {
  const called: string[] = []
  const answer = <T,>(name: string, value: T) => {
    called.push(name)
    return answers.fail === true ? Promise.reject(new TypeError('Network request failed')) : Promise.resolve(value)
  }
  const client: CartesClient = {
    getEnrollments: () => answer('getEnrollments', [...(answers.enrollments ?? [previous, current])]),
    getCurrentYear: () => answer('getCurrentYear', academicYear()),
    getStudent: () => answer('getStudent', student),
    getStudentPhoto: () => answer('getStudentPhoto', PHOTO),
    getEstablishmentLogo: () => answer('getEstablishmentLogo', answers.logo ?? null),
    getTransportRequest: () => answer('getTransportRequest', answers.request ?? null),
    getSetramCard: () => answer('getSetramCard', answers.setram ?? null),
    getRegistrationWilaya: () => answer('getRegistrationWilaya', null),
    listAccommodationRequests: () =>
      answer('listAccommodationRequests', [...(answers.accommodation ?? [])] as never),
  }
  return { client, called }
}

describe('Cartes in the Saved copy', () => {
  it('shows only the student card when the copy confirms no other, with zero client calls', async () => {
    const queryClient = savedCache()
    const fetches = watchFetches(queryClient)
    const queriesBefore = queryClient.getQueryCache().getAll().length

    const model = await loadCartes({
      queryClient,
      locale: 'fr',
      store: selectionStore(),
      session: 'saved',
    })

    // A Saved copy fires no request: not one query was fetched or added.
    expect(fetches).toEqual([])
    expect(queryClient.getQueryCache().getAll().length).toBe(queriesBefore)

    expect(model.kind).toBe('ready')
    if (model.kind !== 'ready') return
    expect(model.cards.inscription?.payload).toBe(`/checkInscription/${current.uuid}`)
    expect(model.cards.inscription?.qr?.modules.some(Boolean)).toBe(true)
    // A card the account lacks is not shown: no placeholder, no "none recorded" line.
    expect(model.cards.transport).toBeNull()
    expect(model.cards.setram).toBeNull()
    expect(model.cards.accommodation).toBeNull()
  })

  it('shows the transport, SETRAM and accommodation cards the copy confirms, each with its own code', async () => {
    const queryClient = savedCache()
    queryClient.setQueryData(keys.transportFacts(current.id), { request: paidRequest(true), card: SETRAM, wilaya: null })
    queryClient.setQueryData(keys.accommodation(current.id), [{ id: 1 }])

    const model = await loadCartes({
      queryClient,
      locale: 'fr',
      store: selectionStore(),
      session: 'saved',
    })

    expect(model.kind).toBe('ready')
    if (model.kind !== 'ready') return
    expect(model.cards.transport?.payload).toBe(`/checkTransport/${current.uuid}`)
    // The SETRAM code is MESRS's own string, drawn as it was sent.
    expect(model.cards.setram?.payload).toBe(SETRAM.qrCode)
    expect(model.cards.setram?.expires).toBe(
      interpolate(messages.fr.cartes.setramCard.expires, { date: '30/06/2027' }),
    )
    expect(model.cards.accommodation?.payload).toBe(`checkHebergement/${current.uuid}`)
    for (const card of [model.cards.transport, model.cards.setram, model.cards.accommodation]) {
      expect(card?.qr?.size).toBeGreaterThanOrEqual(21)
    }
  })

  it('shows no transport card when MESRS says transport is not paid', async () => {
    const queryClient = savedCache()
    queryClient.setQueryData(keys.transportFacts(current.id), { request: paidRequest(false), card: null, wilaya: null })

    const model = await loadCartes({
      queryClient,
      locale: 'fr',
      store: selectionStore(),
      session: 'saved',
    })

    expect(model.kind === 'ready' && model.cards.transport).toBeNull()
  })

  it('prints the Registration number and the academic year of the selected enrollment', async () => {
    const queryClient = savedCache()
    queryClient.setQueryData(keys.enrollments(), [previous, withNumber(current, '202600000001')])

    const model = await loadCartes({
      queryClient,
      locale: 'fr',
      store: selectionStore(),
      session: 'saved',
    })

    expect(model.kind).toBe('ready')
    if (model.kind !== 'ready') return
    expect(model.enrollment?.registrationNumber).toBe('202600000001')
    expect(model.enrollment?.yearCode).toBe(CURRENT)
  })

  it('reads the establishment logo from the copy, and leaves the crest when there is none', async () => {
    const queryClient = savedCache()
    queryClient.setQueryData(keys.enrollments(), [previous, atEstablishment(current)])
    const withoutLogo = await loadCartes({
      queryClient,
      locale: 'fr',
      store: selectionStore(),
      session: 'saved',
    })
    expect(withoutLogo.kind === 'ready' && withoutLogo.logo).toBeNull()

    queryClient.setQueryData(keys.logo(3), LOGO)
    const withLogo = await loadCartes({
      queryClient,
      locale: 'fr',
      store: selectionStore(),
      session: 'saved',
    })
    expect(withLogo.kind === 'ready' && withLogo.logo).toBe(LOGO)
  })

  it('dates the Saved-copy banner from the cache, so the shell can show it', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
    const queryClient = savedCache()

    const model = await loadCartes({
      queryClient,
      locale: 'fr',
      store: selectionStore(),
      session: 'saved',
    })

    expect(savedCopyUpdatedAt(queryClient)).not.toBeNull()
    expect(model.savedAt).toBe(savedCopyUpdatedAt(queryClient))
    expect(savedCopyBannerText('fr', model.savedAt ?? 0)).toBe(
      interpolate(messages.fr.savedCopy.banner, {
        date: formatDate('fr', NOW),
      }),
    )
    vi.useRealTimers()
  })

  it('uses the persisted year selection for the enrollment it prints', async () => {
    const queryClient = savedCache()
    const store = selectionStore()
    await store.write({ uuid: UUID, diaId: previous.id, yearCode: previous.yearCode })

    const model = await loadCartes({
      queryClient,
      locale: 'fr',
      store,
      session: 'saved',
    })

    expect(model.kind).toBe('ready')
    if (model.kind !== 'ready') return
    expect(model.enrollment?.id).toBe(previous.id)
    expect(model.cards.inscription?.payload).toBe(`/checkInscription/${previous.uuid}`)
  })

  it('offers every enrolled year to the year picker, current first, with the selected one', async () => {
    const store = selectionStore()
    await store.write({ uuid: UUID, diaId: previous.id, yearCode: previous.yearCode })

    const model = await loadCartes({ queryClient: savedCache(), locale: 'fr', store, session: 'saved' })

    expect(model.kind).toBe('ready')
    if (model.kind !== 'ready') return
    expect(model.years.uuid).toBe(UUID)
    expect(model.years.options.map((option) => option.yearCode)).toEqual([CURRENT, previous.yearCode])
    expect(model.years.options[0]?.label).toBe('Informatique')
    expect(model.years.selectedDiaId).toBe(previous.id)
    expect(model.years.currentYearCode).toBe(CURRENT)
  })

  it('shows the no-enrollment gate with one action when the cache holds no enrollment', async () => {
    const queryClient = createQueryClient()
    queryClient.setQueryData(keys.enrollments(), [])
    queryClient.setQueryData(keys.currentYear(), academicYear())

    const model = await loadCartes({
      queryClient,
      locale: 'fr',
      store: selectionStore(),
      session: 'saved',
    })

    expect(model.kind).toBe('no-enrollment')
    if (model.kind !== 'no-enrollment') return
    expect(model.gate.message).toBe(
      interpolate(messages.fr.gates.noEnrollment, { year: CURRENT }),
    )
    expect(model.gate.action).toBe(messages.fr.gates.noEnrollmentAction)
    expect(model.gate.route).toBe('enrollments')
  })

  it('says the codes are not on this device yet when there is no copy at all', async () => {
    const model = await loadCartes({
      queryClient: createQueryClient(),
      locale: 'fr',
      store: selectionStore(),
      session: 'saved',
    })

    expect(model.kind).toBe('no-cache')
    if (model.kind !== 'no-cache') return
    expect(model.message).toBe(messages.fr.cartes.notCached)
    expect(model.action).toBe(messages.fr.cartes.openHome)
  })

  it('reads in Arabic, right to left', async () => {
    const model = await loadCartes({
      queryClient: savedCache(),
      locale: 'ar',
      store: selectionStore(),
      session: 'saved',
    })

    expect(model.dir).toBe('rtl')
    expect(model.title).toBe(messages.ar.cartes.title)
  })
})

describe('Cartes on a live session', () => {
  it('reads transport, SETRAM, accommodation and the logo itself, without an earlier Transport visit', async () => {
    const queryClient = savedCache()
    const { client, called } = liveClient({
      enrollments: [previous, withNumber(atEstablishment(current), '202600000001')],
      request: paidRequest(true),
      setram: SETRAM,
      accommodation: [{ id: 1, year: null }],
      logo: LOGO,
    })

    const model = await loadCartes({
      queryClient,
      locale: 'fr',
      store: selectionStore(),
      session: 'live',
      uuid: UUID,
      client,
    })

    expect(called).toEqual(
      expect.arrayContaining([
        'getEnrollments',
        'getTransportRequest',
        'getSetramCard',
        'listAccommodationRequests',
        'getEstablishmentLogo',
      ]),
    )
    expect(model.kind).toBe('ready')
    if (model.kind !== 'ready') return
    expect(model.logo).toBe(LOGO)
    // The enrollments are read fresh: they carry the Registration number a copy may lack.
    expect(model.enrollment?.registrationNumber).toBe('202600000001')
    expect(model.cards.transport).not.toBeNull()
    expect(model.cards.setram).not.toBeNull()
    expect(model.cards.accommodation).not.toBeNull()
  })

  it('opens on a fresh phone with no copy yet, from the live reads alone', async () => {
    const { client } = liveClient()

    const model = await loadCartes({
      queryClient: createQueryClient(),
      locale: 'fr',
      store: selectionStore(),
      session: 'live',
      uuid: UUID,
      client,
    })

    expect(model.kind).toBe('ready')
    if (model.kind !== 'ready') return
    expect(model.cards.inscription?.payload).toBe(`/checkInscription/${current.uuid}`)
    expect(model.cards.transport).toBeNull()
  })

  it('keeps the copy when the reads cannot reach MESRS, and shows only the cards it confirms', async () => {
    const queryClient = savedCache()
    queryClient.setQueryData(keys.transportFacts(current.id), { request: paidRequest(true), card: null, wilaya: null })
    const { client } = liveClient({ fail: true })

    const model = await loadCartes({
      queryClient,
      locale: 'fr',
      store: selectionStore(),
      session: 'live',
      uuid: UUID,
      client,
    })

    expect(model.kind).toBe('ready')
    if (model.kind !== 'ready') return
    expect(model.cards.inscription?.qr).not.toBeNull()
    expect(model.cards.transport?.payload).toBe(`/checkTransport/${current.uuid}`)
    expect(model.cards.setram).toBeNull()
    expect(model.cards.accommodation).toBeNull()
  })
})
