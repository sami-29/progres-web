import {
  type Accommodation,
  type AcademicYear,
  type Enrollment,
  type ProgresClient,
  type LocalizedText,
  type SessionIdentity,
  type SetramCard,
  type Student,
  type StudentUuid,
  type TransportRequest,
} from '@progres/client'
import {
  browserKeyValueStore,
  createStudentKeys,
  createYearSelectionStore,
  isNoStudentKey,
  orderEnrollments,
  QUERY_KEY_PREFIX,
  resolveYearSelection,
  staleTimeFor,
  type QueryClient,
  type QueryKey,
  type StudentKeys,
  type YearSelection,
  type YearSelectionStore,
} from '@progres/hooks/cache'
import { interpolate, pickLocalized, type Locale } from '@progres/i18n'
import { readableDate } from './readableDate'
import { messages } from '../copy'
import { useEffect, useRef, useState } from 'preact/hooks'
import { accommodationPayload, inscriptionPayload, transportPayload } from '@progres/hooks'
import { qrDataUrl } from '../qr'
import { href as screenHref } from '../routes'
import { bootScreen, type Boot, type UnreadableBoot } from '../session/boot'
import type { CguClient } from './CguGate'
import {
  createReadOnlyQueryCache,
  type ReadOnlyQueryCache,
} from '../session/queryCache'
import { readWebQuery } from './queryState'
import { hasSetramCard } from './setramCard'
import { StudentCard } from './StudentCard'
import { TransportCard } from './TransportCard'
import { YearBar } from './YearBar'
import { frameFor, SCREEN_CLASS } from './ScreenFrame'

/**
 * Cartes declares the contract's states that apply: no Loading and no Error, because a card that
 * cannot be confirmed is simply not shown. Saved copy is the mobile Saved copy only; the web
 * screen never fakes it.
 */
export const CARTES_STATES = ['ready', 'gated'] as const

/**
 * The reads Cartes makes when it is online. Each is optional: a client that cannot answer one
 * leaves that card to the persisted copy, which is all an offline visit has.
 */
export type CartesLiveReads = Partial<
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

/** The local session read every screen starts with, and the optional live reads. */
export interface CartesClient extends CartesLiveReads {
  restore(): Promise<SessionIdentity | null>
}

export interface CartesProps {
  locale: Locale
  /** Where a student with no session goes; defaults to this locale's Connexion. */
  signIn?: string
  /** Injected in tests; the page uses the real cookie-auth client. */
  client?: CartesClient
  /** Injected in tests; the page lets the screen create its own gate client. */
  readonly gateClient?: CguClient | null
  /** Injected in tests; the page reads the persisted copy from IndexedDB. */
  cache?: ReadOnlyQueryCache
  /** Injected in tests; the page uses the persisted year selection in `localStorage`. */
  store?: YearSelectionStore
  /** Injected in tests; the page reads `navigator.onLine`. */
  isOnline?: () => boolean
  /** Injected in tests; the page lets the browser navigate. */
  onLeave?: (href: string) => void
  /** Injected in tests; the page draws the QR with `qrcode` as an SVG data URL. */
  renderQr?: (payload: string) => Promise<string>
}

const QR_KEYS = ['inscription', 'accommodation', 'transport', 'setram'] as const
type QrKey = (typeof QR_KEYS)[number]
/** `undefined` is a code still being drawn, `null` one that could not be. */
type Qr = Partial<Record<QrKey, string | null>>

/** What the Transport screen stores under `keys.transport`: the same three reads, in one entry. */
interface TransportEntry {
  readonly request: TransportRequest | null
  readonly card: SetramCard | null
  readonly wilaya: string | null
}

const label = (text: LocalizedText | null, locale: Locale): string =>
  pickLocalized(text, locale) ?? ''

/** One enrolment's facts, read back from the persisted copy. Nothing here came off the wire. */
interface CachedCopy {
  /** The student the copy belongs to; the year picker writes its selection under it. */
  readonly studentUuid: StudentUuid
  readonly enrollments: readonly Enrollment[]
  readonly currentYearCode: string | null
  readonly student: Student | null
  readonly photo: string | null
  readonly logo: string | null
  readonly selected: Enrollment | null
  readonly accommodation: readonly Accommodation[]
  /** What the last read of Transport left; `null` when it was never read for this enrolment. */
  readonly transport: TransportEntry | null
}

