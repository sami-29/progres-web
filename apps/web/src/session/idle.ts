import { SESSION_IDLE_LIMIT_MS, SESSION_STORAGE_KEY, type StorageLike } from '@progres/client'

/**
 * The time of the student's last activity, as epoch milliseconds in decimal. It sits in
 * `localStorage`, so every tab reads and writes the same one: working in one tab keeps the
 * others alive (ADR 0003).
 */
export const LAST_ACTIVITY_KEY = 'progres.last-activity'

/**
 * Whether the recorded activity is younger than `SESSION_IDLE_LIMIT_MS`. A missing or malformed
 * record is idle, so a session with no record ends instead of living until its Credential
 * expires; sign-in writes the first one. A record a minute or more in the future is idle too:
 * a little clock skew is forgiven, but a future-dated record cannot stretch the limit. The head
 * script inlines this with `String(activityIsRecent)`, so it stays self-contained: no import, no
 * outer constant (the limit is written out; a test pins it).
 */
export function activityIsRecent(raw: unknown, nowMs: number): boolean {
  if (raw === 'stay') return true
  if (typeof raw !== 'string' || !/^[0-9]{1,16}$/.test(raw)) return false
  const age = nowMs - Number(raw)
  return age > -60_000 && age < 1_800_000
}

/**
 * The record a student who ticked Stay signed in gets instead of a time: their session has no idle
 * end and lasts until its Credential expires (ADR 0008, amendment). `activityIsRecent` writes the
 * value out, since the head script inlines it.
 */
export const STAY_SIGNED_IN = 'stay'

/** Marks the session as kept: no idle end until the student signs out or the Credential expires. */
export function keepSignedIn(storage: StorageLike | null): void {
  try {
    storage?.setItem(LAST_ACTIVITY_KEY, STAY_SIGNED_IN)
  } catch {
    // Blocked or full storage: the session ends after thirty minutes idle, as before.
  }
}

/**
 * A write that fails costs only the record; the next activity tries again. A kept session's record
 * stays as it is: input never turns it back into a time.
 */
export function recordActivity(storage: StorageLike | null, nowMs: number): void {
  try {
    if (storage?.getItem(LAST_ACTIVITY_KEY) !== STAY_SIGNED_IN) {
      storage?.setItem(LAST_ACTIVITY_KEY, String(nowMs))
    }
  } catch {
    // Blocked or full storage: the session then ends on time, never later.
  }
}

/** What a reading of storage says about the idle rule. */
type Reading = 'idle' | 'active' | 'no-session' | 'unreadable'

function read(storage: StorageLike, nowMs: number): Reading {
  try {
    if (storage.getItem(SESSION_STORAGE_KEY) === null) return 'no-session'
    return activityIsRecent(storage.getItem(LAST_ACTIVITY_KEY), nowMs) ? 'active' : 'idle'
  } catch {
    return 'unreadable'
  }
}

/**
 * The input that counts as the student using a page, besides loading one. `scroll` is left out:
 * the page and the browser fire it on their own (scroll anchoring, a focus), and a person
 * scrolling already sends wheel, key, pointer or touch input.
 */
export const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const

/** Moments a held-back timer may have missed: a restored page, a tab brought back. */
const RECHECK_EVENTS = ['pageshow', 'focus', 'visibilitychange'] as const

/** Wheeling fires many times a second; one write in this span is enough. */
const WRITE_INTERVAL_MS = 5_000

/**
 * The longest a tab waits between two readings of the record, so a page left on screen through a
 * device sleep ends within this span of waking, even if nobody touches it.
 */
export const RECHECK_INTERVAL_MS = 30_000

export interface IdleWatchOptions {
  readonly storage: StorageLike
  /** Called once, when the shared record says nobody has used the session for the limit. */
  readonly onIdle: () => void
  /** The window in the browser; tests pass their own target. */
  readonly events: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>
}

/**
 * Watches one tab. On start, a page loaded after the limit ends at once; otherwise loading it
 * counts as activity. Input records activity; input inside the write interval is written at the
 * end of it, with its own time, so the deadline is always thirty minutes after the last input.
 * The record is read again at its limit and at least every `RECHECK_INTERVAL_MS` (another tab may
 * have moved it, or the device slept), and a restored or woken tab checks before it records
 * anything, so a late touch cannot revive a session that already ran out. Returns the function
 * that stops it.
 */
export function watchIdle({ storage, onIdle, events }: IdleWatchOptions): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null
  let trailing: ReturnType<typeof setTimeout> | null = null
  let stopped = false
  let lastWrite = Number.NEGATIVE_INFINITY
  /** The latest input not written yet, waiting for the write interval to pass. */
  let unwritten: number | null = null

  const stop = (): void => {
    if (stopped) return
    stopped = true
    if (timer !== null) clearTimeout(timer)
    if (trailing !== null) clearTimeout(trailing)
    timer = null
    trailing = null
    for (const type of ACTIVITY_EVENTS) events.removeEventListener(type, onActivity, true)
    for (const type of RECHECK_EVENTS) events.removeEventListener(type, recheck)
    events.removeEventListener('pagehide', flush)
  }

  /** True while the session may go on; ends it, once, when the record says it is idle. */
  const alive = (): boolean => {
    if (stopped) return false
    const reading = read(storage, Date.now())
    if (reading === 'idle') {
      stop()
      onIdle()
      return false
    }
    return reading === 'active'
  }

  /** The next reading: at the record's limit, or sooner when the recheck interval is shorter. */
  const schedule = (): void => {
    if (timer !== null) clearTimeout(timer)
    let raw: string | null = null
    try {
      raw = storage.getItem(LAST_ACTIVITY_KEY)
    } catch {
      // Read again when the timer fires.
    }
    const at = Number(raw)
    const delay =
      raw === STAY_SIGNED_IN
        ? RECHECK_INTERVAL_MS
        : Number.isFinite(at)
          ? at + SESSION_IDLE_LIMIT_MS - Date.now()
          : 0
    timer = setTimeout(recheck, Math.max(0, Math.min(delay, RECHECK_INTERVAL_MS)))
  }

  function recheck(): void {
    if (alive()) schedule()
  }

  const record = (at: number): void => {
    lastWrite = at
    recordActivity(storage, at)
    schedule()
  }

  /** Writes the held-back input, unless another tab has since recorded a later one. */
  function flush(): void {
    if (trailing !== null) clearTimeout(trailing)
    trailing = null
    const at = unwritten
    unwritten = null
    if (at === null || !alive()) return
    let stored = Number.NaN
    try {
      stored = Number(storage.getItem(LAST_ACTIVITY_KEY))
    } catch {
      // Unreadable: write ours.
    }
    if (Number.isFinite(stored) && stored >= at) return
    record(at)
  }

  function onActivity(): void {
    if (!alive()) return
    const now = Date.now()
    if (now - lastWrite >= WRITE_INTERVAL_MS) {
      unwritten = null
      record(now)
      return
    }
    unwritten = now
    trailing ??= setTimeout(flush, lastWrite + WRITE_INTERVAL_MS - now)
  }

  if (alive()) record(Date.now())
  if (!stopped) {
    for (const type of ACTIVITY_EVENTS) {
      events.addEventListener(type, onActivity, { capture: true, passive: true })
    }
    for (const type of RECHECK_EVENTS) events.addEventListener(type, recheck)
    events.addEventListener('pagehide', flush)
  }
  return stop
}
