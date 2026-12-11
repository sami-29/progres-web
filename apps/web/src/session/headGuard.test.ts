import { SESSION_EXPIRY_MARGIN_MS, SESSION_IDLE_LIMIT_MS, SESSION_STORAGE_KEY } from '@progres/client'
import { LOCALES } from '@progres/i18n'
import { describe, expect, it } from 'vitest'
import { SCREEN_SLUGS, href, type ScreenName } from '../routes'
import { assertInlineScriptSafe, guardsSession, signedOutRedirectScript } from './headGuard'
import { LAST_ACTIVITY_KEY } from './idle'

const NOW = 1_800_000_000_000
const UUID = '3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a'
const OTHER_UUID = '9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d'

const entry = (expiresAt: number | null): string =>
  JSON.stringify({
    uuid: UUID,
    individualId: 1,
    establishmentId: 2,
    userId: 3,
    userName: 'Student',
    expiresAt,
  })

interface Run {
  readonly replaced: string[]
  readonly writes: string[]
  readonly hidden: boolean
  readonly threw: unknown
  /** Fires `pageshow` the way the browser does when it restores a page from its cache. */
  readonly pageshow: (persisted: boolean) => void
}

/**
 * Runs the script the way a browser runs an inline head script, with the globals it may touch
 * shadowed by fakes: the storage records every write, `location` records every replacement, and
 * the clock is pinned.
 */
const run = (script: string, storage: unknown): Run => {
  const replaced: string[] = []
  const style: { visibility?: string } = {}
  const location = { replace: (target: string) => replaced.push(target) }
  const document = { documentElement: { style } }
  const handlers: ((event: { persisted: boolean }) => void)[] = []
  const window = {
    addEventListener: (type: string, handler: (event: { persisted: boolean }) => void) => {
      if (type === 'pageshow') handlers.push(handler)
    },
  }
  const clock = { now: () => NOW }
  let threw: unknown = null
  try {
    new Function('localStorage', 'location', 'document', 'Date', 'window', script)(
      storage,
      location,
      document,
      clock,
      window,
    )
  } catch (error) {
    threw = error
  }
  const writes = storage instanceof RecordingStorage ? storage.writes : []
  return {
    replaced,
    writes,
    get hidden() {
      return style.visibility === 'hidden'
    },
    threw,
    pageshow: (persisted) => handlers.forEach((handler) => handler({ persisted })),
  }
}

/**
 * A storage that answers reads of the identity and the last activity, and records, then refuses,
 * every write. The activity defaults to this very moment: a session in use.
 */
class RecordingStorage {
  readonly writes: string[] = []
  constructor(
    public raw: string | null,
    public activity: string | null = String(NOW),
  ) {}
  getItem(key: string): string | null {
    if (key === SESSION_STORAGE_KEY) return this.raw
    return key === LAST_ACTIVITY_KEY ? this.activity : null
  }
  setItem(key: string): void {
    this.writes.push(`set ${key}`)
    throw new Error('the head script must not write storage')
  }
  removeItem(key: string): void {
    this.writes.push(`remove ${key}`)
    throw new Error('the head script must not write storage')
  }
  clear(): void {
    this.writes.push('clear')
    throw new Error('the head script must not write storage')
  }
}

const SIGN_IN = '/fr/connexion'

const signedOut: readonly (readonly [string, string | null])[] = [
  ['no stored identity', null],
  ['an identity that already expired', entry(NOW - 1)],
  ['an identity inside the expiry margin', entry(NOW + SESSION_EXPIRY_MARGIN_MS)],
  ['a corrupt entry', '{not json'],
  ['an entry with a malformed uuid', JSON.stringify({ uuid: 'nope', expiresAt: null })],
  ['a JSON null', 'null'],
]

const signedIn: readonly (readonly [string, string])[] = [
  ['an identity with no expiry', entry(null)],
  ['an identity that expires in an hour', entry(NOW + 3_600_000)],
  ['an identity one millisecond outside the margin', entry(NOW + SESSION_EXPIRY_MARGIN_MS + 1)],
]

const idle: readonly (readonly [string, string | null])[] = [
  ['no recorded activity', null],
  ['activity exactly thirty minutes old', String(NOW - SESSION_IDLE_LIMIT_MS)],
  ['activity an hour old', String(NOW - 3_600_000)],
  ['a corrupt activity record', 'soon'],
]

