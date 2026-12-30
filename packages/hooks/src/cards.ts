import type {
  AcademicYear,
  Accommodation,
  Enrollment,
  ProgresClient,
  SetramCard,
  Student,
  StudentUuid,
  TransportRequest,
} from '@progres/client'
import type { QueryClient } from '@tanstack/query-core'
import { resolveFreshnessTier, staleTimeFor } from './freshness'
import { cacheOwner } from './isolation'
import { createStudentKeys, type QueryKey, type StudentKeys } from './keys'
import { shouldRetryQuery } from './queries'
import { forYear, orderEnrollments, resolveYearSelection, type YearSelectionStore } from './selection'
import { hasSetramCard, readTransportFacts, type TransportFacts } from './transportFacts'

export { hasSetramCard, readTransportFacts, type TransportFacts } from './transportFacts'

/** The three payloads the Cartes screen renders; a null is "do not show this code". */
export interface CardQrPayloads {
  readonly inscription: string | null
  readonly transport: string | null
  readonly accommodation: string | null
}

export interface CardQrOptions {
  /** The hébergement card is shown only when a cached accommodation record exists. */
  readonly hasAccommodation?: boolean
}

/**
 * The official app's payload forms (inventory, "QR contract", `docs/specs/qr-payloads.md`):
 * `/checkInscription/<dia.uuid>` and `/checkTransport/<dia.uuid>` are bundle literals. Each is
 * built from the enrollment's own uuid, never the numeric id.
 */
export const inscriptionPayload = (uuid: string): string => `/checkInscription/${uuid}`

/** The transport code; the official literal carries the leading slash too. */
export const transportPayload = (uuid: string): string => `/checkTransport/${uuid}`

/**
 * The accommodation code is an undocumented guess: the official app emits a literal with no
 * leading slash, and its argument was never captured. Do not change it without a scanner check.
 */
export const accommodationPayload = (uuid: string): string => `checkHebergement/${uuid}`

/** The three forms for one enrollment; a null uuid is "do not show this code". */
export function buildCardQrPayloads(
  enrollment: Pick<Enrollment, 'uuid'> | null | undefined,
  options: CardQrOptions = {},
): CardQrPayloads {
  const uuid = enrollment?.uuid ?? null
  if (uuid === null) {
    return { inscription: null, transport: null, accommodation: null }
  }
  return {
    inscription: inscriptionPayload(uuid),
    transport: transportPayload(uuid),
    accommodation: options.hasAccommodation === true ? accommodationPayload(uuid) : null,
  }
}

/** What MESRS answered about the cards beyond the student card; `undefined` is never read. */
export interface CardFacts {
  readonly transportRequest: Pick<TransportRequest, 'paid'> | null | undefined
  readonly setram: SetramCard | null | undefined
  readonly accommodation: readonly unknown[] | null | undefined
}

/** The cards an account has: a card it lacks is not shown, and nothing is guessed. */
export interface ConfirmedCards {
  readonly transport: boolean
  readonly setram: SetramCard | null
  readonly accommodation: boolean
}

export function confirmedCards(facts: CardFacts): ConfirmedCards {
  return {
    // The official app gates the bus feature on `transportPayed`; only a true answer is a card.
    transport: facts.transportRequest?.paid === true,
    setram: hasSetramCard(facts.setram) ? facts.setram : null,
    accommodation: Array.isArray(facts.accommodation) && facts.accommodation.length > 0,
  }
}

/** The live reads Cartes makes; each is optional, and one a client cannot make leaves the copy as it is. */
export type CardsClient = Partial<
  Pick<
    ProgresClient,
    | 'getEnrollments'
    | 'getCurrentYear'
    | 'getStudent'
    | 'getStudentPhoto'
    | 'getEstablishmentLogo'
    | 'getTransportRequest'
    | 'getSetramCard'
    | 'getRegistrationWilaya'
    | 'listAccommodationRequests'
  >
>

/** The cache calls the plan makes; the web's and the phone's QueryClient both answer them. */
type CardsQueryClient = Pick<QueryClient, 'getQueryData' | 'getQueryState' | 'getQueryCache' | 'fetchQuery'>

/** The student's years, current first, and the one the year picker selects. */
export interface CardsSelection {
  readonly ordered: Enrollment[]
  readonly currentYearCode: string | null
  readonly selected: Enrollment | null
}

