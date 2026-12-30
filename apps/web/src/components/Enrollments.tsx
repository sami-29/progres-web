import {
  type AcademicYear,
  type Enrollment,
  type Group,
  type SessionIdentity,
  type StudentUuid,
} from '@progres/client'
import { formatDate, groupLine, interpolate, pickLocalized, type Locale } from '@progres/i18n'
import { messages } from '../copy'
import { browserKeyValueStore } from '@progres/hooks/persistence'
import {
  createYearSelectionStore,
  orderEnrollments,
  resolveYearSelection,
  type YearSelection,
  type YearSelectionStore,
} from '@progres/hooks/selection'
import { staleTimeFor } from '@progres/hooks/freshness'
import {
  resolveScreenState,
  type ScreenQueryResult,
  type ScreenState,
} from '@progres/hooks/state'
import { useEffect, useRef, useState } from 'preact/hooks'
import { href } from '../routes'
import { bootScreen, type Boot } from '../session/boot'
import type { CguClient } from './CguGate'
import { frameFor, SCREEN_CLASS } from './ScreenFrame'
import { StateView } from './ScreenStates'
import { YearBar, type YearBarEnrollment } from './YearBar'

/** The four client calls this screen needs; `ProgresClient` satisfies it. */
export interface EnrollmentsClient {
  /** Local only: the identity of a session already signed in, or `null`. */
  restore(): Promise<SessionIdentity | null>
  getEnrollments(uuid: StudentUuid): Promise<Enrollment[]>
  getGroups(diaId: number): Promise<Group[]>
  getCurrentYear(): Promise<AcademicYear | null>
}

export interface EnrollmentsProps {
  locale: Locale
  /** Injected in tests; the page uses the real cookie-auth client. */
  client?: EnrollmentsClient
  /** Injected in tests; the page lets the screen create its own gate client. */
  readonly gateClient?: CguClient | null
  /** Injected in tests; the page uses `localStorage`. */
  store?: YearSelectionStore
  /** Injected in tests; `navigator.onLine` in the browser. */
  isOnline?: () => boolean
  /** Injected in tests; `Date.now` in the browser. */
  now?: () => number
  /** Injected in tests; the page lets the browser navigate. */
  onLeave?: (href: string) => void
  /** Where a student without a session goes; defaults to this locale's sign-in. */
  signIn?: string
}

/** One enrollment's own group and section, read once per enrollment. */
interface ScreenData {
  readonly enrollments: readonly Enrollment[]
  readonly currentYearCode: string | null
  readonly groups: ReadonlyMap<number, readonly Group[]>
}

/** The student's own label for the enrollment; MESRS ships French and Arabic, never English. */
const fieldLabel = (entry: Enrollment, locale: Locale): string => {
  return pickLocalized(entry.program.field, locale) ?? ''
}

/**
 * The status on the field: the current year's enrollment, whichever year is being read. With no
 * current year published it is the latest one, and the year beside it says which.
 */
function CurrentEnrollment({ locale, data }: { readonly locale: Locale; readonly data: ScreenData }) {
  const year = data.currentYearCode
  const current =
    year === null ? data.enrollments[0] : data.enrollments.find((entry) => entry.yearCode === year)
  if (current === undefined) {
    return (
      <div class="enrollments-current guide-field-content">
        <p class="guide-display" data-sentence="">
          {interpolate(messages[locale].gates.noEnrollment, { year: year ?? '' })}
        </p>
      </div>
    )
  }
  const level = pickLocalized(current.level, locale)
  return (
    <div class="enrollments-current guide-field-content">
      <p class="guide-display">
        <bdi>{fieldLabel(current, locale) || current.yearCode}</bdi>
      </p>
      <p>
        <bdi dir="ltr">{current.yearCode ?? ''}</bdi>
        {level === null ? null : (
          <>
            {' · '}
            <bdi>{level}</bdi>
          </>
        )}
      </p>
    </div>
  )
}

/**
 * Mes inscriptions: current and past enrollments with the group and section each one carries,
 * and the one place where the year selection is written. The selection is persisted, so a
 * reload comes back to the same year, and it is what every academic query key is built from.
 */
export function Enrollments(props: EnrollmentsProps) {
  const frame = frameFor('enrollments', 'list', messages[props.locale].enrollments.title)
  return bootScreen<EnrollmentsClient>(props, { frame }, (boot) => (
    <EnrollmentsBody {...props} boot={boot} />
  ))
}

