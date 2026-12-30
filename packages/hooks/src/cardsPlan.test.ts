import {
  asEnrollmentId,
  asEnrollmentUuid,
  asStudentUuid,
  type Enrollment,
  type SetramCard,
  type TransportRequest,
} from '@progres/client'
import {
  createQueryClient,
  createStudentKeys,
  createYearSelectionStore,
  readCardsCopy,
  refreshCards,
  type CardsClient,
} from '@progres/hooks'
import { describe, expect, it, vi } from 'vitest'

const STUDENT = asStudentUuid('0f8fad5b-d9cb-469f-a165-70867728950e')
const OTHER = '7c9e6679-7425-40de-944b-e07fc1f90ae7'
const CURRENT = '2025-2026'
const PAST = '2024-2025'

const enrollment = (id: number, yearCode: string): Enrollment =>
  ({
    id: asEnrollmentId(id),
    uuid: asEnrollmentUuid(`4f2a6b0c-1111-2222-3333-44445555${String(id).padStart(4, '0')}`),
    yearCode,
    establishmentId: null,
    program: { field: { fr: 'Informatique', ar: null } },
  }) as unknown as Enrollment

const CURRENT_ROW = enrollment(12, CURRENT)
const PAST_ROW = enrollment(7, PAST)
const REQUEST = { paid: true } as TransportRequest
const SETRAM: SetramCard = { qrCode: 'SETRAM-1', expiresAt: '2026-09-30' } as SetramCard

const memoryStore = () => {
  const values = new Map<string, string>()
  return createYearSelectionStore({
    store: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => void values.set(key, value),
      removeItem: (key) => void values.delete(key),
    },
  })
}

/** Every read the plan makes, each a spy; the cast keeps the fixtures to the fields Cartes reads. */
const spies = () => ({
  getEnrollments: vi.fn(async () => [CURRENT_ROW, PAST_ROW]),
  getCurrentYear: vi.fn(async () => ({ code: CURRENT })),
  getStudent: vi.fn(async () => null),
  getStudentPhoto: vi.fn(async () => null),
  getTransportRequest: vi.fn(async () => REQUEST),
  getSetramCard: vi.fn(async () => SETRAM),
  getRegistrationWilaya: vi.fn(async () => '16'),
  listAccommodationRequests: vi.fn(async () => [{ year: PAST }, { year: CURRENT }]),
})
const liveClient = () => spies() as unknown as ReturnType<typeof spies> & CardsClient

describe('the shared Cartes read plan', () => {
  it('reads a past year once and never refetches it (ADR 0006)', async () => {
    const queryClient = createQueryClient()
    const store = memoryStore()
    await store.write({ uuid: STUDENT, diaId: PAST_ROW.id, yearCode: PAST })
    const client = liveClient()

    await refreshCards({ queryClient, client, uuid: STUDENT, store })
    await refreshCards({ queryClient, client, uuid: STUDENT, store })

    expect(client.getSetramCard).toHaveBeenCalledTimes(1)
    expect(client.getTransportRequest).toHaveBeenCalledTimes(1)
    expect(client.listAccommodationRequests).toHaveBeenCalledTimes(1)
  })

  it('reads the current year afresh on every visit', async () => {
    const queryClient = createQueryClient()
    const store = memoryStore()
    const client = liveClient()

    await refreshCards({ queryClient, client, uuid: STUDENT, store })
    await refreshCards({ queryClient, client, uuid: STUDENT, store })

    expect(client.getSetramCard).toHaveBeenCalledTimes(2)
  })

  it('stores the Transport screen’s one entry and the selected year’s accommodation rows', async () => {
    const queryClient = createQueryClient()
    const store = memoryStore()

    await refreshCards({ queryClient, client: liveClient(), uuid: STUDENT, store })
    const keys = createStudentKeys(STUDENT)

    expect(queryClient.getQueryData(keys.transportFacts(CURRENT_ROW.id))).toEqual({
      request: REQUEST,
      card: SETRAM,
      wilaya: '16',
    })
    expect(queryClient.getQueryData(keys.accommodation(CURRENT_ROW.id))).toEqual([{ year: CURRENT }])
    const copy = await readCardsCopy({ queryClient, sessionUuid: STUDENT, store })
    expect(copy?.transport?.card).toEqual(SETRAM)
    expect(copy?.selected?.id).toBe(CURRENT_ROW.id)
  })

  it('refuses a copy owned by another student: no read, and nothing to show', async () => {
    const queryClient = createQueryClient()
    const theirs = createStudentKeys(OTHER)
    queryClient.setQueryData(theirs.enrollments(), [CURRENT_ROW])
    queryClient.setQueryData(theirs.transportFacts(CURRENT_ROW.id), { request: REQUEST, card: SETRAM, wilaya: null })
    const client = liveClient()

    const refreshed = await refreshCards({ queryClient, client, uuid: STUDENT, store: memoryStore() })

    expect(refreshed).toBe(false)
    expect(client.getEnrollments).not.toHaveBeenCalled()
    expect(await readCardsCopy({ queryClient, sessionUuid: STUDENT, store: memoryStore() })).toBeNull()
  })

  it('names nobody for a cache with no enrollments read yet', async () => {
    const queryClient = createQueryClient()
    queryClient.setQueryData(createStudentKeys(STUDENT).profile(), null)

    expect(await readCardsCopy({ queryClient, sessionUuid: null, store: memoryStore() })).toBeNull()
  })
})
