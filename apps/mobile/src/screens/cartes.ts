import type { Enrollment, Student } from '@progres/client'
import {
  orderEnrollments,
  resolveYearSelection,
  type SessionState,
  type StudentKeys,
  type YearSelection,
  type YearSelectionStore,
} from '@progres/hooks'
import { direction, interpolate, messages, pickLocalized, type Direction, type Locale } from '@progres/i18n'
import { cachedStudentKeys, readSavedCards, savedCopyUpdatedAt } from '../cache/savedCopy'
import { qrSymbol, type QrSymbol } from '../qr'

import type { MobileQueryClient } from './read'

export interface CartesCard {
  readonly kind: 'inscription' | 'accommodation' | 'transport'
  readonly title: string
  readonly subtitle: string | null
  /** The official app's payload form; `null` means no code is shown, never a guess. */
  readonly payload: string | null
  /** The payload drawn for a React Native view, or `null` when there is no code/pending draw. */
  readonly qr: QrSymbol | null
  /** « Présentez ce code à l'entrée. » — only on a card that carries a code. */
  readonly instruction: string | null
  /** The reason a card has no code; `null` when it has one. */
  readonly unavailable: string | null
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
      readonly kind: 'no-enrolment'
      readonly gate: {
        readonly reason: 'no-enrolment'
        readonly message: string
        readonly action: string
        readonly route: 'enrollments'
      }
    } & CartesBase)
  | ({
      readonly kind: 'ready'
      readonly cards: readonly CartesCard[]
      readonly student: Student | null
      readonly photo: string | null
      readonly matricule: string | null
      readonly enrollment: Enrollment | null
    } & CartesBase)

export interface CartesDeps {
  readonly queryClient: MobileQueryClient
  readonly locale: Locale
  readonly store: YearSelectionStore
  readonly session: SessionState
  readonly matricule?: string | null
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

const subtitleOf = (enrollment: Enrollment, locale: Locale): string | null => {
  const meta = [
    pickLocalized(enrollment.level, locale),
    pickLocalized(enrollment.program.field, locale),
  ].filter((part): part is string => part !== null && part !== '')
  const year = enrollment.yearCode
  if (meta.length === 0 && year === null) return null
  return [...meta, ...(year === null ? [] : [year])].join(' · ')
}

const accommodationSubtitle = (
  records: readonly { readonly residence: string | null; readonly pavilion: string | null }[],
  locale: Locale,
): string => {
  const record = records[0]
  if (record === undefined) return ''
  const parts = [record.residence, record.pavilion].filter(
    (part): part is string => part !== null && part !== '',
  )
  return parts.length === 0 ? messages[locale].cartes.accommodation.recorded : parts.join(' · ')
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

const card = (input: {
  readonly kind: CartesCard['kind']
  readonly title: string
  readonly subtitle: string | null
  readonly payload: string | null
  readonly unavailable: string | null
  readonly scan: string
}): CartesCard => ({
  kind: input.kind,
  title: input.title,
  subtitle: input.subtitle,
  payload: input.payload,
  qr: symbol(input.payload),
  instruction: input.payload === null ? null : input.scan,
  unavailable: input.payload === null ? input.unavailable : null,
})

const selectionOf = async (
  queryClient: MobileQueryClient,
  keys: StudentKeys,
  store: YearSelectionStore,
): Promise<{ selected: Enrollment | null; currentYearCode: string | null; ordered: Enrollment[] }> => {
  const rows = queryClient.getQueryData<readonly Enrollment[]>(keys.enrollments()) ?? []
  const currentYear = queryClient.getQueryData<{ readonly code: string | null } | null>(
    keys.currentYear(),
  )
  const currentYearCode = currentYear?.code ?? null
  const ordered = orderEnrollments([...rows], currentYearCode)
  const stored: YearSelection | null = await store.read(keys.uuid)
  const selection = resolveYearSelection({
    uuid: keys.uuid,
    enrollments: ordered,
    currentYearCode,
    stored,
  })
  const selected =
    selection === null ? null : (ordered.find((entry) => entry.id === selection.diaId) ?? null)
  return { selected, currentYearCode, ordered }
}

/**
 * Cartes, candidate A (Pile): the student card carries the enrolment code, then the hébergement
 * and transport panels. It reads only the cache — no client at all — so it works offline and in a
 * Saved copy; nothing here can fire a request.
 */
export async function loadCartes(deps: CartesDeps): Promise<CartesModel> {
  const { queryClient, locale, store, session } = deps
  const copy = messages[locale].cartes
  const savedAt = session === 'saved' ? savedCopyUpdatedAt(queryClient) : null
  // The cache names its one student; a screen never supplies the uuid it reads (ADR 0004).
  const keys = cachedStudentKeys(queryClient)
  if (keys === null) {
    return { kind: 'no-cache', ...base(locale, savedAt), message: copy.notCached, action: copy.openHome }
  }

  const { selected, currentYearCode } = await selectionOf(queryClient, keys, store)
  const rows = queryClient.getQueryData<readonly Enrollment[]>(keys.enrollments())
  if (rows === undefined) {
    return { kind: 'no-cache', ...base(locale, savedAt), message: copy.notCached, action: copy.openHome }
  }
  if (rows.length === 0) {
    return {
      kind: 'no-enrolment',
      ...base(locale, savedAt),
      gate: {
        reason: 'no-enrolment',
        message:
          currentYearCode === null
            ? messages[locale].gates.noEnrolmentNoYear
            : interpolate(messages[locale].gates.noEnrolment, { year: currentYearCode }),
        action: messages[locale].gates.noEnrolmentAction,
        route: 'enrollments',
      },
    }
  }

  // The #48 Saved-copy data path: cached enrolment in, three payloads out, no request.
  const saved = readSavedCards(queryClient, selected?.id)
  const enrollment = saved.enrollment
  const accommodation = queryClient.getQueryData<
    readonly { readonly residence: string | null; readonly pavilion: string | null }[]
  >(keys.accommodation(enrollment?.id ?? -1)) ?? []

  const scan = copy.scan
  const cards: readonly CartesCard[] = [
    card({
      kind: 'inscription',
      title: copy.inscription.title,
      subtitle: enrollment === null ? null : subtitleOf(enrollment, locale),
      payload: saved.inscription,
      unavailable: copy.codeUnavailable,
      scan,
    }),
    card({
      kind: 'accommodation',
      title: copy.accommodation.title,
      subtitle: accommodationSubtitle(accommodation, locale),
      payload: saved.accommodation,
      unavailable:
        accommodation.length === 0 ? copy.accommodation.none : copy.codeUnavailable,
      scan,
    }),
    card({
      kind: 'transport',
      title: copy.transport.title,
      subtitle: copy.transport.subtitle,
      payload: saved.transport,
      unavailable: copy.codeUnavailable,
      scan,
    }),
  ]

  return {
    kind: 'ready',
    ...base(locale, savedAt),
    cards,
    student: queryClient.getQueryData<Student>(keys.profile()) ?? null,
    photo: queryClient.getQueryData<string | null>(keys.photo()) ?? null,
    matricule: deps.matricule ?? null,
    enrollment,
  }
}
