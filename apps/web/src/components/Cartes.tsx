import { type LocalizedText, type SessionIdentity } from '@progres/client'
import {
  browserKeyValueStore,
  createYearSelectionStore,
  type YearSelection,
  type YearSelectionStore,
} from '@progres/hooks/cache'
import { formatDate, interpolate, pickLocalized, readableDate, type Locale } from '@progres/i18n'
import { cachedStudentFrom } from '../session/cachedTerms'
import { messages } from '../copy'
import { useEffect, useRef, useState } from 'preact/hooks'
import {
  accommodationPayload,
  confirmedCardsOf,
  inscriptionPayload,
  readCardsCopy,
  refreshCards,
  transportPayload,
  type CardsClient,
  type CardsCopy,
  type ConfirmedCards,
} from '@progres/hooks'
import { qrDataUrl } from '../qr'
import { href as screenHref } from '../routes'
import { bootScreen, type Boot, type UnreadableBoot } from '../session/boot'
import type { CguClient } from './CguGate'
import {
  createReadOnlyQueryCache,
  type ReadOnlyQueryCache,
} from '../session/queryCache'
import { StudentCard } from './StudentCard'
import { nameOf } from './studentName'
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
 * The local session read every screen starts with, and the shared plan's live reads. Each is
 * optional: a read a client cannot make leaves that card to the persisted copy.
 */
export interface CartesClient extends CardsClient {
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

const label = (text: LocalizedText | null, locale: Locale): string =>
  pickLocalized(text, locale) ?? ''

type CartesModel =
  | { readonly kind: 'no-cache' }
  | { readonly kind: 'no-enrollment'; readonly yearCode: string | null }
  | { readonly kind: 'ready'; readonly data: CardsCopy }

type Payloads = Record<QrKey, string | null>

/**
 * The reads a visit to Cartes makes when it is online, through the shared plan both apps call,
 * then written to the page's store. The plan refuses a copy that is not this student's.
 */
const refreshPage = async (input: {
  readonly client: CartesClient
  readonly identity: SessionIdentity
  readonly cache: ReadOnlyQueryCache
  readonly store: YearSelectionStore
}): Promise<void> => {
  const refreshed = await refreshCards({
    queryClient: input.cache.queryClient,
    client: input.client,
    uuid: input.identity.uuid,
    store: input.store,
  })
  if (!refreshed) return
  try {
    await input.cache.flush()
  } catch {
    // An unwritable store costs only the next offline visit; this page already has the answers.
  }
}

/** Every payload is built from the enrollment's own uuid; a missing uuid means no code at all. */
const payloadsOf = (data: CardsCopy, confirmed: ConfirmedCards): Payloads => {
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
    // Offline, the gate reads the same persisted copy the cards come from.
    props.cache === undefined ? props : { ...props, cachedStudent: cachedStudentFrom(props.cache) },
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
    const settle = (data: CardsCopy | null): void => {
      if (cancelled) return
      if (data === null) setModel({ kind: 'no-cache' })
      else if (data.enrollments.length === 0) {
        setModel({ kind: 'no-enrollment', yearCode: data.currentYearCode })
      } else setModel({ kind: 'ready', data })
    }
    const load = async (): Promise<void> => {
      const identity: SessionIdentity | null = props.boot.identity
      try {
        await cache().hydrate()
      } catch {
        // An unreadable store is no copy, not a screen failure.
      }
      const readCopy = async (): Promise<CardsCopy | null> => {
        try {
          return await readCardsCopy({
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
        await refreshPage({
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
  const confirmed = data === null ? null : confirmedCardsOf(data)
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
      <section class="cartes-panel guide-sheet" data-card={key} aria-labelledby={`cartes-${key}`}>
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

  // The cached-data banner other screens show: offline, or online when a read failed over the copy.
  const cachedSince = data === null ? null : data.fetchedAt
  const banner =
    data === null || cachedSince === null
      ? null
      : !props.boot.online
        ? interpolate(copy.banner.offline, { date: formatDate(locale, cachedSince) })
        : data.failed
          ? interpolate(copy.banner.stale, { date: formatDate(locale, cachedSince) })
          : null

  const student = data === null ? null : data.student
  const enrollment = data === null ? null : data.selected
  const name = student === null ? '' : nameOf(student, locale)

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

        {banner !== null && (
          <p class="guide-cached" role="status">
            {banner}
          </p>
        )}

        {model === null && (
          <div class="screen-loading" data-skeleton="home">
            <span class="screen-loading-title" data-placeholder="true" aria-hidden="true" />
            <span class="screen-loading-card" data-placeholder="true" aria-hidden="true" />
          </div>
        )}

        {model !== null && model.kind === 'no-enrollment' && (
          <section class="cartes-gate guide-sheet" data-gate="no-enrollment">
            <p>
              {model.yearCode === null
                ? copy.gates.noEnrollmentNoYear
                : interpolate(copy.gates.noEnrollment, { year: model.yearCode })}
            </p>
            <a href={screenHref(locale, 'enrollments')}>{copy.gates.noEnrollmentAction}</a>
          </section>
        )}

        {model !== null && model.kind === 'no-cache' && (
          <section class="cartes-gate guide-sheet" data-gate="no-cache">
            <p>{self.notCached}</p>
            <a href={screenHref(locale, 'home')}>{self.openHome}</a>
          </section>
        )}

        {name !== '' && (
          <p class="cartes-name guide-display">
            <bdi>{name}</bdi>
          </p>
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
