import type { Enrollment } from '@progres/client'
import {
  buildCardQrPayloads,
  createQueryClient,
  createStudentKeys,
  isNoStudentKey,
  QUERY_KEY_PREFIX,
  type CardQrPayloads,
  type StudentKeys,
} from '@progres/hooks'
import { formatDate, interpolate, messages, type Locale } from '@progres/i18n'

/** The QueryClient the shared factory builds; mobile never reaches into TanStack directly. */
type ProgresQueryClient = ReturnType<typeof createQueryClient>

/** The Cartes data path in a Saved copy: the cached enrolment plus the three payloads. */
export interface SavedCards extends CardQrPayloads {
  readonly enrollment: Enrollment | null
}

/**
 * The one student the hydrated cache belongs to, or null when it holds none or several.
 *
 * A screen never names the student it reads: the isolation layer pruned the cache to the owner
 * marker before hydration (ADR 0004), so the cache itself is the authority. A mixed cache answers
 * null, so a stale or caller-supplied uuid can never select another student's entries.
 */
export function cachedStudent(queryClient: ProgresQueryClient): string | null {
  let student: string | null = null
  for (const query of queryClient.getQueryCache().getAll()) {
    const key: unknown = query.queryKey
    if (!Array.isArray(key) || key[0] !== QUERY_KEY_PREFIX || typeof key[1] !== 'string') {
      return null
    }
    // A disabled placeholder key names no student; it is not evidence of a mixed cache.
    if (isNoStudentKey(key)) continue
    if (student === null) student = key[1]
    else if (student !== key[1]) return null
  }
  return student
}

/** The keys of the cache's one student, or null when the cache is unattributable. */
export function cachedStudentKeys(queryClient: ProgresQueryClient): StudentKeys | null {
  const student = cachedStudent(queryClient)
  if (student === null) return null
  try {
    return createStudentKeys(student)
  } catch {
    return null
  }
}

/**
 * The date the Saved copy banner shows: the latest successful write in the cache it belongs to.
 * A key of another student is never read (ADR 0004).
 */
export function savedCopyUpdatedAt(queryClient: ProgresQueryClient): number | null {
  const keys = cachedStudentKeys(queryClient)
  if (keys === null) return null
  let latest: number | null = null
  for (const query of queryClient.getQueryCache().findAll({ queryKey: keys.all })) {
    if (query.state.status !== 'success') continue
    const at = query.state.dataUpdatedAt
    if (!Number.isFinite(at) || at <= 0) continue
    if (latest === null || at > latest) latest = at
  }
  return latest
}

const hasRecord = (value: unknown): boolean =>
  value !== null && value !== undefined && (!Array.isArray(value) || value.length > 0)

/**
 * Reads Cartes from the hydrated cache only: no client, no fetch. The QR payloads come from the
 * saved enrolment's uuid, and a missing accommodation record yields no invented code (ADR 0004).
 */
export function readSavedCards(queryClient: ProgresQueryClient, diaId?: number): SavedCards {
  const keys = cachedStudentKeys(queryClient)
  if (keys === null) {
    return { enrollment: null, ...buildCardQrPayloads(null) }
  }
  const enrollments = queryClient.getQueryData<readonly Enrollment[]>(keys.enrollments()) ?? []
  const enrollment =
    enrollments.find((entry) => diaId === undefined || entry.id === diaId) ?? null

  if (enrollment === null) {
    return { enrollment: null, ...buildCardQrPayloads(null) }
  }
  const accommodation = queryClient.getQueryData(keys.accommodation(enrollment.id))
  return {
    enrollment,
    ...buildCardQrPayloads(enrollment, { hasAccommodation: hasRecord(accommodation) }),
  }
}

/** The Saved copy banner in the student's language, dated by the cache's last write. */
export function savedCopyBannerText(locale: Locale, updatedAt: number): string {
  return interpolate(messages[locale].savedCopy.banner, { date: formatDate(locale, updatedAt) })
}