type CartesModel =
  | { readonly kind: 'no-cache' }
  | { readonly kind: 'no-enrolment'; readonly yearCode: string | null }
  | { readonly kind: 'ready'; readonly data: CachedCopy }

type Payloads = Record<QrKey, string | null>

/**
 * Whose copy the cache holds, read from the cache itself (ADR 0004) and never selected by a
 * caller's uuid. A cache holding two students, or a key that is not a student key, names nobody.
 */
type CacheOwner =
  | { readonly kind: 'empty' }
  | { readonly kind: 'student'; readonly uuid: string }
  | { readonly kind: 'mixed' }

const ownerOf = (queryClient: QueryClient): CacheOwner => {
  let student: string | null = null
  for (const query of queryClient.getQueryCache().getAll()) {
    const key: unknown = query.queryKey
    if (!Array.isArray(key) || key[0] !== QUERY_KEY_PREFIX || typeof key[1] !== 'string') {
      return { kind: 'mixed' }
    }
    // A disabled placeholder key names no student; it is not evidence of a mixed cache.
    if (isNoStudentKey(key)) continue
    if (student === null) student = key[1]
    else if (student !== key[1]) return { kind: 'mixed' }
  }
  return student === null ? { kind: 'empty' } : { kind: 'student', uuid: student }
}

/**
 * The one student the hydrated cache belongs to, or `null`. A live session that names another
 * student is a wipe that was missed, so that copy is refused too.
 */
const cachedStudentOf = (queryClient: QueryClient, sessionUuid: string | null): string | null => {
  const owner = ownerOf(queryClient)
  if (owner.kind !== 'student') return null
  if (sessionUuid !== null && owner.uuid !== sessionUuid.toLowerCase()) return null
  return owner.uuid
}

const selectionOf = async (input: {
  readonly keys: StudentKeys
  readonly queryClient: QueryClient
  readonly store: YearSelectionStore
}): Promise<{
  readonly ordered: Enrollment[]
  readonly currentYearCode: string | null
  readonly selected: Enrollment | null
}> => {
  const rows = input.queryClient.getQueryData<Enrollment[]>(input.keys.enrollments()) ?? []
  const currentYear =
    input.queryClient.getQueryData<AcademicYear | null>(input.keys.currentYear()) ?? null
  const currentYearCode = currentYear?.code ?? null
  const ordered = orderEnrollments(rows, currentYearCode)
  const stored = await input.store.read(input.keys.uuid)
  const selection = resolveYearSelection({
    uuid: input.keys.uuid,
    enrollments: ordered,
    currentYearCode,
    stored,
  })
  const selected =
    selection === null ? null : (ordered.find((entry) => entry.id === selection.diaId) ?? null)
  return { ordered, currentYearCode, selected }
}

/**
 * The persisted copy of the student's own keys, or `null` when this device holds none. A copy
 * that belongs to another uuid is never read, even if a wipe was missed.
 */
const readCachedCopy = async (input: {
  readonly queryClient: QueryClient
  /** Only a mismatch guard: the copy's owner is the cache's, never this argument. */
  readonly sessionUuid: string | null
  readonly store: YearSelectionStore
}): Promise<CachedCopy | null> => {
  const student = cachedStudentOf(input.queryClient, input.sessionUuid)
  if (student === null) return null

  let keys: StudentKeys
  try {
    keys = createStudentKeys(student)
  } catch {
    return null
  }
  const { ordered, currentYearCode, selected } = await selectionOf({
    keys,
    queryClient: input.queryClient,
    store: input.store,
  })
  const at = <T,>(key: QueryKey): T | undefined =>
    input.queryClient.getQueryData<T>(key)

  const accommodation =
    selected === null ? null : (at<readonly Accommodation[] | null>(keys.accommodation(selected.id)) ?? null)
  const transport =
    selected === null ? null : (at<TransportEntry | null>(keys.transport(selected.id)) ?? null)
  const establishmentId = selected?.establishmentId

  return {
    studentUuid: keys.uuid,
    enrollments: ordered,
    currentYearCode,
    student: at<Student>(keys.profile()) ?? null,
    photo: at<string | null>(keys.photo()) ?? null,
    logo:
      typeof establishmentId === 'number'
        ? (at<string | null>(keys.logo(establishmentId)) ?? null)
        : null,
    selected,
    accommodation: Array.isArray(accommodation) ? accommodation : [],
    transport,
  }
}

