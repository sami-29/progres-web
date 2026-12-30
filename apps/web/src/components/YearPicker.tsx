import type { StudentUuid } from '@progres/client'
import { type Locale } from '@progres/i18n'
import { messages } from '../copy'
import type { YearSelection } from '@progres/hooks/selection'
import { useCallback, useEffect, useId, useRef, useState } from 'preact/hooks'
import type { YearBarEnrollment } from './YearBar'

export interface YearPickerProps {
  locale: Locale
  uuid: StudentUuid
  /** Current year first, then past years newest first. */
  enrollments: readonly YearBarEnrollment[]
  currentYearCode: string | null
  selected: YearSelection | null
  onSelect: (selection: YearSelection) => void
}

const selectionOf = (uuid: StudentUuid, entry: YearBarEnrollment): YearSelection => ({
  uuid,
  diaId: entry.diaId,
  yearCode: entry.yearCode,
})

/**
 * The year control every year-dependent screen carries: a button that opens a real list, not a native
 * select. A native select cannot show the year and the filière as two ranks, cannot mark the
 * current year, and cannot be styled on a coloured header. Keyboard rules follow the listbox
 * pattern: arrows move, Enter or Space chooses, Escape closes and returns focus to the button.
 */
export function YearPicker(props: YearPickerProps) {
  const copy = messages[props.locale]
  const entries = props.enrollments
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const root = useRef<HTMLDivElement | null>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const listId = useId()

  const selected = props.selected ?? (entries[0] ? selectionOf(props.uuid, entries[0]) : null)
  const shown = entries.find((entry) => entry.diaId === selected?.diaId) ?? entries[0]

  const close = useCallback(
    (restoreFocus: boolean) => {
      setOpen(false)
      if (restoreFocus) trigger.current?.focus()
    },
    [],
  )

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (root.current !== null && !root.current.contains(event.target as Node)) close(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        close(true)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, close])

  if (entries.length === 0 || shown === undefined) return null

  // One enrollment is a label, never a control: there is no choice to open.
  if (entries.length === 1) {
    return (
      <p class="year-picker-label" data-fixed="true">
        <bdi dir="ltr">{shown.yearCode ?? ''}</bdi>
        {shown.label === '' ? null : <span>{shown.label}</span>}
      </p>
    )
  }

  const choose = (index: number) => {
    const entry = entries[index]
    if (entry !== undefined) props.onSelect(selectionOf(props.uuid, entry))
    close(true)
  }

  const move = (delta: number) => {
    const next = (active + delta + entries.length) % entries.length
    setActive(next)
  }

  return (
    <div class="year-picker" ref={root}>
      <button
        type="button"
        ref={trigger}
        class="year-picker-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={copy.yearSelector.label}
        onClick={() => {
          setActive(Math.max(0, entries.findIndex((entry) => entry.diaId === shown.diaId)))
          setOpen((value) => !value)
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            setOpen(true)
          }
        }}
      >
        <span class="year-picker-value">
          <bdi dir="ltr">{shown.yearCode ?? ''}</bdi>
          {shown.label === '' ? null : <span class="year-picker-filiere">{shown.label}</span>}
        </span>
        <svg class="year-picker-caret" viewBox="0 0 12 8" width="12" height="8" aria-hidden="true">
          <path d="M1 1.5 6 6.5 11 1.5" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      </button>

      {open ? (
        <ul
          class="year-picker-list"
          id={listId}
          role="listbox"
          aria-label={copy.yearSelector.label}
          tabIndex={-1}
          ref={(node) => node?.focus()}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              move(1)
            }
            if (event.key === 'ArrowUp') {
              event.preventDefault()
              move(-1)
            }
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              choose(active)
            }
            if (event.key === 'Tab') close(false)
          }}
        >
          {entries.map((entry, index) => {
            const isSelected = entry.diaId === shown.diaId
            const isCurrent = entry.yearCode !== null && entry.yearCode === props.currentYearCode
            return (
              <li
                key={entry.diaId}
                role="option"
                aria-selected={isSelected}
                data-active={index === active ? 'true' : undefined}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(index)}
              >
                <bdi class="year-picker-option-year" dir="ltr">
                  {entry.yearCode ?? ''}
                </bdi>
                <span class="year-picker-option-meta">
                  {entry.label === '' ? null : <span>{entry.label}</span>}
                  {isCurrent ? (
                    <span class="year-picker-tag">{copy.yearSelector.current}</span>
                  ) : null}
                </span>
                {isSelected ? (
                  <svg class="year-picker-check" viewBox="0 0 14 11" width="14" height="11" aria-hidden="true">
                    <path d="M1 5.5 5 9.5 13 1.5" fill="none" stroke="currentColor" strokeWidth="2" />
                  </svg>
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}
