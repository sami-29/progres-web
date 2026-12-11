import { UPSTREAM_ORIGIN, matchAllowedRoute, type AllowedRoute } from '@progres/client'

/** The cookie carries the Credential and is never readable by page scripts (ADR 0003). */
export const SESSION_COOKIE = '__Host-progres_session'

/** The one route the proxy answers itself instead of forwarding. */
export const LOGOUT_PATH = '/api/session/logout'

export const WEB_ORIGIN = 'https://progres.samibentaleb.com'

/** Astro's local dev port, so a write works from `pnpm dev:web` without weakening production. */
export const DEV_ORIGINS = ['http://localhost:4321', 'http://127.0.0.1:4321'] as const

/**
 * How the proxy names itself to MESRS. MESRS filters api-webetu.mesrs.dz by user agent; the
 * proxy never imitates the official app's agent, and never forwards the browser's.
 */
export const UPSTREAM_USER_AGENT = 'ProgresWeb/1'

const RATE_LIMIT = { limit: 10, windowMs: 5 * 60_000 }
const UPSTREAM_TIMEOUT_MS = 20_000

/** The operations whose 200 body carries a Credential the proxy must move into the cookie. */
const TOKEN_OPERATIONS = new Set(['login', 'enableMfa'])

export type UpstreamFetch = (input: string, init: RequestInit) => Promise<Response>

/** Only these four facts ever reach the logs (ADR 0001). */
export interface ProxyLogEntry {
  readonly method: string
  readonly route: string
  readonly status: number
  readonly ms: number
}

export type ProxyAuditOperationType = 'auth' | 'consultation' | 'modification' | 'logout'

/**
 * Metadata-only audit logbook entry per Loi n° 25-11 Art. 41 bis 3.
 * Never contains plaintext matricules, passwords, cookies, JWTs, or bodies.
 */
export interface ProxyAuditEntry {
  readonly timestamp: string
  readonly operationType: ProxyAuditOperationType
  readonly routeTemplate: string
  readonly method: string
  readonly status: number
  readonly ms: number
  readonly subjectRef: string | null
}

export const formatAuditLine = (entry: ProxyAuditEntry): string => JSON.stringify(entry)

export interface ProxyEnv {
  /** `1` opts into the local dev origins; absent in production, where they are rejected. */
  readonly PROGRES_DEV_ORIGINS?: string
  /**
   * The host the deployment is served from, when it differs from `WEB_ORIGIN` (a preview URL,
   * for example). Set it in the deployment's variables; it is never read from a request, because
   * `Origin` is attacker-supplied.
   */
  readonly PROGRES_WEB_ORIGIN?: string
}

/**
 * What the deployment mount knows and the proxy must not guess. The client address is the
 * platform's value (Astro's `clientAddress`, which Cloudflare derives from the connection it
 * terminated), never a request header a client can rotate.
 */
export interface ApiRequestContext {
  /** The trusted client address for the rate-limit bucket; unset falls back to one local bucket. */
  readonly clientAddress?: string
}

export interface ApiProxyOptions {
  readonly fetchUpstream?: UpstreamFetch
  readonly now?: () => number
  readonly log?: (entry: ProxyLogEntry) => void
  readonly auditLog?: (entry: ProxyAuditEntry) => void
  readonly rateLimit?: { readonly limit: number; readonly windowMs: number }
  readonly upstreamTimeoutMs?: number
}

const UNSAFE_PATH = /%(?:2f|5c|7b|7d)|[{}]|[\u0000-\u001f\u007f]/i
const DOT_SEGMENT = /^(?:\.|%2e)(?:\.|%2e)?$/i

/**
 * A path is only considered at all when no segment can change what it means once the
 * upstream resolves it: encoded separators, encoded dot segments and raw braces are out.
 */
const isForwardablePath = (pathname: string): boolean => {
  if (!pathname.startsWith('/api/')) return false
  if (UNSAFE_PATH.test(pathname)) return false
  return !pathname.split('/').some((segment) => DOT_SEGMENT.test(segment))
}

const sessionCookie = (token: string, maxAge: number): string =>
  `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`

const clearedSessionCookie = (): string =>
  `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`

/** Only the response headers the client needs; anything else stays on the upstream hop. */
const SAFE_RESPONSE_HEADERS = new Set(['content-type'])