/**
 * The reads a visit to Cartes makes when it is online, written into the page's copy. Every read is
 * its own: a failure leaves the persisted answer in place, and the screen shows only what it can
 * still confirm. The copy is refused first when it is not this student's.
 */
const refreshCopy = async (input: {
  readonly client: CartesClient
  readonly identity: SessionIdentity
  readonly cache: ReadOnlyQueryCache
  readonly store: YearSelectionStore
}): Promise<void> => {
  const { client, identity, cache } = input
  const queryClient = cache.queryClient
  const owner = ownerOf(queryClient)
  if (owner.kind === 'mixed') return
  if (owner.kind === 'student' && owner.uuid !== identity.uuid.toLowerCase()) return

  const keys = createStudentKeys(identity.uuid)
  const slow = staleTimeFor('slow')
  /** One read through the page's copy; a read this client cannot make, or a failed one, changes nothing. */
  const read = async <T,>(
    key: QueryKey | null,
    fn: (() => Promise<T>) | null,
    staleTime: number,
  ): Promise<void> => {
    if (key === null || fn === null) return
    await readWebQuery(queryClient, key, fn, staleTime)
  }

  // The enrolments always come fresh: they carry the Registration number, and a copy cached
  // before it was read has none.
  await Promise.all([
    read(
      keys.enrollments(),
      client.getEnrollments === undefined ? null : () => client.getEnrollments!(identity.uuid),
      0,
    ),
    read(
      keys.currentYear(),
      client.getCurrentYear === undefined ? null : () => client.getCurrentYear!(),
      slow,
    ),
    read(
      keys.profile(),
      client.getStudent === undefined ? null : () => client.getStudent!(identity.uuid),
      slow,
    ),
    read(
      keys.photo(),
      client.getStudentPhoto === undefined ? null : () => client.getStudentPhoto!(identity.uuid),
      slow,
    ),
  ])

  const { selected } = await selectionOf({ keys, queryClient, store: input.store })
  if (selected !== null) {
    const diaId = selected.id
    const establishmentId = selected.establishmentId
    await Promise.all([
      read(
        keys.transport(diaId),
        client.getTransportRequest === undefined ||
          client.getSetramCard === undefined ||
          client.getRegistrationWilaya === undefined
          ? null
          : async (): Promise<TransportEntry> => {
              const [request, card, wilaya] = await Promise.all([
                client.getTransportRequest!(identity.uuid, diaId),
                client.getSetramCard!(identity.uuid, diaId),
                client.getRegistrationWilaya!(diaId),
              ])
              return { request, card, wilaya }
            },
        0,
      ),
      read(
        keys.accommodation(diaId),
        client.listAccommodationRequests === undefined
          ? null
          : () => client.listAccommodationRequests!(identity.uuid),
        0,
      ),
      read(
        typeof establishmentId === 'number' ? keys.logo(establishmentId) : null,
        typeof establishmentId !== 'number' || client.getEstablishmentLogo === undefined
          ? null
          : () => client.getEstablishmentLogo!(establishmentId),
        slow,
      ),
    ])
  }

  try {
    await cache.flush()
  } catch {
    // An unwritable store costs only the next offline visit; this page already has the answers.
  }
}

/** The cards a copy confirms: a card the account lacks is not shown, and nothing is guessed. */
interface Confirmed {
  readonly transport: boolean
  readonly setram: SetramCard | null
  readonly accommodation: boolean
}

const confirmedOf = (data: CachedCopy): Confirmed => ({
  // The official app gates the bus feature on `transportPayed`; only a true answer is a card.
  transport: data.transport?.request?.paid === true,
  setram: hasSetramCard(data.transport?.card) ? data.transport.card : null,
  accommodation: data.accommodation.length > 0,
})

/** Every payload is built from the enrolment's own uuid; a missing uuid means no code at all. */
const payloadsOf = (data: CachedCopy, confirmed: Confirmed): Payloads => {
  const uuid = data.selected?.uuid ?? null
  return {
    inscription: uuid === null ? null : inscriptionPayload(uuid),
    accommodation: uuid === null || !confirmed.accommodation ? null : accommodationPayload(uuid),
    transport: uuid === null || !confirmed.transport ? null : transportPayload(uuid),
    // The SETRAM code is MESRS's own string, drawn as it was sent.
    setram: confirmed.setram?.qrCode ?? null,
  }
}


