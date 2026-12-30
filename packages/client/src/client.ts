import type { AuthStrategy } from './auth'
import { base64, decodeBase64Prefix } from './base64'
import type { LevelId, ModuleId, OfferId, StudentUuid } from './domain/ids'
import {
  toAcademicYear,
  toAccommodations,
  toAnnouncements,
  toAnnualReport,
  toCcGrades,
  toDischarge,
  toEnrollments,
  toExamGrades,
  toExamSchedule,
  toGroups,
  toPeriods,
  toPeriodReports,
  toRegistrationWilaya,
  toSessionIdentity,
  toSetramCard,
  toStudent,
  toTimetable,
  toTransportRequest,
  toUncapturedPayload,
  toUncapturedRows,
} from './domain/normalize'
import type {
  AcademicYear,
  Accommodation,
  Announcement,
  AnnualReport,
  AppealMotive,
  CcGrade,
  Discharge,
  Enrollment,
  ExamGrade,
  ExamScheduleEntry,
  Group,
  Period,
  PeriodReport,
  SetramCard,
  Student,
  TimetableSession,
  TransportRequest,
  UncapturedPayload,
  UncapturedRows,
} from './domain/types'
import {
  InvalidCredentialsError,
  type ProgresClientError,
  SessionEndedError,
  RequestTimeoutError,
  TooManyAttemptsError,
  UpstreamError,
} from './errors'
import { jwtExpiry } from './jwt'
import {
  SESSION_EXPIRY_MARGIN_MS,
  browserSessionStore,
  sessionIsLive,
  type SessionIdentity,
  type SessionStore,
} from './session'
import type {
  Wire,
  WireAnnualReport,
  WireDia,
  WireDischarge,
  WireIndividu,
  WireLoginResponse,
} from './wire'

/** The transport seam: the platform `fetch` in production, a fake in tests. */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export interface LoginCredentials {
  /** The student's matricule. */
  readonly username: string
  readonly password: string
  /** The second factor, sent only for an account that requires it. */
  readonly code?: string
}

export interface ProgresClientOptions {
  /** The upstream origin, or `''` on web where the same-origin proxy answers `/api/*`. */
  readonly baseUrls: { readonly progres: string }
  readonly auth: AuthStrategy
  readonly store?: SessionStore
  readonly fetch?: FetchLike
  readonly timeoutMs?: number
}