async function cardsSelection(
  queryClient: CardsQueryClient,
  keys: StudentKeys,
  store: YearSelectionStore,
): Promise<CardsSelection> {
  const rows = queryClient.getQueryData<readonly Enrollment[]>(keys.enrollments()) ?? []
  const currentYear = queryClient.getQueryData<Pick<AcademicYear, 'code'> | null>(keys.currentYear())
  const currentYearCode = currentYear?.code ?? null
  const ordered = orderEnrollments([...rows], currentYearCode)
  const stored = await store.read(keys.uuid)
  const selection = resolveYearSelection({ uuid: keys.uuid, enrollments: ordered, currentYearCode, stored })
  const selected =
    selection === null ? null : (ordered.find((entry) => entry.id === selection.diaId) ?? null)
  return { ordered, currentYearCode, selected }
}

/**
 * The keys of the one student the cache belongs to, or `null`. The owner is read from the cache
 * itself (ADR 0004), never chosen by a caller: a session that names another student is a wipe that
 * was missed, so that copy is refused too.
 */
function ownKeys(queryClient: CardsQueryClient, sessionUuid: string | null): StudentKeys | null {
  const owner = cacheOwner(queryClient)
  if (owner.kind === 'mixed') return null
  const student =
    owner.kind === 'student' ? owner.uuid : sessionUuid === null ? null : sessionUuid.toLowerCase()
  if (student === null) return null
  if (sessionUuid !== null && student !== sessionUuid.toLowerCase()) return null
  try {
    return createStudentKeys(student)
  } catch {
    return null
  }
}

/**
 * A visit reads the current year's cards afresh; a past year's cannot change, so they are Settled
 * and never refetched (ADR 0006). The tier waits for the current year: unknown, the visit reads.
 */
const cardsStaleTime = (yearCode: string | null, currentYearCode: string | null): number =>
  resolveFreshnessTier('live', yearCode, currentYearCode) === 'settled' ? staleTimeFor('settled') : 0

/**
 * The reads a live visit to Cartes makes, written into the app's cache: fresh enrollments (they
 * carry the Registration number), the current year, the profile and photo, then the Transport
 * screen's entry, the selected year's accommodation rows and the logo for the selected enrollment.
 * A copy that is not this student's is refused before any read (`false`). Every read is its own:
 * a failed one leaves the copy as it was.
 */
export async function refreshCards(input: {
  readonly queryClient: CardsQueryClient
  readonly client: CardsClient
  /** The live session's student. */
  readonly uuid: string
  readonly store: YearSelectionStore
}): Promise<boolean> {
  const { queryClient, client } = input
  const keys = ownKeys(queryClient, input.uuid)
  if (keys === null) return false
  const uuid = keys.uuid
  const slow = staleTimeFor('slow')
  const read = async <T>(key: QueryKey, fetch: (() => Promise<T>) | undefined, staleTime: number) => {
    if (fetch === undefined) return
    try {
      await queryClient.fetchQuery({ queryKey: key, queryFn: fetch, staleTime, retry: shouldRetryQuery })
    } catch {
      // A failed read keeps the answer the copy already holds.
    }
  }

  const { getEnrollments, getCurrentYear, getStudent, getStudentPhoto } = client
  await Promise.all([
    read(keys.enrollments(), getEnrollments && (() => getEnrollments(uuid)), 0),
    read(keys.currentYear(), getCurrentYear && (() => getCurrentYear()), slow),
    read(keys.profile(), getStudent && (() => getStudent(uuid)), slow),
    read(keys.photo(), getStudentPhoto && (() => getStudentPhoto(uuid)), slow),
  ])

  const { selected, currentYearCode } = await cardsSelection(queryClient, keys, input.store)
  if (selected === null) return true
  const diaId = selected.id
  const yearCode = selected.yearCode
  const establishmentId = selected.establishmentId
  const settledOrFresh = cardsStaleTime(yearCode, currentYearCode)
  const { getTransportRequest, getSetramCard, getRegistrationWilaya, listAccommodationRequests, getEstablishmentLogo } =
    client
  const transport =
    getTransportRequest === undefined || getSetramCard === undefined || getRegistrationWilaya === undefined
      ? undefined
      : () => readTransportFacts({ getTransportRequest, getSetramCard, getRegistrationWilaya }, uuid, diaId)
  await Promise.all([
    read(keys.transportFacts(diaId), transport, settledOrFresh),
    read(
      keys.accommodation(diaId),
      // MESRS lists every year in one answer; the key holds the selected year's, as Hébergement does.
      listAccommodationRequests &&
        (async () => forYear(await listAccommodationRequests(uuid), yearCode)),
      settledOrFresh,
    ),
    typeof establishmentId === 'number'
      ? read(keys.logo(establishmentId), getEstablishmentLogo && (() => getEstablishmentLogo(establishmentId)), slow)
      : Promise.resolve(),
  ])
  return true
}