const passthroughHeaders = (upstream: Response): Headers => {
  const headers = new Headers()
  for (const [name, value] of upstream.headers) {
    if (!SAFE_RESPONSE_HEADERS.has(name)) continue
    headers.set(name, value)
  }
  return headers
}

const withBody = (upstream: Response, body: BodyInit | null): Response =>
  new Response(body, { status: upstream.status, headers: passthroughHeaders(upstream) })

const jsonBody = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })

/**
 * Reads the Credential out of a token-bearing success body, drops it from the body and
 * turns the JWT `exp` into the cookie's lifetime. `null` means the upstream broke the
 * contract, and the proxy fails closed rather than hand out an unusable session.
 */
const captureCredential = async (
  operationId: string,
  upstream: Response,
  nowMs: number,
): Promise<{ response: Response; cookie: string | null } | null> => {
  const text = await upstream.text()
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null

  const body = { ...(parsed as Record<string, unknown>) }
  if (operationId === 'enableMfa' && body.valid !== true) {
    delete body.token
    return { response: jsonBody(upstream.status, body), cookie: null }
  }

  const token = body.token
  if (typeof token !== 'string') return null
  if (operationId === 'login' && typeof body.uuid !== 'string') return null

  const expiresAt = tokenExpirySeconds(token)
  if (expiresAt === null) return null
  const maxAge = Math.floor(expiresAt - nowMs / 1000)
  if (maxAge <= 0) return null

  delete body.token
  // The JWT `exp` is the only expiry the proxy trusts. On web the token never reaches the
  // client, so the field it would otherwise read (`expirationDate`, which the official app
  // ignores) is replaced with the verified value; the client can then apply its 60 s margin
  // even when MESRS sent no usable expirationDate.
  if (operationId === 'login') {
    body.expirationDate = new Date(expiresAt * 1000).toISOString()
  }
  return { response: jsonBody(upstream.status, body), cookie: sessionCookie(token, maxAge) }
}

type JwtClaims = Record<string, unknown>

const decodeJwtPayload = (token: string): JwtClaims | null => {
  const [, payload] = token.split('.')
  if (payload === undefined || payload === '') return null
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
    const bytes = Uint8Array.from(atob(padded), (character) => character.charCodeAt(0))
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes))
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as JwtClaims)
      : null
  } catch {
    return null
  }
}

/** The request path, or `null` for a URL the runtime cannot parse (answered as not found). */
const requestPathname = (request: Request): string | null => {
  try {
    return new URL(request.url).pathname
  } catch {
    return null
  }
}

/** The JWT `exp` in epoch seconds, or `null` when the token is not a readable JWT. */
const tokenExpirySeconds = (token: string): number | null => {
  let claims: JwtClaims | null
  try {
    claims = decodeJwtPayload(token)
  } catch {
    return null
  }
  if (claims === null) return null
  const exp = claims.exp
  return typeof exp === 'number' && Number.isFinite(exp) ? exp : null
}

const UUID_VALUE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * The student the Credential belongs to. The captured login token carries the same `uuid` as
 * the login body; a token without one cannot be checked locally and is left to upstream.
 */
const tokenSubject = (token: string): string | null => {
  let claims: JwtClaims | null
  try {
    claims = decodeJwtPayload(token)
  } catch {
    return null
  }
  if (claims === null) return null
  const uuid = claims.uuid
  return typeof uuid === 'string' && UUID_VALUE.test(uuid) ? uuid.toLowerCase() : null
}