export interface ProgresClient {
  /** Pre-login, matricule only, never cached: a stale flag would show the wrong screen. */
  getMfaStatus(username: string): Promise<boolean>
  login(credentials: LoginCredentials): Promise<SessionIdentity>
  /** The student record, read once signed in; the CGU gate reads `termsAccepted` from it. */
  getStudent(uuid: StudentUuid): Promise<Student>
  /**
   * The student's photo as a `data:` URL, or `null` when MESRS has none on file — a missing
   * photo is an empty answer, not an error, so screens can fall back to initials.
   */
  getStudentPhoto(uuid: StudentUuid): Promise<string | null>
  /**
   * The establishment's logo as a `data:` URL, or `null` for anything that is not a usable
   * image: a failed read, an empty answer, a body that is not base64 of a known image type. The
   * logo is decoration, so a failure is never an error; only an ended session is raised (ADR 0010).
   */
  getEstablishmentLogo(establishmentId: number): Promise<string | null>
  /**
   * Accepts the CGU. A write is sent once and never retried here: a repeated POST is a
   * repeated act, and a failure that may have reached MESRS is the screen's Unconfirmed state.
   */
  acceptTerms(uuid: StudentUuid): Promise<void>
  /** Every enrollment of the student, current year first is the screen's job, not the client's. */
  getEnrollments(uuid: StudentUuid): Promise<Enrollment[]>
  /** The group and section of one enrollment; empty when MESRS published none. */
  getGroups(diaId: number): Promise<Group[]>
  /** The academic year MESRS is in, or `null` when it answered nothing usable. */
  getCurrentYear(): Promise<AcademicYear | null>
  /** The weekly timetable of one enrollment; empty when MESRS published none. */
  getTimetable(diaId: number): Promise<TimetableSession[]>
  /**
   * The exam schedule of the offer and level the selected enrollment reads; empty when MESRS
   * published none. It is an offer-level read, not an enrollment-level one.
   */
  getExamSchedule(offerId: OfferId, levelId: LevelId): Promise<ExamScheduleEntry[]>
  /** The teaching periods of a level; a grade row's `idPeriode` resolves through this list. */
  getPeriods(levelId: LevelId): Promise<Period[]>
  /** Exam grades for one enrollment; each row's period is resolved from the period list. */
  getExamGrades(diaId: number, periods: readonly Period[]): Promise<ExamGrade[]>
  /** Continuous-assessment grades; each row carries its own period label on the wire. */
  getCcGrades(diaId: number): Promise<CcGrade[]>
  /**
   * Files an appeal against one exam grade. One bodyless POST, never retried here: a repeat may
   * file a second appeal MESRS has no way to withdraw (ADR 0005).
   */
  appealExamGrade(diaId: number, moduleId: ModuleId, motive: AppealMotive): Promise<void>
  /** The continuous-assessment appeal; same one-shot rule as the exam one. */
  appealAssessmentGrade(
    diaId: number,
    moduleId: ModuleId,
    motive: AppealMotive,
  ): Promise<void>
  /** Home-screen announcements; an absent payload is the one empty answer, `[]`. */
  listAnnouncements(): Promise<Announcement[]>
  /** Local only: a stored identity or signed out, never a network call (ADR 0003). */
  restore(): Promise<SessionIdentity | null>
  /** The live session, or `null` once it ended or before sign-in. */
  session(): SessionIdentity | null
  /** One event per session, however many requests fail together. Returns an unsubscribe. */
  onSessionEnded(listener: (identity: SessionIdentity) => void): () => void
  /**
   * A deliberate end: abort in-flight requests, null the session, clear the store and emit the
   * one `onSessionEnded` event. A logout in any tab calls this so a late answer cannot land.
   */
  endSession(): Promise<void>
  /** Per-period grade reports of one enrollment; an empty answer is no report. */
  listPeriodReports(uuid: StudentUuid, diaId: number): Promise<PeriodReport[]>
  /** The annual report; MESRS answers an array and the client reads its first element. */
  getAnnualReport(uuid: StudentUuid, diaId: number): Promise<AnnualReport | null>
  /** The five `sit_*` discharge levels; `/quitus` answers an array of at most one row. */
  getDischarge(uuid: StudentUuid): Promise<Discharge | null>
  /** Absences; the non-empty row shape was never captured, so only presence is returned. */
  listAbsences(uuid: StudentUuid): Promise<UncapturedRows | null>
  /** Exclusions; same uncaptured-row caveat as absences. */
  listExclusions(uuid: StudentUuid): Promise<UncapturedRows | null>
  /** Academic leave; same uncaptured-row caveat as absences. */
  getAcademicLeave(uuid: StudentUuid): Promise<UncapturedRows | null>
  /** Outstanding fees; the non-empty object shape was never captured. */
  listDebts(uuid: StudentUuid): Promise<UncapturedPayload | null>
  /** The bus transport request of one enrollment; `null` is no request. */
  getTransportRequest(uuid: StudentUuid, diaId: number): Promise<TransportRequest | null>
  /** The SETRAM transport card of one enrollment; `null` is no card. */
  getSetramCard(uuid: StudentUuid, diaId: number): Promise<SetramCard | null>
  /** The wilaya of registration, a bare JSON string upstream. */
  getRegistrationWilaya(diaId: number): Promise<string | null>
  /** The residence history of the student; `null` upstream is no record. */
  listAccommodationRequests(uuid: StudentUuid): Promise<Accommodation[]>
}

const DEFAULT_TIMEOUT_MS = 20_000

/** One initial attempt plus at most two retries. */
const MAX_RETRIES = 2

/** `setTimeout` cannot wait longer than this; a longer expiry is re-armed in steps. */
const MAX_TIMEOUT_MS = 2_147_483_647

const LOGIN_PATH = '/api/authentication/v1/'
const MFA_STATUS_PATH = '/api/authentication/v1/mfa/isMfaEnabled'
const studentPath = (uuid: StudentUuid): string => `/api/infos/bac/${uuid}/individu`
const photoPath = (uuid: StudentUuid): string => `/api/infos/image/${uuid}`
const logoPath = (establishmentId: number): string =>
  `/api/infos/logoEtablissement/${establishmentId}`