/**
 * Cartes: the Student card, the Transport card, the SETRAM card and the accommodation card, each
 * only when MESRS confirms the student has it. Online it reads what it needs itself; offline it
 * shows the persisted copy.
 */
export function Cartes(props: CartesProps) {
  const frame = frameFor('cartes', 'stack', messages[props.locale].cartes.title)
  // A store that cannot answer is not a network failure: the persisted copy still renders.
  return bootScreen<CartesClient>(
    props,
    { frame, unreadable: (boot) => <CartesBody {...props} boot={boot} /> },
    (boot) => <CartesBody {...props} boot={boot} />,
  )
}

function CartesBody(
  props: CartesProps & { readonly boot: Boot<CartesClient> | UnreadableBoot<CartesClient> },
) {
  const locale = props.locale
  const copy = messages[locale]
  const self = copy.cartes

  const createdCache = useRef<ReadOnlyQueryCache | null>(null)
  const cache = (): ReadOnlyQueryCache => {
    if (props.cache !== undefined) return props.cache
    createdCache.current ??= createReadOnlyQueryCache()
    return createdCache.current
  }

  const createdStore = useRef<YearSelectionStore | null>(null)
  const selectionStore = (): YearSelectionStore => {
    if (props.store !== undefined) return props.store
    createdStore.current ??= createYearSelectionStore({ store: browserKeyValueStore() })
    return createdStore.current
  }

  const [model, setModel] = useState<CartesModel | null>(null)
  /** Bumped when the year picker writes a new selection: the cards are read again for it. */
  const [reads, setReads] = useState(0)
  const [qr, setQr] = useState<Qr>({})

  const renderQr = props.renderQr ?? qrDataUrl
  const renderQrRef = useRef(renderQr)
  renderQrRef.current = renderQr

  useEffect(() => {
    let cancelled = false
    const settle = (data: CachedCopy | null): void => {
      if (cancelled) return
      if (data === null) setModel({ kind: 'no-cache' })
      else if (data.enrollments.length === 0) {
        setModel({ kind: 'no-enrolment', yearCode: data.currentYearCode })
      } else setModel({ kind: 'ready', data })
    }
    const load = async (): Promise<void> => {
      const identity: SessionIdentity | null = props.boot.identity
      try {
        await cache().hydrate()
      } catch {
        // An unreadable store is no copy, not a screen failure.
      }
      const readCopy = async (): Promise<CachedCopy | null> => {
        try {
          return await readCachedCopy({
            queryClient: cache().queryClient,
            sessionUuid: identity === null ? null : identity.uuid,
            store: selectionStore(),
          })
        } catch {
          return null
        }
      }

      const first = await readCopy()
      const live = props.boot.online && identity !== null
      // With a copy on the device, show it now and update it as the live reads land; without one,
      // the screen waits for them, because nothing is confirmed yet.
      if (first !== null || !live) settle(first)
      if (!live) return
      try {
        await refreshCopy({
          client: props.boot.client,
          identity,
          cache: cache(),
          store: selectionStore(),
        })
      } catch {
        // A failed read leaves the copy as it was.
      }
      settle(await readCopy())
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [reads])

  const chooseYear = (selection: YearSelection): void => {
    void selectionStore()
      .write(selection)
      .then(() => setReads((count) => count + 1))
  }

  const data = model !== null && model.kind === 'ready' ? model.data : null
  const confirmed = data === null ? null : confirmedOf(data)
  const payloads = data === null || confirmed === null ? null : payloadsOf(data, confirmed)
  const payloadKey =
    payloads === null ? '' : QR_KEYS.map((key) => payloads[key] ?? '').join('\u0000')

  useEffect(() => {
    setQr({})
    if (payloads === null) return
    let cancelled = false
    for (const key of QR_KEYS) {
      const payload = payloads[key]
      if (payload === null) continue
      void renderQrRef
        .current(payload)
        .then((svg) => {
          if (!cancelled) setQr((current) => ({ ...current, [key]: svg }))
        })
        .catch(() => {
          if (!cancelled) setQr((current) => ({ ...current, [key]: null }))
        })
    }
    return () => {
      cancelled = true
    }
  }, [payloadKey])

  const stateKind = model === null ? null : model.kind === 'ready' ? 'ready' : 'gated'
  const gate = model === null || model.kind === 'ready' ? null : model.kind

  /** A code is pending while its payload is known and its picture has not come back. */
  const qrFor = (key: QrKey): string | null | undefined =>
    payloads === null || payloads[key] === null ? null : qr[key]

  const panel = (
    key: 'accommodation' | 'setram',
    title: string,
    alt: string,
    detail: string | null,
  ) => {
    const payload = payloads === null ? null : payloads[key]
    const picture = qrFor(key)
    return (
      <section class="cartes-panel" data-card={key} aria-labelledby={`cartes-${key}`}>
        <div class="cartes-panel-qr">
          {payload === null ? (
            <p class="cartes-panel-none" data-no-qr="">
              {self.codeUnavailable}
            </p>
          ) : picture === undefined || picture === null ? (
            <span class="cartes-panel-pending" aria-hidden="true" />
          ) : (
            <img data-qr="" src={picture} alt={alt} />
          )}
        </div>
        <div class="cartes-panel-body">
          <h2 id={`cartes-${key}`}>{title}</h2>
          {detail === null ? null : <p class="cartes-panel-detail">{detail}</p>}
        </div>
      </section>
    )
  }

  const student = data === null ? null : data.student
  const enrollment = data === null ? null : data.selected

  return (
    <main
      class={SCREEN_CLASS.cartes}
      data-state={stateKind ?? undefined}
      data-states={CARTES_STATES.join(' ')}
      data-gate={gate ?? undefined}
      aria-busy={model === null ? 'true' : 'false'}
    >
      <div class="cartes-inner">
        <h1 class="cartes-title">{self.title}</h1>

        {model !== null && model.kind === 'ready' && (
          <YearBar
            locale={locale}
            uuid={model.data.studentUuid}
            enrollments={model.data.enrollments.map((entry) => ({
              diaId: entry.id,
              yearCode: entry.yearCode,
              label: label(entry.program.field, locale),
            }))}
            currentYearCode={model.data.currentYearCode}
            selected={
              model.data.selected === null
                ? null
                : {
                    uuid: model.data.studentUuid,
                    diaId: model.data.selected.id,
                    yearCode: model.data.selected.yearCode,
                  }
            }
            onSelect={chooseYear}
            enrollmentsHref={screenHref(locale, 'enrollments')}
          />
        )}

        {model === null && (
          <div class="screen-loading" data-skeleton="home">
            <span class="screen-loading-title" data-placeholder="true" aria-hidden="true" />
            <span class="screen-loading-card" data-placeholder="true" aria-hidden="true" />
          </div>
        )}

        {model !== null && model.kind === 'no-enrolment' && (
          <section class="cartes-gate" data-gate="no-enrolment">
            <p>
              {model.yearCode === null
                ? copy.gates.noEnrolmentNoYear
                : interpolate(copy.gates.noEnrolment, { year: model.yearCode })}
            </p>
            <a href={screenHref(locale, 'enrollments')}>{copy.gates.noEnrolmentAction}</a>
          </section>
        )}

        {model !== null && model.kind === 'no-cache' && (
          <section class="cartes-gate" data-gate="no-cache">
            <p>{self.notCached}</p>
            <a href={screenHref(locale, 'home')}>{self.openHome}</a>
          </section>
        )}

        {data !== null && confirmed !== null && (
          <div class="cartes-stack">
            <section class="cartes-card" data-card="inscription" aria-labelledby="cartes-inscription">
              <h2 id="cartes-inscription">{copy.accueil.card.label}</h2>
              <StudentCard
                locale={locale}
                student={student}
                enrollment={enrollment}
                photo={data.photo}
                logo={data.logo}
                qr={qrFor('inscription')}
              />
            </section>

            {confirmed.transport && (
              <section class="cartes-card" data-card="transport" aria-labelledby="cartes-transport">
                <h2 id="cartes-transport">{self.transportCard.title}</h2>
                <TransportCard
                  locale={locale}
                  student={student}
                  enrollment={enrollment}
                  qr={qrFor('transport')}
                />
              </section>
            )}

            {confirmed.setram !== null &&
              panel(
                'setram',
                self.setramCard.title,
                self.setramCard.qrAlt,
                confirmed.setram.expiresAt === null
                  ? null
                  : interpolate(self.setramCard.expires, {
                      date: readableDate(confirmed.setram.expiresAt, locale, 'numeric'),
                    }),
              )}

            {confirmed.accommodation &&
              panel('accommodation', self.accommodation.title, self.accommodation.qrAlt, null)}
          </div>
        )}
      </div>
    </main>
  )
}
