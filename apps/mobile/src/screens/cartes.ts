import type { Enrollment, Student, StudentUuid } from '@progres/client'
import {
  accommodationPayload,
  confirmedCardsOf,
  inscriptionPayload,
  readCardsCopy,
  refreshCards,
  transportPayload,
  type CardsClient,
  type SessionState,
  type YearSelectionStore,
} from '@progres/hooks'
import { direction, interpolate, messages, pickLocalized, readableDate, type Direction, type Locale } from '@progres/i18n'
import { savedCopyUpdatedAt } from '../cache/savedCopy'
import { qrSymbol, type QrSymbol } from '../qr'

import type { MobileQueryClient } from './read'

/** One printed code: the official payload and its drawn symbol (`null` while it cannot be drawn). */
export interface CartesCode {
  readonly payload: string
  readonly qr: QrSymbol | null
}

/**
 * The cards an account has (spec 2026-12-09, items 4 to 7): the student card always, then the
 * Transport, SETRAM and accommodation cards only when MESRS confirms them. A card the account
 * lacks is `null`, never a placeholder, and no card carries a descriptive line.
 */
export interface CartesCards {
  /** `null` when the enrollment carries no uuid: the card prints, without a code. */
  readonly inscription: CartesCode | null
  readonly transport: CartesCode | null
  readonly setram: (CartesCode & { readonly expires: string | null }) | null
  readonly accommodation: CartesCode | null
}

interface CartesBase {
  readonly locale: Locale
  readonly dir: Direction
  readonly title: string
  /** The Saved copy's last cache write, the date the shell's banner prints. */
  readonly savedAt: number | null
}

export type CartesModel =
  | ({ readonly kind: 'loading' } & CartesBase)
  | ({ readonly kind: 'no-cache'; readonly message: string; readonly action: string } & CartesBase)
  | ({
      readonly kind: 'no-enrollment'
      readonly gate: {
        readonly reason: 'no-enrollment'
        readonly message: string
        readonly action: string
        readonly route: 'enrollments'
      }
    } & CartesBase)
  | ({
      readonly kind: 'ready'
      readonly cards: CartesCards
      readonly student: Student | null
      readonly photo: string | null
      /** The establishment's logo as a `data:` URL; `null` prints the ministry crest. */
      readonly logo: string | null
      readonly enrollment: Enrollment | null
      /** What the year picker under the title offers: the student's years, current first. */
      readonly years: {
        readonly uuid: StudentUuid
        readonly options: readonly { readonly diaId: number; readonly yearCode: string | null; readonly label: string }[]
        readonly selectedDiaId: number | null
        readonly currentYearCode: string | null
      }
    } & CartesBase)

/** The live reads Cartes makes (the shared plan's); one it cannot make leaves the copy as it is. */
export type CartesClient = CardsClient

export interface CartesDeps {
  readonly queryClient: MobileQueryClient
  readonly locale: Locale
  readonly store: YearSelectionStore
  readonly session: SessionState
  /** The live session's student; `null` or absent in a Saved copy, where the cache names them. */
  readonly uuid?: StudentUuid | null
  /** The live reads; absent, Cartes reads only the copy on the device. */
  readonly client?: CartesClient
}

const base = (locale: Locale, savedAt: number | null): CartesBase => ({
  locale,
  dir: direction(locale),
  title: messages[locale].cartes.title,
  savedAt,
})

/** The skeleton draws the stack's frame, with no codes until the cache answers. */
export function initialCartes(locale: Locale): CartesModel {
  return { kind: 'loading', ...base(locale, null) }
}

const symbol = (payload: string | null): QrSymbol | null => {
  if (payload === null) return null
  try {
    return qrSymbol(payload)
  } catch {
    // A payload the encoder refuses is drawn as pending, never as a different code.
    return null
  }
}

const code = (payload: string | null): CartesCode | null =>
  payload === null ? null : { payload, qr: symbol(payload) }

/**
 * Cartes: the student card, then the Transport, SETRAM and accommodation cards the account has.
 * Online it reads what it needs itself; in a Saved copy, or when the reads fail, it shows the copy
 * on the device, and a Saved copy fires no request.
 */
export async function loadCartes(deps: CartesDeps): Promise<CartesModel> {
  const { queryClient, locale, store, session } = deps
  const copy = messages[locale].cartes
  const savedAt = session === 'saved' ? savedCopyUpdatedAt(queryClient) : null
  // The cache names its one student; only a live session may name them itself (ADR 0004).
  const sessionUuid = session === 'live' && deps.client !== undefined ? (deps.uuid ?? null) : null
  if (sessionUuid !== null && deps.client !== undefined) {
    // The shared plan web Cartes calls too; it refuses a copy that is not this student's.
    await refreshCards({ queryClient, client: deps.client, uuid: sessionUuid, store })
  }

  const cards = await readCardsCopy({ queryClient, sessionUuid, store })
  if (cards === null) {
    return { kind: 'no-cache', ...base(locale, savedAt), message: copy.notCached, action: copy.openHome }
  }
  const { selected, currentYearCode } = cards
  if (cards.enrollments.length === 0) {
    return {
      kind: 'no-enrollment',
      ...base(locale, savedAt),
      gate: {
        reason: 'no-enrollment',
        message:
          currentYearCode === null
            ? messages[locale].gates.noEnrollmentNoYear
            : interpolate(messages[locale].gates.noEnrollment, { year: currentYearCode }),
        action: messages[locale].gates.noEnrollmentAction,
        route: 'enrollments',
      },
    }
  }

  const confirmed = confirmedCardsOf(cards)
  const uuid = selected?.uuid ?? null
  const setramCode = confirmed.setram === null ? null : code(confirmed.setram.qrCode)

  return {
    kind: 'ready',
    ...base(locale, savedAt),
    cards: {
      inscription: code(uuid === null ? null : inscriptionPayload(uuid)),
      transport: confirmed.transport ? code(uuid === null ? null : transportPayload(uuid)) : null,
      setram:
        confirmed.setram === null
          ? null
          : {
              // A SETRAM card with a date and no code still shows, with no code to draw.
              payload: setramCode?.payload ?? '',
              qr: setramCode?.qr ?? null,
              expires:
                confirmed.setram.expiresAt === null
                  ? null
                  : interpolate(copy.setramCard.expires, {
                      date: readableDate(confirmed.setram.expiresAt, locale, 'numeric'),
                    }),
            },
      accommodation: confirmed.accommodation
        ? code(uuid === null ? null : accommodationPayload(uuid))
        : null,
    },
    student: cards.student,
    photo: cards.photo,
    logo: cards.logo,
    enrollment: selected,
    years: {
      uuid: cards.studentUuid,
      options: cards.enrollments.map((entry) => ({
        diaId: entry.id,
        yearCode: entry.yearCode,
        label: pickLocalized(entry.program.field, locale) ?? '',
      })),
      selectedDiaId: selected?.id ?? null,
      currentYearCode,
    },
  }
}
