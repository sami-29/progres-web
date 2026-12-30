import type { Student } from '@progres/client'
import { createStudentKeys } from '@progres/hooks/cache'
import { createReadOnlyQueryCache, type ReadOnlyQueryCache } from './queryCache'

/** The saved profile of one student, or `null`; it answers the CGU gate when it cannot ask MESRS. */
export type CachedStudentReader = (uuid: string) => Promise<Student | null>

/**
 * Reads the student's own profile out of the persisted copy. The key names the student (ADR 0004),
 * so a copy that belongs to someone else never answers. Anything unreadable is no copy.
 */
export const cachedStudentFrom =
  (cache: ReadOnlyQueryCache): CachedStudentReader =>
  async (uuid) => {
    try {
      await cache.hydrate()
      return cache.queryClient.getQueryData<Student>(createStudentKeys(uuid).profile()) ?? null
    } catch {
      return null
    }
  }

/** The page's reader: the IndexedDB copy, opened only when the gate needs it offline. */
export const savedStudent: CachedStudentReader = (uuid) =>
  cachedStudentFrom(createReadOnlyQueryCache())(uuid)
