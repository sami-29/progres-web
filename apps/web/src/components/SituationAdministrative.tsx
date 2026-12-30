import {
  type StudentUuid,
  type UncapturedPayload,
  type UncapturedRows,
} from '@progres/client'
import { type Locale } from '@progres/i18n'
import { messages } from '../copy'
import type { YearSelectionStore } from '@progres/hooks/selection'
import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import { href } from '../routes'
import type { CguClient } from './CguGate'
import type { WebQueryCache } from '../session/queryCache'
import {
  AcademicScreen,
  type AcademicClient,
  type AcademicScope,
} from './AcademicScreen'
import { SCREEN_CLASS } from './ScreenFrame'

/** Four segments read on entry; the contract's set plus the no-enrollment gate. */
export const SITUATION_STATES = [
  'loading',
  'empty',
  'error',
  'cached',
  'ready',
  'gated',
] as const

/** One read per segment (inventory 12). Their non-empty shapes were never captured. */
export interface SituationClient extends AcademicClient {
  listAbsences(uuid: StudentUuid): Promise<UncapturedRows | null>
  listExclusions(uuid: StudentUuid): Promise<UncapturedRows | null>
  getAcademicLeave(uuid: StudentUuid): Promise<UncapturedRows | null>
  listDebts(uuid: StudentUuid): Promise<UncapturedPayload | null>
}

export interface SituationAdministrativeProps {
  readonly locale: Locale
  readonly signIn?: string
  readonly client?: SituationClient
  /** Injected in tests; the page lets the screen create its own gate client. */
  readonly gateClient?: CguClient | null
  readonly cache?: WebQueryCache
  readonly store?: YearSelectionStore
  readonly isOnline?: () => boolean
  readonly now?: () => number
  readonly onLeave?: (href: string) => void
}

type SegmentKey = 'attendance' | 'exclusions' | 'leave' | 'debts'

/** The four sections, in the order the screen lists them, with the read each one makes. */
const SEGMENTS: readonly {
  readonly key: SegmentKey
  readonly hasEntries: (client: SituationClient, uuid: StudentUuid) => Promise<boolean>
}[] = [
  { key: 'attendance', hasEntries: async (client, uuid) => (await client.listAbsences(uuid)) !== null },
  { key: 'exclusions', hasEntries: async (client, uuid) => (await client.listExclusions(uuid)) !== null },
  { key: 'leave', hasEntries: async (client, uuid) => (await client.getAcademicLeave(uuid)) !== null },
  { key: 'debts', hasEntries: async (client, uuid) => (await client.listDebts(uuid)) !== null },
]

/** The sections MESRS holds entries for; none means there is nothing on record. */
interface SituationData {
  readonly scope: AcademicScope
  readonly withEntries: readonly SegmentKey[]
}

const loadSituation = async (client: SituationClient, scope: AcademicScope): Promise<SituationData> => {
  const answers = await Promise.all(SEGMENTS.map(({ hasEntries }) => hasEntries(client, scope.uuid)))
  return {
    scope,
    withEntries: SEGMENTS.filter((_, index) => answers[index]).map(({ key }) => key),
  }
}

/**
 * Situation administrative: all four sections are read on entry. When none has anything on
 * record the screen says so in one line; otherwise only the sections with entries are listed, each
 * one expandable. Their rows were never captured, so a section opens onto an unavailable detail
 * rather than an invented row.
 */
export function SituationAdministrative(props: SituationAdministrativeProps) {
  const locale = props.locale
  const copy = messages[locale].situation

  const [open, setOpen] = useState<SegmentKey | null>(null)
  const labelOf = (key: SegmentKey): string => copy[key]

  const body = (data: SituationData): ComponentChildren => (
    <div data-dia-id={data.scope.diaId}>
      <div class="situation-standing guide-field-content">
        <p>{copy.title}</p>
        <p class="guide-display">{copy.onRecord}</p>
      </div>
      <ul class="guide-sheet guide-ruled">
        {data.withEntries.map((key) => (
          <li key={key}>
            <button
              type="button"
              aria-expanded={open === key ? 'true' : 'false'}
              aria-controls={`situation-${key}`}
              id={`situation-${key}-toggle`}
              onClick={() => setOpen(open === key ? null : key)}
            >
              {labelOf(key)}
              {/* After the label, so the flex row puts it at the inline end in either direction. */}
              <svg class="situation-caret" viewBox="0 0 12 8" width="12" height="8" aria-hidden="true">
                <path d="M1 1.5 6 6.5 11 1.5" fill="none" stroke="currentColor" strokeWidth="2" />
              </svg>
            </button>
            <div id={`situation-${key}`} hidden={open !== key}>
              {open === key ? (
                <section role="region" aria-label={labelOf(key)} data-segment={key}>
                  <p>{copy.unknown}</p>
                </section>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </div>
  )

  return (
    <AcademicScreen<SituationData, SituationClient>
      locale={locale}
      frame={{ className: SCREEN_CLASS.situation, skeleton: 'list' }}
      title={copy.title}
      signIn={props.signIn ?? href(locale, 'signIn')}
      states={SITUATION_STATES}
      {...(props.client === undefined ? {} : { client: props.client })}
      {...(props.gateClient === undefined ? {} : { gateClient: props.gateClient })}
      empty={copy.empty}
      load={loadSituation}
      // Its own key: an earlier visit cached this screen's scope alone, which has no sections to list.
      queryKey={(keys, scope) => [...keys.situation(scope), 'sections']}
      isEmpty={(data) => data.withEntries.length === 0}
      {...(props.cache === undefined ? {} : { cache: props.cache })}
      {...(props.store === undefined ? {} : { store: props.store })}
      {...(props.isOnline === undefined ? {} : { isOnline: props.isOnline })}
      {...(props.now === undefined ? {} : { now: props.now })}
      {...(props.onLeave === undefined ? {} : { onLeave: props.onLeave })}
      children={body}
    />
  )
}