const acceptTermsPath = (uuid: StudentUuid): string => `/api/infos/acceptecgu/${uuid}`
const enrollmentsPath = (uuid: StudentUuid): string => `/api/infos/bac/${uuid}/dias`
const groupsPath = (diaId: number): string => `/api/infos/dia/${diaId}/groups`
const periodsPath = (levelId: LevelId): string => `/api/infos/niveau/${levelId}/periodes`
const examGradesPath = (diaId: number): string =>
  `/api/infos/planningSession/dia/${diaId}/noteExamens`
const ccGradesPath = (diaId: number): string => `/api/infos/controleContinue/dia/${diaId}/notesCC`
const appealPath = (
  kind: 'exam' | 'cc',
  diaId: number,
  moduleId: ModuleId,
  motive: AppealMotive,
): string =>
  `${kind === 'exam' ? '/api/infos/noteExamens' : '/api/infos/noteCC'}/dia/${diaId}/${moduleId}/recours/${encodeURIComponent(motive.trim())}`
const CURRENT_YEAR_PATH = '/api/infos/AnneeAcademiqueEncours'
const timetablePath = (diaId: number): string => `/api/infos/seanceEmploi/inscription/${diaId}`
const examSchedulePath = (offerId: OfferId, levelId: LevelId): string =>
  `/api/infos/Examens/${offerId}/niveau/${levelId}/examens`
const ANNOUNCEMENTS_PATH = '/api/infos/bannerInformations'
const periodReportsPath = (uuid: StudentUuid, diaId: number): string =>
  `/api/infos/bac/${uuid}/dias/${diaId}/periode/bilans`
const annualReportPath = (uuid: StudentUuid, diaId: number): string =>
  `/api/infos/bac/${uuid}/dia/${diaId}/annuel/bilan`
const dischargePath = (uuid: StudentUuid): string => `/api/infos/bac/${uuid}/quitus`
const absencesPath = (uuid: StudentUuid): string => `/api/infos/bac/${uuid}/absences`
const exclusionsPath = (uuid: StudentUuid): string => `/api/infos/bac/${uuid}/exclusions`
const academicLeavePath = (uuid: StudentUuid): string => `/api/infos/bac/${uuid}/conges`
const debtsPath = (uuid: StudentUuid): string => `/api/infos/dettes/${uuid}`
const transportRequestPath = (uuid: StudentUuid, diaId: number): string =>
  `/api/infos/demandeTransport/${uuid}/${diaId}`
const setramCardPath = (uuid: StudentUuid, diaId: number): string =>
  `/api/infos/getCardeTransportSetram/${uuid}/${diaId}`
const registrationWilayaPath = (diaId: number): string => `/api/infos/wilayaInscription/${diaId}`
const accommodationPath = (uuid: StudentUuid): string =>
  `/api/infos/bac/${uuid}/demandesHebregement`

/** How one request is sent. A write sets `retries: 0`; reads keep the standard policy. */
interface SendOptions {
  readonly method?: 'GET' | 'POST'
  readonly body?: unknown
  readonly retries?: number
  readonly endsSession?: boolean
}

/** The two image formats MESRS serves a photo in: JPEG and PNG. */
const hasImageSignature = (header: Uint8Array): boolean => {
  if (header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
    return true
  }
  return (
    header.length >= 4 &&
    header[0] === 0x89 &&
    header[1] === 0x50 &&
    header[2] === 0x4e &&
    header[3] === 0x47
  )
}

const isAscii = (bytes: Uint8Array): boolean => {
  for (let index = 0; index < bytes.length; index += 1) {
    if ((bytes[index] ?? 0) >= 0x80) return false
  }
  return true
}

const asciiText = (bytes: Uint8Array): string => {
  let out = ''
  for (let index = 0; index < bytes.length; index += 1) {
    out += String.fromCharCode(bytes[index] ?? 0)
  }
  return out
}

/**
 * MESRS labels its photo response `image/jpeg;charset=UTF-8` while sending ASCII base64 text
 * instead of raw JPEG bytes (`mesrs-authenticated-shapes.md`, R3 image). Base64 JPEG or PNG text
 * is wrapped as it is, so neither mobile nor web receives double-encoded data; raw JPEG or PNG
 * bytes are encoded once.
 */
