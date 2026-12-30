import type { StudentUuid } from '@progres/client'
import {
  createYearSelectionStore,
  normaliseStudentUuid,
  type KeyValueStore,
  type YearSelection,
  type YearSelectionStore,
} from '@progres/hooks'

/**
 * The one reactive year selection the whole phone shares: synchronous in memory so mounted tabs
 * and freshly pushed academic screens read the same enrollment on their first render, and backed
 * by the persisted `YearSelectionStore` so a cold restart keeps the student's choice (ADR 0006).
 *
 * Implements `YearSelectionStore` so every screen loader (`accueil`, `enrollments`, `cartes`)
 * plugs straight into it without changing its contract.
 */
export interface MobileYearSelection extends YearSelectionStore {
  /** The student's selection already known in memory, or `null`. Never returns another student's. */
  current(uuid: string | null): YearSelection | null
  /** Reads the persisted selection for this student once unless already loaded or chosen. */
  load(uuid: string): Promise<YearSelection | null>
  /** Updates immediately in memory, notifies every subscriber, then persists to the store. */
  choose(selection: YearSelection): Promise<void>
  /** Clears memory and storage, notifying subscribers. */
  clear(): Promise<void>
  /** Notified whenever the selection changes via `choose`, `load`, or `clear`. */
  subscribe(listener: () => void): () => void
}

const normalise = (uuid: string | null): StudentUuid | null => {
  if (uuid === null) return null
  try {
    return normaliseStudentUuid(uuid)
  } catch {
    return null
  }
}

const sameSelection = (a: YearSelection | null, b: YearSelection | null): boolean => {
  if (a === b) return true
  if (a === null || b === null) return false
  return a.uuid === b.uuid && a.diaId === b.diaId && a.yearCode === b.yearCode
}

export function createMobileYearSelection(store: KeyValueStore): MobileYearSelection {
  const persisted = createYearSelectionStore({ store })
  let selected: YearSelection | null = null
  let loadedFor: StudentUuid | null = null
  let generation = 0
  const listeners = new Set<() => void>()

  const notify = (): void => {
    for (const listener of [...listeners]) listener()
  }

  const current = (uuid: string | null): YearSelection | null => {
    const student = normalise(uuid)
    if (student === null) return null
    return selected !== null && selected.uuid === student ? selected : null
  }

  const load = async (uuid: string): Promise<YearSelection | null> => {
    const student = normalise(uuid)
    if (student === null) return null
    if (loadedFor === student) return current(student)

    const token = generation
    let stored: YearSelection | null
    try {
      stored = await persisted.read(student)
    } catch {
      return current(student)
    }

    // A `choose()` or `clear()` started while this read was in flight wins over the older read.
    if (generation !== token) return current(student)

    loadedFor = student
    if (!sameSelection(selected, stored)) {
      selected = stored
      notify()
    }
    return current(student)
  }

  const choose = async (selection: YearSelection): Promise<void> => {
    const student = normalise(selection.uuid)
    if (student === null) return
    const next: YearSelection = {
      uuid: student,
      diaId: selection.diaId,
      yearCode: selection.yearCode,
    }
    generation += 1
    loadedFor = student
    const changed = !sameSelection(selected, next)
    selected = next
    if (changed) notify()
    try {
      await persisted.write(next)
    } catch {
      // A store that cannot be written keeps the choice in memory for this session so every
      // screen still reads the year the student picked.
    }
  }

  const clear = async (): Promise<void> => {
    generation += 1
    const hadValue = selected !== null
    selected = null
    loadedFor = null
    if (hadValue) notify()
    try {
      await persisted.clear()
    } catch {
      // Memory is already cleared.
    }
  }

  return {
    current,
    load,
    choose,
    clear,
    read: load,
    write: choose,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

/**
 * A deliberate logout: end the session, then forget the year choice (ADR 0004). The clear is
 * never awaited, so a stalled or failing store cannot delay sign-out; its in-memory half has
 * already run by the time `clear()` returns its promise.
 */
export async function logoutThenForgetYear(
  logout: () => Promise<void>,
  yearSelection: Pick<MobileYearSelection, 'clear'>,
): Promise<void> {
  await logout()
  void yearSelection.clear().catch(() => undefined)
}
