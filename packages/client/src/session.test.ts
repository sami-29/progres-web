import { describe, expect, it } from 'vitest'
import { cookieAuth } from './auth'
import { createProgresClient } from './client'
import {
  SESSION_EXPIRY_MARGIN_MS,
  SESSION_STORAGE_KEY,
  browserSessionStore,
  sessionIsLive,
  type SessionIdentity,
  type StorageLike,
} from './session'
import { asStudentUuid } from './domain/ids'

const NOW = Date.UTC(2026, 11, 1, 9, 0, 0)
const UUID = '3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a'

const identity = (expiresAt: number | null): SessionIdentity => ({
  uuid: asStudentUuid(UUID),
  individualId: 1,
  establishmentId: 2,
  userId: 3,
  userName: 'Student',
  expiresAt,
})

const storage = (raw: string | null): StorageLike => {
  const values = new Map<string, string>()
  if (raw !== null) values.set(SESSION_STORAGE_KEY, raw)
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value)
    },
    removeItem: (key) => {
      values.delete(key)
    },
  }
}

/** Restore on the web client, at a fixed clock: the authority the head check must agree with. */
const restores = async (raw: string | null): Promise<boolean> => {
  const realNow = Date.now
  Date.now = () => NOW
  try {
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      store: browserSessionStore(storage(raw)),
      fetch: async () => {
        throw new Error('restore is local and must not reach the network')
      },
    })
    const restored = await client.restore()
    await client.endSession()
    return restored !== null
  } finally {
    Date.now = realNow
  }
}

/** What a head script can do before any bundle loads: read the raw entry and apply the rule. */
const headCheck = (raw: string | null): boolean => {
  // The rule must run from its own source text alone: no import, no closure over a constant.
  const rule = new Function(`return (${String(sessionIsLive)})`)() as typeof sessionIsLive
  try {
    return rule(raw === null ? null : JSON.parse(raw), NOW)
  } catch {
    return false
  }
}

const entries: readonly (readonly [string, string | null])[] = [
  ['no entry', null],
  ['an entry with no expiry', JSON.stringify(identity(null))],
  ['an entry that expires in an hour', JSON.stringify(identity(NOW + 3_600_000))],
  ['an entry inside the expiry margin', JSON.stringify(identity(NOW + SESSION_EXPIRY_MARGIN_MS))],
  ['an entry one millisecond outside the margin', JSON.stringify(identity(NOW + SESSION_EXPIRY_MARGIN_MS + 1))],
  ['an entry that already expired', JSON.stringify(identity(NOW - 1))],
  ['a corrupt entry', '{not json'],
  ['an entry without a uuid', JSON.stringify({ expiresAt: null })],
  ['an entry with a malformed uuid', JSON.stringify({ ...identity(null), uuid: 'not-a-uuid' })],
  ['a JSON array', '[]'],
  ['a JSON null', 'null'],
]

describe('the stored Session identity presence and expiry rule', () => {
  it('treats the margin as already expired, and one millisecond beyond it as live', () => {
    expect(sessionIsLive(identity(NOW + SESSION_EXPIRY_MARGIN_MS), NOW)).toBe(false)
    expect(sessionIsLive(identity(NOW + SESSION_EXPIRY_MARGIN_MS + 1), NOW)).toBe(true)
    expect(sessionIsLive(identity(null), NOW)).toBe(true)
    expect(sessionIsLive(null, NOW)).toBe(false)
  })

  it.each(entries)('agrees with restore for %s, even inlined from its own source', async (_name, raw) => {
    const live = await restores(raw)
    expect(headCheck(raw)).toBe(live)
  })
})