const photoDataUrl = (bytes: Uint8Array, contentType: string): string | null => {
  if (bytes.length === 0) return null
  if (isAscii(bytes)) {
    const compact = asciiText(bytes).replace(/\s+/g, '')
    if (compact === '') return null
    const prefix = decodeBase64Prefix(compact, 12)
    if (prefix !== null && hasImageSignature(prefix)) {
      const padded =
        compact.length % 4 === 0 ? compact : compact + '='.repeat(4 - (compact.length % 4))
      return `data:${contentType};base64,${padded}`
    }
  }
  return `data:${contentType};base64,${base64(bytes)}`
}

/** The image type a decoded header names, for the formats a logo plausibly ships in. */
const imageMimeOf = (header: Uint8Array): string | null => {
  const at = (index: number): number => header[index] ?? 0
  if (header.length >= 3 && at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return 'image/jpeg'
  if (header.length >= 4 && at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47) {
    return 'image/png'
  }
  if (header.length >= 4 && at(0) === 0x47 && at(1) === 0x49 && at(2) === 0x46 && at(3) === 0x38) {
    return 'image/gif'
  }
  if (
    header.length >= 12 &&
    at(0) === 0x52 &&
    at(1) === 0x49 &&
    at(2) === 0x46 &&
    at(3) === 0x46 &&
    at(8) === 0x57 &&
    at(9) === 0x45 &&
    at(10) === 0x42 &&
    at(11) === 0x50
  ) {
    return 'image/webp'
  }
  return null
}

/** A logo past this size is not a crest; it is refused rather than held in the cache. */
const MAX_LOGO_CHARS = 1_000_000

/**
 * The logo arrives as a base64 string in JSON, with or without a `data:` prefix and with or
 * without surrounding quotes. The type is read from the decoded bytes, never from the prefix, so
 * a mislabelled payload cannot smuggle a non-image in.
 */
const logoDataUrl = (body: string): string | null => {
  let text = body.trim()
  if (text.startsWith('"')) {
    try {
      const parsed: unknown = JSON.parse(text)
      if (typeof parsed !== 'string') return null
      text = parsed
    } catch {
      return null
    }
  }
  const comma = text.startsWith('data:') ? text.indexOf(',') : -1
  if (text.startsWith('data:') && comma < 0) return null
  const compact = (comma < 0 ? text : text.slice(comma + 1)).replace(/\s+/g, '')
  if (compact === '' || compact.length > MAX_LOGO_CHARS) return null
  const prefix = decodeBase64Prefix(compact, 12)
  const mime = prefix === null ? null : imageMimeOf(prefix)
  if (mime === null) return null
  const padded =
    compact.length % 4 === 0 ? compact : compact + '='.repeat(4 - (compact.length % 4))
  return /^[A-Za-z0-9+/]+={0,2}$/.test(padded) ? `data:${mime};base64,${padded}` : null
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const readJson = async (response: Response): Promise<unknown> => {
  try {
    return await response.json()
  } catch {
    return null
  }
}

/** The proxy's per-client-address bucket, shared by sign-in and the status check. */
const rateLimitFailure = (response: Response): TooManyAttemptsError => {
  const header = response.headers.get('retry-after')
  const seconds = header === null ? Number.NaN : Number(header)
  return new TooManyAttemptsError(Number.isInteger(seconds) && seconds >= 0 ? seconds : null)
}

/**
 * A 401 and a 403 during sign-in both mean the credentials were refused, never that a session
 * ended (ADR 0003). Everything else is an upstream failure.
 */
const loginFailure = (response: Response): ProgresClientError => {
  if (response.status === 401 || response.status === 403) return new InvalidCredentialsError()
  if (response.status === 429) return rateLimitFailure(response)
  return new UpstreamError(response.status)
}

/**
 * The Credential's `exp` is authoritative. On web the proxy strips the token and replaces
 * `expirationDate` with the value it read from that same claim, so the field is a checked
 * copy rather than a second opinion. A body that still carries both is compared here: a
 * declared field that disagrees can never extend (or shorten) the token's own lifetime.
 */
const sessionExpiry = (payload: Record<string, unknown>): number | null => {
  const fromToken =
    typeof payload.token === 'string' && payload.token !== ''
      ? jwtExpiry(payload.token)
      : null
  const declared =
    typeof payload.expirationDate === 'string' ? Date.parse(payload.expirationDate) : null
  if (fromToken !== null) return fromToken
  return declared !== null && Number.isFinite(declared) ? declared : null
}

export function createProgresClient(options: ProgresClientOptions): ProgresClient {
  const baseUrl = options.baseUrls.progres
  const transport: FetchLike = options.fetch ?? ((input, init) => fetch(input, init))
  const store = options.store ?? browserSessionStore()
  const auth = options.auth
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS

  let session: SessionIdentity | null = null
  let generation = 0
  let ending = false
  let endedOnPurpose = false
  let expiryTimer: ReturnType<typeof setTimeout> | null = null
  const listeners = new Set<(identity: SessionIdentity) => void>()
  const inFlight = new Set<{ controller: AbortController; ended: boolean }>()

  /**
   * The one request path. Only a network failure or a 5xx is retried, at most twice, and a
   * write opts out of both; a 4xx is answered as-is, and a hung request is cancelled without a
   * retry. A 401 ends the session, except during sign-in, where it is a wrong credential like a
   * 403 (ADR 0003).
   */
  const send = async (path: string, options: SendOptions = {}): Promise<Response> => {
    const { method = 'POST', body, retries = MAX_RETRIES, endsSession = true } = options
    const sessionAtStart = session
    for (let attempt = 0; ; attempt += 1) {
      const controller = new AbortController()
      const request = { controller, ended: false }
      let timedOut = false
      const timer = setTimeout(() => {
        timedOut = true
        controller.abort()
      }, timeoutMs)
      inFlight.add(request)

      let response: Response
      try {
        const init: RequestInit = { method, signal: controller.signal }
        if (body !== undefined) {
          init.headers = { 'content-type': 'application/json' }
          init.body = JSON.stringify(body)
        }
        response = await transport(`${baseUrl}${path}`, auth.authorize(init))
      } catch (error) {
        if (request.ended) throw new SessionEndedError()
        if (timedOut) throw new RequestTimeoutError()
        if (attempt < retries) continue
        throw new UpstreamError(null, { cause: error })
      } finally {
        clearTimeout(timer)
        inFlight.delete(request)
      }

      // A transport may resolve after its abort (a fake, or a fetch that already had the body):
      // an answer to an ended session must never be treated as data.
      if (request.ended) throw new SessionEndedError()

      if (response.status === 401 && endsSession && sessionAtStart !== null) {
        // A request that outlived its own session (it ignored the abort), or one issued under
        // a session that has since been replaced, must not end the live one.
        if (request.ended || session !== sessionAtStart) throw new SessionEndedError()
        await endSession()
        throw new SessionEndedError()
      }
      if (response.status >= 500 && attempt < retries) continue
      return response
    }
  }

  const clearExpiryTimer = (): void => {
    if (expiryTimer !== null) {
      clearTimeout(expiryTimer)
      expiryTimer = null
    }
  }

  /** A stale identity must not survive a deliberate end: one retry, then the tombstone. */
  const clearStore = async (): Promise<void> => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await store.clear()
        break
      } catch {
        // Retry once; the caller cannot do more than keep the tombstone.
      }
    }
    try {
      await auth.forget?.()
    } catch {
      // The in-memory Credential is already gone; the store retries on the next start.
    }
  }

  const abortInFlight = (): void => {
    for (const request of inFlight) {
      request.ended = true
      request.controller.abort()
    }
  }

  /**
   * The one ending path: a 401, the expiry timer and a deliberate logout all pass through here,
   * so a race between them emits exactly one event. It bumps the generation even when no session
   * is live, so a sign-in that was in flight cannot save an identity after the end.
   */
  const endSession = async (): Promise<void> => {
    generation += 1
    const ended = session
    if (ended === null) {
      abortInFlight()
      if (!ending) {
        endedOnPurpose = true
        await clearStore()
      }
      return
    }
    if (ending) return
    ending = true
    endedOnPurpose = true
    session = null
    clearExpiryTimer()
    abortInFlight()
    for (const listener of [...listeners]) {
      try {
        listener(ended)
      } catch {
        // A broken subscriber must not leave the identity on disk.
      }
    }
    await clearStore()
  }

  const scheduleExpiry = (identity: SessionIdentity): void => {
    if (identity.expiresAt === null) return
    const delay = identity.expiresAt - SESSION_EXPIRY_MARGIN_MS - Date.now()
    expiryTimer = setTimeout(
      delay > MAX_TIMEOUT_MS ? () => scheduleExpiry(identity) : () => void endSession(),
      Math.min(Math.max(0, delay), MAX_TIMEOUT_MS),
    )
  }

  const startSession = (identity: SessionIdentity): void => {
    session = identity
    ending = false
    endedOnPurpose = false
    clearExpiryTimer()
    scheduleExpiry(identity)
  }

  const restore = async (): Promise<SessionIdentity | null> => {
    if (endedOnPurpose) {
      await clearStore()
      return null
    }
    let hasCredential = true
    try {
      hasCredential = (await auth.restore?.()) ?? true
    } catch {
      hasCredential = false
    }
    const stored = await store.load()
    if (stored === null) {
      // An identity is gone but its Credential may have survived a crash: do not keep it.
      if (hasCredential) await auth.forget?.()
      return null
    }
    if (!hasCredential) {
      await clearStore()
      return null
    }
    if (auth.requiresExpiry === true && stored.expiresAt === null) {
      await clearStore()
      return null
    }
    // The same rule a page head script inlines, so both agree on what counts as signed in.
    if (!sessionIsLive(stored, Date.now())) {
      await clearStore()
      return null
    }
    startSession(stored)
    return stored
  }

  const onSessionEnded = (listener: (identity: SessionIdentity) => void): (() => void) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }

  const getMfaStatus = async (username: string): Promise<boolean> => {
    const response = await send(MFA_STATUS_PATH, { body: { username } })
    if (response.status === 429) throw rateLimitFailure(response)
    if (!response.ok) throw new UpstreamError(response.status)

    const payload = await readJson(response)
    if (!isRecord(payload) || typeof payload.mfaEnable !== 'boolean') {
      throw new UpstreamError(response.status)
    }
    return payload.mfaEnable
  }

  const login = async ({
    username,
    password,
    code,
  }: LoginCredentials): Promise<SessionIdentity> => {
    const body: Record<string, string> = { username, password }
    const secondFactor = code?.trim()
    if (secondFactor !== undefined && secondFactor !== '') body.mfaKey = secondFactor

    const generationAtStart = generation
    const response = await send(LOGIN_PATH, { body, endsSession: false })
    if (!response.ok) throw loginFailure(response)

    const payload = await readJson(response)
    if (!isRecord(payload) || typeof payload.uuid !== 'string' || payload.uuid === '') {
      throw new UpstreamError(response.status)
    }

    // A session end while this sign-in was awaiting its response must not resurrect the tab.
    if (generation !== generationAtStart) throw new SessionEndedError()

    const identity = {
      ...toSessionIdentity(
        payload as Partial<WireLoginResponse>,
        payload.uuid,
        sessionExpiry(payload),
      ),
      // The matricule is what the student typed, and what the card shows.
      matricule: username,
    }
    try {
      if (typeof payload.token === 'string' && payload.token !== '') {
        await auth.accept?.(payload.token)
      }
      await store.save(identity)
      // A session end while the save was pending must not resurrect the tab.
      if (generation !== generationAtStart) {
        await clearStore()
        throw new SessionEndedError()
      }
    } catch (error) {
      // A half-written session must leave no Credential behind.
      try {
        await auth.forget?.()
      } catch {
        // The store already failed; the next restore clears what is left.
      }
      throw error
    }
    startSession(identity)
    return identity
  }

  /** A data request is only issued under a live session; after an end it never leaves the page. */
  const requireSession = (): void => {
    if (session === null) throw new SessionEndedError()
  }

  const getStudent = async (uuid: StudentUuid): Promise<Student> => {
    requireSession()
    const response = await send(studentPath(uuid), { method: 'GET' })
    if (!response.ok) throw new UpstreamError(response.status)

    const payload = await readJson(response)
    if (!isRecord(payload)) throw new UpstreamError(response.status)
    return toStudent(payload as WireIndividu, uuid)
  }

  const getEnrollments = async (uuid: StudentUuid): Promise<Enrollment[]> => {
    requireSession()
    const response = await send(enrollmentsPath(uuid), { method: 'GET' })
    if (!response.ok) throw new UpstreamError(response.status)
    return toEnrollments((await readJson(response)) as WireDia[] | null)
  }

  const getGroups = async (diaId: number): Promise<Group[]> => {
    requireSession()
    const response = await send(groupsPath(diaId), { method: 'GET' })
    if (!response.ok) throw new UpstreamError(response.status)
    return toGroups((await readJson(response)) as Wire['Group'][] | null)
  }

  const getPeriods = async (levelId: LevelId): Promise<Period[]> => {
    requireSession()
    const response = await send(periodsPath(levelId), { method: 'GET' })
    if (!response.ok) throw new UpstreamError(response.status)
    return toPeriods((await readJson(response)) as Wire['Period'][] | null)
  }

  /**
   * The period list is an argument because the screen reads it for its selector: one request
   * answers both, and every exam row resolves its `idPeriode` through the same labels.
   */
  const getExamGrades = async (
    diaId: number,
    periods: readonly Period[],
  ): Promise<ExamGrade[]> => {
    requireSession()
    const response = await send(examGradesPath(diaId), { method: 'GET' })
    if (!response.ok) throw new UpstreamError(response.status)
    return toExamGrades((await readJson(response)) as Wire['NoteExamen'][] | null, periods)
  }

  const getCcGrades = async (diaId: number): Promise<CcGrade[]> => {
    requireSession()
    const response = await send(ccGradesPath(diaId), { method: 'GET' })
    if (!response.ok) throw new UpstreamError(response.status)
    return toCcGrades((await readJson(response)) as Wire['NoteCc'][] | null)
  }

  /** The year is read for its `code` and `id`; anything that is not an object is no year. */
  const getCurrentYear = async (): Promise<AcademicYear | null> => {
    requireSession()
    const response = await send(CURRENT_YEAR_PATH, { method: 'GET' })
    if (!response.ok) throw new UpstreamError(response.status)
    const payload = await readJson(response)
    return isRecord(payload) ? toAcademicYear(payload as Partial<Wire['AcademicYear']>) : null
  }

  const getTimetable = async (diaId: number): Promise<TimetableSession[]> => {
    requireSession()
    const response = await send(timetablePath(diaId), { method: 'GET' })
    if (!response.ok) throw new UpstreamError(response.status)
    return toTimetable((await readJson(response)) as Wire['SubjectSchedule'][] | null)
  }

  const getExamSchedule = async (
    offerId: OfferId,
    levelId: LevelId,
  ): Promise<ExamScheduleEntry[]> => {
    requireSession()
    const response = await send(examSchedulePath(offerId, levelId), { method: 'GET' })
    if (!response.ok) throw new UpstreamError(response.status)
    return toExamSchedule((await readJson(response)) as Wire['Exam'][] | null)
  }

  /** The banner list is read once per screen; a non-array answer is no announcement. */
  const listAnnouncements = async (): Promise<Announcement[]> => {
    requireSession()
    const response = await send(ANNOUNCEMENTS_PATH, { method: 'GET' })
    if (!response.ok) throw new UpstreamError(response.status)
    return toAnnouncements((await readJson(response)) as Wire['BannerInformation'][] | null)
  }

  /**
   * A 404, an empty body or a non-image body is the one empty case: no photo on file. Anything
   * else that is not a 2xx is a failure, so a broken read never masquerades as "no photo".
   */
  const getStudentPhoto = async (uuid: StudentUuid): Promise<string | null> => {
    requireSession()
    const response = await send(photoPath(uuid), { method: 'GET' })
    if (response.status === 404) return null
    if (!response.ok) throw new UpstreamError(response.status)

    const contentType =
      (response.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
    if (!contentType.startsWith('image/')) return null
    const bytes = new Uint8Array(await response.arrayBuffer())
    return photoDataUrl(bytes, contentType)
  }

  const getEstablishmentLogo = async (establishmentId: number): Promise<string | null> => {
    requireSession()
    try {
      const response = await send(logoPath(establishmentId), { method: 'GET' })
      if (!response.ok) return null
      return logoDataUrl(await response.text())
    } catch (error) {
      if (error instanceof SessionEndedError) throw error
      return null
    }
  }

  /** One GET on a live session, answering the parsed body; any non-2xx is an upstream failure. */
  const readData = async (path: string): Promise<unknown> => {
    requireSession()
    const response = await send(path, { method: 'GET' })
    if (!response.ok) throw new UpstreamError(response.status)
    return readJson(response)
  }

  const acceptTerms = async (uuid: StudentUuid): Promise<void> => {
    requireSession()
    const response = await send(acceptTermsPath(uuid), { retries: 0 })
    if (!response.ok) throw new UpstreamError(response.status)
  }

  /** One bodyless write; the motive is a path segment, so there is nothing else to send. */
  const fileAppeal = async (
    kind: 'exam' | 'cc',
    diaId: number,
    moduleId: ModuleId,
    motive: AppealMotive,
  ): Promise<void> => {
    requireSession()
    const response = await send(appealPath(kind, diaId, moduleId, motive), { retries: 0 })
    if (!response.ok) throw new UpstreamError(response.status)
  }

  const appealExamGrade = async (
    diaId: number,
    moduleId: ModuleId,
    motive: AppealMotive,
  ): Promise<void> => fileAppeal('exam', diaId, moduleId, motive)

  const appealAssessmentGrade = async (
    diaId: number,
    moduleId: ModuleId,
    motive: AppealMotive,
  ): Promise<void> => fileAppeal('cc', diaId, moduleId, motive)

  const listPeriodReports = async (uuid: StudentUuid, diaId: number): Promise<PeriodReport[]> =>
    toPeriodReports(await readData(periodReportsPath(uuid, diaId)))

  const getAnnualReport = async (
    uuid: StudentUuid,
    diaId: number,
  ): Promise<AnnualReport | null> =>
    toAnnualReport((await readData(annualReportPath(uuid, diaId))) as WireAnnualReport[] | null)

  const getDischarge = async (uuid: StudentUuid): Promise<Discharge | null> =>
    toDischarge((await readData(dischargePath(uuid))) as WireDischarge[] | null)

  const listAbsences = async (uuid: StudentUuid): Promise<UncapturedRows | null> =>
    toUncapturedRows(await readData(absencesPath(uuid)))

  const listExclusions = async (uuid: StudentUuid): Promise<UncapturedRows | null> =>
    toUncapturedRows(await readData(exclusionsPath(uuid)))

  const getAcademicLeave = async (uuid: StudentUuid): Promise<UncapturedRows | null> =>
    toUncapturedRows(await readData(academicLeavePath(uuid)))

  const listDebts = async (uuid: StudentUuid): Promise<UncapturedPayload | null> =>
    toUncapturedPayload(await readData(debtsPath(uuid)))

  const getTransportRequest = async (
    uuid: StudentUuid,
    diaId: number,
  ): Promise<TransportRequest | null> =>
    toTransportRequest(await readData(transportRequestPath(uuid, diaId)))

  const getSetramCard = async (uuid: StudentUuid, diaId: number): Promise<SetramCard | null> =>
    toSetramCard(await readData(setramCardPath(uuid, diaId)))

  const getRegistrationWilaya = async (diaId: number): Promise<string | null> =>
    toRegistrationWilaya(await readData(registrationWilayaPath(diaId)))

  const listAccommodationRequests = async (uuid: StudentUuid): Promise<Accommodation[]> =>
    toAccommodations(await readData(accommodationPath(uuid)))

  return {
    getMfaStatus,
    login,
    getStudent,
    getStudentPhoto,
    getEstablishmentLogo,
    acceptTerms,
    getEnrollments,
    getGroups,
    getCurrentYear,
    getTimetable,
    getExamSchedule,
    getPeriods,
    getExamGrades,
    getCcGrades,
    appealExamGrade,
    appealAssessmentGrade,
    listAnnouncements,
    listPeriodReports,
    getAnnualReport,
    getDischarge,
    listAbsences,
    listExclusions,
    getAcademicLeave,
    listDebts,
    getTransportRequest,
    getSetramCard,
    getRegistrationWilaya,
    listAccommodationRequests,
    restore,
    session: () => session,
    onSessionEnded,
    endSession,
  }
}