const decodeSegment = (value: string): string => {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/** The named path parameters of an allowlisted template, rebuilt from the concrete path. */
const pathParams = (template: string, pathname: string): Record<string, string> | null => {
  const templateSegments = template.split('/')
  const pathSegments = pathname.split('/')
  if (templateSegments.length !== pathSegments.length) return null
  const params: Record<string, string> = {}
  for (const [index, segment] of templateSegments.entries()) {
    const value = pathSegments[index]
    if (value === undefined) return null
    if (segment.startsWith('{') && segment.endsWith('}')) {
      params[segment.slice(1, -1)] = decodeSegment(value)
    }
  }
  return params
}

/**
 * A route whose path names a student must name the student holding the cookie. A mismatch is
 * answered 404 like an unknown path, so the proxy cannot be used to probe another account.
 * `{diaId}` has no local owner and is documented as the residual cross-account assumption.
 */
const isForeignOwner = (request: Request, route: AllowedRoute): boolean => {
  if (!route.authenticated) return false
  const pathname = requestPathname(request)
  if (pathname === null) return false
  const params = pathParams(route.template, pathname)
  if (params === null || params.uuid === undefined) return false
  const token = readSessionToken(request.headers.get('cookie'))
  if (token === null) return false
  const subject = tokenSubject(token)
  if (subject === null) return false
  return params.uuid.toLowerCase() !== subject
}

const readSessionToken = (cookieHeader: string | null): string | null => {
  if (cookieHeader === null) return null
  for (const entry of cookieHeader.split(';')) {
    const [name, ...value] = entry.trim().split('=')
    if (name === SESSION_COOKIE) {
      const token = value.join('=')
      return token === '' ? null : token
    }
  }
  return null
}

export function createApiProxy(options: ApiProxyOptions = {}) {
  const fetchUpstream: UpstreamFetch =
    options.fetchUpstream ?? ((input, init) => fetch(input, init))
  const now = options.now ?? (() => Date.now())
  const log = options.log ?? ((entry: ProxyLogEntry) => console.log(formatLog(entry)))
  const auditLog = options.auditLog
  const upstreamTimeoutMs = options.upstreamTimeoutMs ?? UPSTREAM_TIMEOUT_MS
  const rateLimit = options.rateLimit ?? RATE_LIMIT
  // In this isolate's memory only: the repo has no Cloudflare rate-limit binding, so the
  // login bucket is per isolate, not global across the deployment (ADR 0001 keeps the proxy
  // stateless in intent).
  const buckets = new Map<string, { count: number; resetAt: number }>()

  return async function handleApiRequest(
    request: Request,
    env: ProxyEnv = {},
    context: ApiRequestContext = {},
  ): Promise<Response> {
    const startedAt = now()
    const method = request.method.toUpperCase()
    const allowedOrigins = allowedOriginsFor(env)
    const clientAddress = context.clientAddress?.trim() || 'local'

    let auditSubjectRaw: string | null = null
    let matchedOperationId: string | undefined

    const respond = async (response: Response, route: string): Promise<Response> => {
      const finishedAt = now()
      const ms = Math.max(0, finishedAt - startedAt)
      response.headers.set('cache-control', 'no-store')
      log({ method, route, status: response.status, ms })
      if (auditLog !== undefined) {
        const subjectRef =
          auditSubjectRaw !== null ? await sha256ShortHex(auditSubjectRaw) : null
        auditLog({
          timestamp: new Date(finishedAt).toISOString(),
          operationType: auditOperationType(method, route, matchedOperationId),
          routeTemplate: route,
          method,
          status: response.status,
          ms,
          subjectRef,
        })
      }
      return response
    }

    const pathname = requestPathname(request)
    if (pathname === null) return respond(notFound(), '(unmatched)')

    if (!isForwardablePath(pathname)) return respond(notFound(), '(unmatched)')

    if (pathname === LOGOUT_PATH && method === 'POST') {
      if (isForeignRequest(request, method, allowedOrigins)) return respond(forbidden(), LOGOUT_PATH)
      return respond(
        new Response(null, { status: 204, headers: { 'set-cookie': clearedSessionCookie() } }),
        LOGOUT_PATH,
      )
    }

    const route = matchAllowedRoute(method, pathname)
    if (!route) return respond(notFound(), '(unmatched)')
    matchedOperationId = route.operationId
    const routeUuid = pathParams(route.template, pathname)?.uuid
    if (routeUuid !== undefined && routeUuid !== '') auditSubjectRaw = routeUuid.toLowerCase()
    if (isForeignRequest(request, method, allowedOrigins)) return respond(forbidden(), route.template)
    if (isForeignOwner(request, route)) return respond(notFound(), route.template)

    // A reserved attempt is released unless the upstream refuses the credential, so only a
    // failed sign-in charges the bucket and a success never does.
    let reserved: string | null = null
    if (route.rateLimit === 'login') {
      const username = await loginUsername(request)
      if (username !== '') auditSubjectRaw = username
      reserved = await rateLimitKey(clientAddress, username)
      const attempt = reserveAttempt(buckets, reserved, now(), rateLimit)
      if (!attempt.allowed) {
        return respond(
          new Response(JSON.stringify({ error: 'too_many_attempts' }), {
            status: 429,
            headers: {
              'content-type': 'application/json',
              'retry-after': String(attempt.retryAfter),
            },
          }),
          route.template,
        )
      }
    }

    let upstream: Response
    try {
      const body = method === 'GET' || method === 'HEAD' ? undefined : await request.arrayBuffer()
      upstream = await fetchUpstream(upstreamUrl(pathname), {
        method,
        headers: upstreamHeaders(request, route),
        body,
        signal: AbortSignal.timeout(upstreamTimeoutMs),
      })
    } catch (error) {
      if (reserved !== null) releaseAttempt(buckets, reserved, now())
      const timedOut = isTimeout(error)
      return respond(
        jsonResponse(
          { error: timedOut ? 'upstream_timeout' : 'upstream_unreachable' },
          timedOut ? 504 : 502,
        ),
        route.template,
      )
    }

    if (reserved !== null && upstream.status !== 401 && upstream.status !== 403) {
      releaseAttempt(buckets, reserved, now())
      reserved = null
    }

    if (upstream.ok && TOKEN_OPERATIONS.has(route.operationId)) {
      const captured = await captureCredential(route.operationId, upstream, now())
      if (captured === null) {
        return respond(jsonResponse({ error: 'upstream_contract' }, 502), route.template)
      }
      if (captured.cookie !== null) captured.response.headers.append('set-cookie', captured.cookie)
      return respond(captured.response, route.template)
    }

    const response =
      upstream.status === 204 || upstream.status === 304
        ? new Response(null, { status: upstream.status, headers: passthroughHeaders(upstream) })
        : withBody(upstream, upstream.body)

    if (upstream.status === 401) response.headers.append('set-cookie', clearedSessionCookie())

    return respond(response, route.template)
  }
}

/**
 * The only outbound URL the proxy can build: an allowlisted path resolved against the one
 * fixed origin (ADR 0007). The origin check makes a path that changed the target impossible.
 */
const upstreamUrl = (pathname: string): string => {
  const url = new URL(pathname, UPSTREAM_ORIGIN)
  if (url.origin !== UPSTREAM_ORIGIN) throw new Error('upstream origin mismatch')
  return url.toString()
}

const notFound = (): Response => new Response(null, { status: 404 })

const forbidden = (): Response => new Response(null, { status: 403 })

const jsonResponse = (body: unknown, status: number): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })

