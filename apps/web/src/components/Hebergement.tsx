import {
  type Accommodation,
  type StudentUuid,
} from '@progres/client'
import { type Locale } from '@progres/i18n'
import { messages } from '../copy'
import type { YearSelectionStore } from '@progres/hooks/selection'
import type { ComponentChildren } from 'preact'
import { href } from '../routes'
import type { CguClient } from './CguGate'
import type { WebQueryCache } from '../session/queryCache'
import {
  AcademicScreen,
  type AcademicClient,
  type AcademicScope,
} from './AcademicScreen'
import { SCREEN_CLASS } from './ScreenFrame'

/** Read-only, with no action: the contract's set plus the no-enrolment gate. */
export const HEBERGEMENT_STATES = [
  'loading',
  'empty',
  'error',
  'cached',
  'ready',
  'gated',
] as const

export interface HebergementClient extends AcademicClient {
  /** `null` upstream is no record; the client normalises it to `[]`. */
  listAccommodationRequests(uuid: StudentUuid): Promise<readonly Accommodation[]>
}

export interface HebergementProps {
  readonly locale: Locale
  readonly signIn?: string
  readonly client?: HebergementClient
  /** Injected in tests; the page lets the screen create its own gate client. */
  readonly gateClient?: CguClient | null
  readonly cache?: WebQueryCache
  readonly store?: YearSelectionStore
  readonly isOnline?: () => boolean
  readonly now?: () => number
  readonly onLeave?: (href: string) => void
}

/** `2026/2027` and `2026-2027` name the same year; compare the digits only. */
const yearDigits = (year: string): string => year.replace(/\D/gu, '')

/**
 * The selected year's entries. MESRS lists every year in one answer; a row with no year cannot be
 * attributed to another one, so it stays rather than vanish.
 */
export const forYear = (
  rows: readonly Accommodation[],
  yearCode: string | null,
): readonly Accommodation[] =>
  yearCode === null
    ? rows
    : rows.filter((row) => row.year === null || yearDigits(row.year) === yearDigits(yearCode))

/**
 * Hébergement: the residence record of the selected year as MESRS holds it. The renewal POST is out of scope
 * (spec #25, Excluded), so the screen offers no action at all.
 */
export function Hebergement(props: HebergementProps) {
  const locale = props.locale
  const copy = messages[locale].hebergement
  const figure = (value: string | null): string => value ?? copy.notProvided

  const record = (row: Accommodation, index: number): ComponentChildren => (
    <li key={index} data-record={index}>
      <dl>
        <dt>{copy.year}</dt>
        <dd>{figure(row.year)}</dd>
        <dt>{copy.provider}</dt>
        <dd>{figure(row.provider)}</dd>
        <dt>{copy.residence}</dt>
        <dd>{figure(row.residence)}</dd>
        <dt>{copy.pavilion}</dt>
        <dd>{figure(row.pavilion)}</dd>
      </dl>
    </li>
  )

  const body = (rows: readonly Accommodation[], _state: unknown): ComponentChildren => (
    <ul>{rows.map(record)}</ul>
  )

  return (
    <AcademicScreen<readonly Accommodation[], HebergementClient>
      locale={locale}
      frame={{ className: SCREEN_CLASS.hebergement, skeleton: 'list' }}
      title={copy.title}
      signIn={props.signIn ?? href(locale, 'signIn')}
      states={HEBERGEMENT_STATES}
      {...(props.client === undefined ? {} : { client: props.client })}
      {...(props.gateClient === undefined ? {} : { gateClient: props.gateClient })}
      empty={copy.empty}
      load={async (active, scope: AcademicScope) =>
        forYear(await active.listAccommodationRequests(scope.uuid), scope.yearCode)
      }
      queryKey={(keys, scope) => keys.accommodation(scope.diaId)}
      {...(props.cache === undefined ? {} : { cache: props.cache })}
      {...(props.store === undefined ? {} : { store: props.store })}
      {...(props.isOnline === undefined ? {} : { isOnline: props.isOnline })}
      {...(props.now === undefined ? {} : { now: props.now })}
      {...(props.onLeave === undefined ? {} : { onLeave: props.onLeave })}
      children={body}
    />
  )
}
