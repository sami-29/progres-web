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
import { loadCartes } from './cartes'

const keys = createStudentKeys(UUID)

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

describe('Cartes in the Saved copy', () => {
  it('renders the three stacked cards and their QR codes with zero client calls', async () => {
    const queryClient = savedCache()
    queryClient.setQueryData(keys.accommodation(current.id), [{ id: 1 }])
    const fetches = watchFetches(queryClient)
    const queriesBefore = queryClient.getQueryCache().getAll().length

    const model = await loadCartes({
      queryClient,
      locale: 'fr',
      store: selectionStore(),
      session: 'saved',
      matricule: null,
    })

    // A Saved copy fires no request: not one query was fetched or added.
    expect(fetches).toEqual([])
    expect(queryClient.getQueryCache().getAll().length).toBe(queriesBefore)

    expect(model.kind).toBe('ready')
    if (model.kind !== 'ready') return
    expect(model.cards.map((card) => card.kind)).toEqual([
      'inscription',
      'accommodation',
      'transport',
    ])
    const inscription = model.cards[0]
    const accommodation = model.cards[1]
    const transport = model.cards[2]
    expect(inscription?.payload).toBe(`/checkInscription/${current.uuid}`)
    expect(transport?.payload).toBe(`/checkTransport/${current.uuid}`)
    expect(accommodation?.payload).toBe(`checkHebergement/${current.uuid}`)
    // The payload is only useful if it becomes a scannable symbol on screen.
    for (const card of model.cards) {
      expect(card.qr, card.kind).not.toBeNull()
      expect(card.qr?.size, card.kind).toBeGreaterThanOrEqual(21)
      expect(card.qr?.modules.some(Boolean), card.kind).toBe(true)
    }
    expect(model.cards.map((card) => card.title)).toEqual([
      messages.fr.cartes.inscription.title,
      messages.fr.cartes.accommodation.title,
      messages.fr.cartes.transport.title,
    ])
    expect(model.cards.map((card) => card.instruction)).toEqual([
      messages.fr.cartes.scan,
      messages.fr.cartes.scan,
      messages.fr.cartes.scan,
    ])
  })

  it('dates the Saved-copy banner from the cache, so the shell can show it', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
    const queryClient = savedCache()

    const model = await loadCartes({
      queryClient,
      locale: 'fr',
      store: selectionStore(),
      session: 'saved',
      matricule: null,
    })

    expect(savedCopyUpdatedAt(queryClient)).not.toBeNull()
    expect(model.savedAt).toBe(savedCopyUpdatedAt(queryClient))
    expect(savedCopyBannerText('fr', model.savedAt ?? 0)).toBe(
      interpolate(messages.fr.savedCopy.banner, {
        date: formatDate('fr', NOW),
      }),
    )
    expect(messages.fr.savedCopy.signIn.length).toBeGreaterThan(0)
    vi.useRealTimers()
  })

  it('says there is no accommodation record instead of inventing a code', async () => {
    const queryClient = savedCache()
    queryClient.setQueryData(keys.accommodation(current.id), [])

    const model = await loadCartes({
      queryClient,
      locale: 'fr',
      store: selectionStore(),
      session: 'saved',
      matricule: null,
    })

    expect(model.kind).toBe('ready')
    if (model.kind !== 'ready') return
    const accommodation = model.cards.find((card) => card.kind === 'accommodation')
    expect(accommodation?.payload).toBeNull()
    expect(accommodation?.qr).toBeNull()
    expect(accommodation?.unavailable).toBe(messages.fr.cartes.accommodation.none)
  })

  it('uses the persisted year selection for the enrolment it prints', async () => {
    const queryClient = savedCache()
    const store = selectionStore()
    await store.write({ uuid: UUID, diaId: previous.id, yearCode: previous.yearCode })

    const model = await loadCartes({
      queryClient,
      locale: 'fr',
      store,
      session: 'saved',
      matricule: null,
    })

    expect(model.kind).toBe('ready')
    if (model.kind !== 'ready') return
    expect(model.enrollment?.id).toBe(previous.id)
    expect(model.cards[0]?.payload).toBe(`/checkInscription/${previous.uuid}`)
  })

  it('shows the no-enrolment gate with one action when the cache holds no enrolment', async () => {
    const queryClient = createQueryClient()
    queryClient.setQueryData(keys.enrollments(), [])
    queryClient.setQueryData(keys.currentYear(), academicYear())

    const model = await loadCartes({
      queryClient,
      locale: 'fr',
      store: selectionStore(),
      session: 'saved',
      matricule: null,
    })

    expect(model.kind).toBe('no-enrolment')
    if (model.kind !== 'no-enrolment') return
    expect(model.gate.message).toBe(
      interpolate(messages.fr.gates.noEnrolment, { year: CURRENT }),
    )
    expect(model.gate.action).toBe(messages.fr.gates.noEnrolmentAction)
    expect(model.gate.route).toBe('enrollments')
  })

  it('says the codes are not on this device yet when there is no copy at all', async () => {
    const model = await loadCartes({
      queryClient: createQueryClient(),
      locale: 'fr',
      store: selectionStore(),
      session: 'saved',
      matricule: null,
    })

    expect(model.kind).toBe('no-cache')
    if (model.kind !== 'no-cache') return
    expect(model.message).toBe(messages.fr.cartes.notCached)
    expect(model.action).toBe(messages.fr.cartes.openHome)
  })

  it('still reads the copy, without a request, while a live session is offline', async () => {
    const queryClient = savedCache()
    const fetches = watchFetches(queryClient)

    const model = await loadCartes({
      queryClient,
      locale: 'fr',
      store: selectionStore(),
      session: 'live',
      matricule: identityMatricule,
    })

    expect(fetches).toEqual([])
    expect(model.kind).toBe('ready')
    if (model.kind !== 'ready') return
    expect(model.matricule).toBe(identityMatricule)
    expect(model.cards[0]?.qr).not.toBeNull()
  })

  it('reads in Arabic, right to left', async () => {
    const model = await loadCartes({
      queryClient: savedCache(),
      locale: 'ar',
      store: selectionStore(),
      session: 'saved',
      matricule: null,
    })

    expect(model.dir).toBe('rtl')
    expect(model.title).toBe(messages.ar.cartes.title)
  })
})

const identityMatricule = '2026 16 0481742'