const formatLog = ({ method, route, status, ms }: ProxyLogEntry): string =>
  `${method} ${route} ${status} ${ms}ms`

const auditOperationType = (
  method: string,
  routeTemplate: string,
  operationId?: string,
): ProxyAuditOperationType => {
  if (routeTemplate === LOGOUT_PATH) return 'logout'
  if (operationId === 'login' || operationId === 'getMfaStatus') return 'auth'
  if (method === 'GET' || method === 'HEAD') return 'consultation'
  return 'modification'
}

const sha256ShortHex = async (value: string): Promise<string> => {
  const bytes = new TextEncoder().encode(value)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest).slice(0, 8), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
}

const allowedOriginsFor = (env: ProxyEnv): ReadonlySet<string> => {
  const origins = new Set<string>([WEB_ORIGIN])
  const configured = configuredOrigin(env.PROGRES_WEB_ORIGIN, env.PROGRES_DEV_ORIGINS === '1')
  if (configured !== null) origins.add(configured)
  if (env.PROGRES_DEV_ORIGINS === '1') for (const origin of DEV_ORIGINS) origins.add(origin)
  return origins
}

/** An `https` origin from configuration, or nothing: a malformed value must not loosen the check. */
const configuredOrigin = (value: string | undefined, allowInsecure: boolean): string | null => {
  if (value === undefined) return null
  try {
    const url = new URL(value)
    if (url.protocol === 'https:') return url.origin
    // A machine on the local network serves the app over plain http. That is only trusted when
    // the dev-origins flag is on, so a deployment never weakens the gate by configuration alone.
    return allowInsecure && url.protocol === 'http:' ? url.origin : null
  } catch {
    return null
  }
}

/**
 * Every request is origin-checked, reads included: `SameSite=Strict` does not separate sibling
 * subdomains, so a read carrying a foreign `Origin` must not ride the cookie. A read with no
 * `Origin` is a top-level navigation or a same-origin fetch; a write without one is refused.
 */
const isForeignRequest = (
  request: Request,
  method: string,
  allowedOrigins: ReadonlySet<string>,
): boolean => {
  const origin = request.headers.get('origin')
  if (origin === null) return method !== 'GET' && method !== 'HEAD'
  return !allowedOrigins.has(origin)
}