function EnrollmentsBody(props: EnrollmentsProps & { readonly boot: Boot<EnrollmentsClient> }) {
  const copy = messages[props.locale]
  const clock = props.now ?? Date.now

  const client = (): EnrollmentsClient => props.boot.client

  const selectionStore = useRef<YearSelectionStore | null>(null)
  const store = (): YearSelectionStore => {
    if (props.store !== undefined) return props.store
    selectionStore.current ??= createYearSelectionStore({ store: browserKeyValueStore() })
    return selectionStore.current
  }

  const [uuid, setUuid] = useState<StudentUuid | null>(null)
  const [selected, setSelected] = useState<YearSelection | null>(null)
  const [query, setQuery] = useState<ScreenQueryResult<ScreenData>>({ status: 'pending' })
  const online = props.boot.online

  const load = async (): Promise<void> => {
    // A retry keeps the data already on screen; only a first read is Loading.
    setQuery((previous) => ({ ...previous, status: 'pending' }))
    try {
      const identity = props.boot.identity
      const [enrollments, year] = await Promise.all([
        client().getEnrollments(identity.uuid),
        client().getCurrentYear(),
      ])
      const currentYearCode = year?.code ?? null
      const ordered = orderEnrollments(enrollments, currentYearCode)
      const groups = new Map<number, readonly Group[]>()
      // One request per enrollment, and one that fails leaves that row without its group rather
      // than emptying the screen.
      await Promise.all(
        ordered.map(async (entry) => {
          try {
            groups.set(entry.id, await client().getGroups(entry.id))
          } catch {
            groups.set(entry.id, [])
          }
        }),
      )
      const stored = await store().read(identity.uuid)
      setUuid(identity.uuid)
      setSelected(
        resolveYearSelection({
          uuid: identity.uuid,
          enrollments: ordered,
          currentYearCode,
          stored,
        }),
      )
      setQuery({
        status: 'success',
        // No enrollment is Empty, not Ready with an empty list: the state contract separates them.
        data:
          ordered.length === 0 ? null : { enrollments: ordered, currentYearCode, groups },
        dataUpdatedAt: clock(),
      })
    } catch (error) {
      setQuery({ status: 'error', error })
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const choose = (selection: YearSelection): void => {
    setSelected(selection)
    void store().write(selection)
  }

  const state: ScreenState<ScreenData> = resolveScreenState({
    query,
    session: 'live',
    online,
    now: clock(),
    staleTime: staleTimeFor('slow'),
    platform: 'web',
  })

  const data = state.kind === 'ready' || state.kind === 'cached' ? state.data : null
  const options: YearBarEnrollment[] =
    data === null
      ? []
      : data.enrollments.map((entry) => ({
          diaId: entry.id,
          yearCode: entry.yearCode,
          label: fieldLabel(entry, props.locale),
        }))

  return (
    <main class={SCREEN_CLASS.enrollments} data-state={state.kind}>
      <h1>{copy.enrollments.title}</h1>

      {state.kind === 'loading' && <StateView kind="loading" rows={2} />}

      {state.kind === 'error' && (
        <StateView
          kind="error"
          message={messages[props.locale].state.error}
          retryLabel={messages[props.locale].state.retry}
          onRetry={() => void load()}
        />
      )}

      {state.kind === 'empty' && <StateView kind="empty" message={copy.enrollments.empty} />}

      {data !== null && uuid !== null && state.kind !== 'error' && (
        <>
          {state.kind === 'cached' && (
            <p class="guide-cached" role="status">
              {interpolate(messages[props.locale].banner.offline, {
                date: formatDate(props.locale, state.fetchedAt),
              })}
            </p>
          )}
          <YearBar
            locale={props.locale}
            uuid={uuid}
            enrollments={options}
            currentYearCode={data.currentYearCode}
            selected={selected}
            onSelect={choose}
            enrollmentsHref={href(props.locale, 'enrollments')}
          />
          <CurrentEnrollment locale={props.locale} data={data} />
          <ol class="guide-sheet guide-ruled">
            {data.enrollments.map((entry) => {
              const groups = data.groups.get(entry.id) ?? []
              const formattedGroups = groups.flatMap((entryGroup, index) => {
                const text = groupLine(entryGroup, copy.enrollments)
                return text === null ? [] : [{ key: `${entry.id}-${entryGroup.id ?? index}`, text }]
              })
              const isSelected = selected?.diaId === entry.id
              return (
                <li
                  key={entry.id}
                  data-dia-id={entry.id}
                  data-year-code={entry.yearCode ?? ''}
                  aria-current={isSelected ? 'true' : 'false'}
                >
                  <p>
                    <bdi dir="ltr">{entry.yearCode ?? ''}</bdi> {fieldLabel(entry, props.locale)}
                  </p>
                  {formattedGroups.length === 0 ? (
                    <p>{copy.enrollments.groupMissing}</p>
                  ) : (
                    formattedGroups.map(({ key, text }) => <p key={key}>{text}</p>)
                  )}
                  {!isSelected && (
                    <button
                      type="button"
                      onClick={() =>
                        choose({ uuid, diaId: entry.id, yearCode: entry.yearCode })
                      }
                    >
                      {copy.enrollments.select}
                    </button>
                  )}
                </li>
              )
            })}
          </ol>
        </>
      )}
    </main>
  )
}
