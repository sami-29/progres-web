import {
  type Discharge,
  type DischargeLevel,
  type DischargeStatus,
  type StudentUuid,
} from '@progres/client'
import { type Locale } from '@progres/i18n'
import { messages } from '../copy'
import { overallDischarge } from '@progres/hooks/discharge'
import type { YearSelectionStore } from '@progres/hooks/selection'
import type { ScreenState } from '@progres/hooks/state'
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

/** Quitus has no write and no data gate; it declares the contract's set plus the enrollment gate. */
export const QUITUS_STATES = [
  'loading',
  'empty',
  'error',
  'cached',
  'ready',
  'gated',
] as const

export interface QuitusClient extends AcademicClient {
  /** `/quitus` answers an array of at most one row; the client reads its first element. */
  getDischarge(uuid: StudentUuid): Promise<Discharge | null>
}

export interface QuitusProps {
  readonly locale: Locale
  readonly signIn?: string
  readonly client?: QuitusClient
  /** Injected in tests; the page lets the screen create its own gate client. */
  readonly gateClient?: CguClient | null
  readonly cache?: WebQueryCache
  readonly store?: YearSelectionStore
  readonly isOnline?: () => boolean
  readonly now?: () => number
  readonly onLeave?: (href: string) => void
  readonly onPrint?: () => void
}

const LEVELS = [
  'department',
  'faculty',
  'library',
  'residence',
  'scholarship',
] as const

type Level = (typeof LEVELS)[number]

/**
 * Quitus: the five `sit_*` levels. A cleared level is just its name (screen readers still hear
 * the status); a level that is refused or not on record carries a status chip and, when MESRS
 * supplies one, the rejection reason. The certificate prints from the browser on web; mobile has no print.
 */
export function Quitus(props: QuitusProps) {
  const locale = props.locale
  const copy = messages[locale].discharge
  const print = (): void => {
    if (props.onPrint !== undefined) props.onPrint()
    else window.print()
  }

  const levelCopy = (level: Level): string => copy[level]
  const statusCopy = (status: DischargeStatus): string => copy[status]

  const level = (discharge: Discharge, key: Level): ComponentChildren => {
    const value: DischargeLevel = discharge[key]
    return (
      <li key={key} data-level={key} data-status={value.status}>
        <p>
          {levelCopy(key)}
          {value.status === 'cleared' && <span class="sr-only"> — {statusCopy(value.status)}</span>}
        </p>
        {value.status === 'cleared' ? null : (
          <p data-chip class="guide-capsule" data-tone={value.status === 'blocked' ? 'fail' : undefined}>
            {statusCopy(value.status)}
          </p>
        )}
        {value.rejectionReason === null ? null : (
          <p data-reason>
            <span>{copy.reason}</span> <bdi>{value.rejectionReason}</bdi>
          </p>
        )}
      </li>
    )
  }

  /** The status on the field. "Cleared" is a sentence of its own; the other two need the title. */
  const standing = (status: DischargeStatus): ComponentChildren => (
    <p class="quitus-standing guide-field-content guide-display">
      {status === 'cleared' ? (
        copy.cleared
      ) : (
        <>
          {copy.title} <br />
          {statusCopy(status)}
        </>
      )}
    </p>
  )

  const body = (
    data: Discharge | null,
    state: ScreenState<Discharge | null>,
  ): ComponentChildren =>
    data === null ? null : (
      <div data-print="discharge">
        {standing(overallDischarge(data))}
        <ul class="guide-sheet guide-ruled">{LEVELS.map((key) => level(data, key))}</ul>
        {(state.kind === 'ready' || state.kind === 'cached') && (
          <button type="button" class="quitus-print" data-print-hide="true" onClick={print}>
            {copy.print}
          </button>
        )}
      </div>
    )

  return (
    <AcademicScreen<Discharge | null, QuitusClient>
      locale={locale}
      frame={{ className: SCREEN_CLASS.quitus, skeleton: 'list' }}
      title={copy.title}
      signIn={props.signIn ?? href(locale, 'signIn')}
      states={QUITUS_STATES}
      {...(props.client === undefined ? {} : { client: props.client })}
      {...(props.gateClient === undefined ? {} : { gateClient: props.gateClient })}
      empty={copy.empty}
      load={async (active, scope: AcademicScope) => active.getDischarge(scope.uuid)}
      queryKey={(keys) => keys.discharge()}
      isEmpty={(data) => data === null}
      {...(props.cache === undefined ? {} : { cache: props.cache })}
      {...(props.store === undefined ? {} : { store: props.store })}
      {...(props.isOnline === undefined ? {} : { isOnline: props.isOnline })}
      {...(props.now === undefined ? {} : { now: props.now })}
      {...(props.onLeave === undefined ? {} : { onLeave: props.onLeave })}
      children={body}
    />
  )
}