/** Only the headers the upstream contract needs; a client `authorization` is never echoed. */
const upstreamHeaders = (request: Request, route: AllowedRoute): Headers => {
  const headers = new Headers({ 'user-agent': UPSTREAM_USER_AGENT })
  const accept = request.headers.get('accept')
  if (accept !== null) headers.set('accept', accept)
  const contentType = request.headers.get('content-type')
  if (contentType !== null) headers.set('content-type', contentType)

  if (route.authenticated) {
    const token = readSessionToken(request.headers.get('cookie'))
    if (token !== null) headers.set('authorization', token)
  }
  return headers
}

const isTimeout = (error: unknown): boolean =>
  error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** The account a login attempt names; it is hashed, never stored raw and never logged. */
const loginUsername = async (request: Request): Promise<string> => {
  try {
    const body: unknown = await request.clone().json()
    if (!isRecord(body) || typeof body.username !== 'string') return ''
    return body.username.trim().toLowerCase()
  } catch {
    return ''
  }
}

/** FNV-1a keeps the key short and dependency-free; this is a bucket key, not a secret. */
const credentialHash = (username: string): string => {
  let hash = 0x811c9dc5
  for (let index = 0; index < username.length; index += 1) {
    hash ^= username.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

/**
 * The part of an address that identifies one client for the limiter: an IPv4 address whole, an
 * IPv6 address as its /48 prefix. A subscriber can hold a whole /48 (tunnel brokers hand them out
 * free), so a narrower prefix would hand out a fresh bucket per subnet. The bucket is also keyed on
 * the attempted account, so a wide prefix only merges attempts on the same matricule. An
 * IPv4-mapped IPv6 address counts as its IPv4 address.
 */
export const limiterAddress = (address: string): string => {
  const bare = address.split('%')[0] ?? address
  if (!bare.includes(':')) return address
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(bare)
  if (mapped?.[1] !== undefined) return mapped[1]
  if (bare.includes('.')) return address
  const compressed = bare.includes('::')
  const [head = '', tail = ''] = bare.split('::')
  const groups = (text: string): string[] => (text === '' ? [] : text.split(':'))
  const first = groups(head)
  const last = compressed ? groups(tail) : []
  const all = compressed
    ? [...first, ...Array<string>(Math.max(0, 8 - first.length - last.length)).fill('0'), ...last]
    : first
  if (all.length !== 8 || !all.every((group) => /^[0-9a-f]{1,4}$/i.test(group))) return address
  return `${all.slice(0, 3).map((group) => parseInt(group, 16).toString(16)).join(':')}::/48`
}

/**
 * One bucket per (trusted address, attempted account): a neighbour behind a shared NAT or in the
 * same IPv6 /48 cannot lock out a different matricule, though ten failures on the same matricule
 * lock it out for everyone behind that address. Rotating a request header cannot buy a fresh
 * bucket because no header is read.
 */
const rateLimitKey = async (address: string, username: string): Promise<string> =>
  `${limiterAddress(address)}\u0000${credentialHash(username)}`

const reserveAttempt = (
  buckets: Map<string, { count: number; resetAt: number }>,
  key: string,
  at: number,
  { limit, windowMs }: { readonly limit: number; readonly windowMs: number },
): { allowed: boolean; retryAfter: number } => {
  if (buckets.size > 1_000) {
    for (const [candidate, bucket] of buckets) if (at >= bucket.resetAt) buckets.delete(candidate)
  }

  const bucket = buckets.get(key)
  if (bucket === undefined || at >= bucket.resetAt) {
    buckets.set(key, { count: 1, resetAt: at + windowMs })
    return { allowed: true, retryAfter: 0 }
  }
  if (bucket.count >= limit) {
    return {
      allowed: false,
      retryAfter: Math.max(1, Math.ceil((bucket.resetAt - at) / 1000)),
    }
  }
  bucket.count += 1
  return { allowed: true, retryAfter: 0 }
}

/** A success, a timeout or an upstream fault is not a credential failure and costs nothing. */
const releaseAttempt = (
  buckets: Map<string, { count: number; resetAt: number }>,
  key: string,
  at: number,
): void => {
  const bucket = buckets.get(key)
  if (bucket === undefined || at >= bucket.resetAt) return
  if (bucket.count > 0) bucket.count -= 1
}

/** What a Worker entry mounts for `/api/*`; every other path is the static build (ADR 0002). */
export const handleApiRequest = createApiProxy()