/** One enrollment's cards as the copy holds them. Nothing here comes off the wire. */
export interface CardsCopy {
  /** The student the copy belongs to; the year picker writes its selection under it. */
  readonly studentUuid: StudentUuid
  /** The student's years, current first; empty is "no enrollment". */
  readonly enrollments: readonly Enrollment[]
  readonly currentYearCode: string | null
  readonly selected: Enrollment | null
  readonly student: Student | null
  readonly photo: string | null
  /** The establishment's logo as a `data:` URL; `null` prints the ministry crest. */
  readonly logo: string | null
  readonly accommodation: readonly Accommodation[]
  /** What the last read of Transport left; `null` when it was never read for this enrollment. */
  readonly transport: TransportFacts | null
  /** The oldest answer the copy shows, the date a cached-data banner prints; `null` when none has one. */
  readonly fetchedAt: number | null
  /** True when the last read of any answer the copy shows failed, so it is older than the visit. */
  readonly failed: boolean
}

/**
 * The copy of the cache's own student, or `null` when the device holds none: no enrollments read
 * yet, a cache of several students, or one that is not the session's (`sessionUuid`, a mismatch
 * guard only; `null` in a Saved copy, where the cache names its student).
 */
export async function readCardsCopy(input: {
  readonly queryClient: CardsQueryClient
  readonly sessionUuid: string | null
  readonly store: YearSelectionStore
}): Promise<CardsCopy | null> {
  const { queryClient } = input
  const keys = ownKeys(queryClient, input.sessionUuid)
  if (keys === null) return null
  if (queryClient.getQueryData(keys.enrollments()) === undefined) return null
  const { ordered, currentYearCode, selected } = await cardsSelection(queryClient, keys, input.store)
  const at = <T>(key: QueryKey): T | undefined => queryClient.getQueryData<T>(key)
  const accommodation = selected === null ? null : at<readonly Accommodation[] | null>(keys.accommodation(selected.id))
  const establishmentId = selected?.establishmentId
  const shown: QueryKey[] = [keys.enrollments(), keys.currentYear(), keys.profile(), keys.photo()]
  if (selected !== null) shown.push(keys.transportFacts(selected.id), keys.accommodation(selected.id))
  if (typeof establishmentId === 'number') shown.push(keys.logo(establishmentId))
  const states = shown.map((key) => queryClient.getQueryState(key)).filter((state) => state !== undefined)
  const dates = states
    .filter((state) => state.data !== undefined && state.dataUpdatedAt > 0)
    .map((state) => state.dataUpdatedAt)
  return {
    studentUuid: keys.uuid,
    enrollments: ordered,
    currentYearCode,
    selected,
    student: at<Student | null>(keys.profile()) ?? null,
    photo: at<string | null>(keys.photo()) ?? null,
    logo: typeof establishmentId === 'number' ? (at<string | null>(keys.logo(establishmentId)) ?? null) : null,
    accommodation: Array.isArray(accommodation) ? accommodation : [],
    transport: selected === null ? null : (at<TransportFacts | null>(keys.transportFacts(selected.id)) ?? null),
    fetchedAt: dates.length === 0 ? null : Math.min(...dates),
    failed: states.some((state) => state.status === 'error'),
  }
}

/** The cards a copy confirms: a card the account lacks is not shown, and nothing is guessed. */
export const confirmedCardsOf = (copy: CardsCopy): ConfirmedCards =>
  confirmedCards({
    transportRequest: copy.transport?.request,
    setram: copy.transport?.card,
    accommodation: copy.accommodation,
  })