describe('the signed-out head script', () => {
  it.each(signedOut)('replaces the page with Connexion for %s, hiding it first', (_name, raw) => {
    const result = run(signedOutRedirectScript(SIGN_IN), new RecordingStorage(raw))
    expect(result.threw).toBeNull()
    expect(result.replaced).toEqual([SIGN_IN])
    expect(result.hidden).toBe(true)
  })

  it.each(signedIn)('leaves the page alone for %s', (_name, raw) => {
    const result = run(signedOutRedirectScript(SIGN_IN), new RecordingStorage(raw))
    expect(result.threw).toBeNull()
    expect(result.replaced).toEqual([])
    expect(result.hidden).toBe(false)
  })

  it.each(idle)('replaces a live session with Connexion for %s, hiding it first', (_name, activity) => {
    const result = run(signedOutRedirectScript(SIGN_IN), new RecordingStorage(entry(null), activity))
    expect(result.threw).toBeNull()
    expect(result.replaced).toEqual([SIGN_IN])
    expect(result.hidden).toBe(true)
  })

  it('leaves the page alone for activity one millisecond inside the idle limit', () => {
    const activity = String(NOW - SESSION_IDLE_LIMIT_MS + 1)
    const result = run(signedOutRedirectScript(SIGN_IN), new RecordingStorage(entry(null), activity))
    expect(result.replaced).toEqual([])
    expect(result.hidden).toBe(false)
  })

  it('still ends an expired identity whatever the activity says', () => {
    const result = run(signedOutRedirectScript(SIGN_IN), new RecordingStorage(entry(NOW - 1)))
    expect(result.replaced).toEqual([SIGN_IN])
  })

  it('never writes storage, signed in, signed out or idle', () => {
    for (const [, raw] of [...signedOut, ...signedIn]) {
      expect(run(signedOutRedirectScript(SIGN_IN), new RecordingStorage(raw)).writes).toEqual([])
    }
    for (const [, activity] of idle) {
      const storage = new RecordingStorage(entry(null), activity)
      expect(run(signedOutRedirectScript(SIGN_IN), storage).writes).toEqual([])
    }
  })

  it('never redirects when reading storage throws; the boot module decides', () => {
    const throwingRead = {
      getItem: () => {
        throw new DOMException('blocked', 'SecurityError')
      },
    }
    const result = run(signedOutRedirectScript(SIGN_IN), throwingRead)
    expect(result.threw).toBeNull()
    expect(result.replaced).toEqual([])
    expect(result.hidden).toBe(false)
  })

  it('never redirects when storage itself cannot be reached', () => {
    const unreachable = Object.defineProperty({}, 'getItem', {
      get() {
        throw new DOMException('blocked', 'SecurityError')
      },
    })
    const result = run(signedOutRedirectScript(SIGN_IN), unreachable)
    expect(result.threw).toBeNull()
    expect(result.replaced).toEqual([])

    const absent = run(signedOutRedirectScript(SIGN_IN), undefined)
    expect(absent.threw).toBeNull()
    expect(absent.replaced).toEqual([])
  })

  it('sends each locale to its own Connexion page', () => {
    for (const locale of LOCALES) {
      const result = run(signedOutRedirectScript(href(locale, 'signIn')), new RecordingStorage(null))
      expect(result.replaced).toEqual([`/${locale}/connexion`])
    }
  })

  it('cannot be closed early by the target it embeds', () => {
    const script = signedOutRedirectScript('/fr/connexion</script><script>alert(1)//')
    expect(script).not.toContain('</script')
    expect(run(script, new RecordingStorage(null)).replaced).toEqual([
      '/fr/connexion</script><script>alert(1)//',
    ])
  })

  it('checks again when the browser restores the page from its cache after a sign-out', () => {
    const storage = new RecordingStorage(entry(null))
    const result = run(signedOutRedirectScript(SIGN_IN), storage)
    expect(result.replaced).toEqual([])

    storage.raw = null
    result.pageshow(true)

    expect(result.replaced).toEqual([SIGN_IN])
    expect(result.hidden).toBe(true)
  })

  it('redirects a restored page when another student has signed in since', () => {
    const storage = new RecordingStorage(entry(null))
    const result = run(signedOutRedirectScript(SIGN_IN), storage)
    expect(result.replaced).toEqual([])

    storage.raw = JSON.stringify({ ...JSON.parse(entry(null)), uuid: OTHER_UUID })
    result.pageshow(true)

    expect(result.replaced).toEqual([SIGN_IN])
    expect(result.hidden).toBe(true)
  })

  it('redirects a page restored from the cache after the idle limit', () => {
    const storage = new RecordingStorage(entry(null))
    const result = run(signedOutRedirectScript(SIGN_IN), storage)
    expect(result.replaced).toEqual([])

    // Nobody touched the session since the page was put in the cache.
    storage.activity = String(NOW - SESSION_IDLE_LIMIT_MS)
    result.pageshow(true)

    expect(result.replaced).toEqual([SIGN_IN])
    expect(result.hidden).toBe(true)
  })

  it('leaves a restored page alone while the session is live, and ignores a fresh load', () => {
    const storage = new RecordingStorage(entry(null))
    const result = run(signedOutRedirectScript(SIGN_IN), storage)

    result.pageshow(true)
    storage.raw = null
    result.pageshow(false)

    expect(result.replaced).toEqual([])
    expect(result.hidden).toBe(false)
  })

  it('never names the cookie that holds the Credential', () => {
    expect(signedOutRedirectScript(SIGN_IN)).not.toMatch(/cookie/i)
  })
})

describe('the inline script check', () => {
  it('passes the generated script of every locale', () => {
    for (const locale of LOCALES) {
      const script = signedOutRedirectScript(href(locale, 'signIn'))
      expect(script).not.toMatch(/<\/script|<!--/i)
      expect(() => assertInlineScriptSafe(script)).not.toThrow()
    }
  })

  it.each(['</script>', '</SCRIPT ', '<!--', 'if (a <!-- b) {}'])('refuses %s', (text) => {
    expect(() => assertInlineScriptSafe(`var a = 1; ${text}`)).toThrow(/cannot be inlined/)
  })

  it('accepts a comparison that is neither of the two', () => {
    expect(assertInlineScriptSafe('if (a < b) {}')).toBe('if (a < b) {}')
  })
})

describe('which pages carry the head script', () => {
  it('guards every screen but Connexion, the CGU page included', () => {
    const screens = Object.keys(SCREEN_SLUGS) as ScreenName[]
    const unguarded = screens.filter((screen) => !guardsSession(screen))
    expect(unguarded).toEqual(['signIn'])
    expect(guardsSession('terms')).toBe(true)
    expect(guardsSession('home')).toBe(true)
  })
})
