# @progres/hooks

The query layer every screen reads from: one key factory, three freshness tiers, an offline-first
query client and a persisted cache. Web persists to IndexedDB; the mobile app supplies its own
key-value store.

## Keys

`createStudentKeys(uuid)` is the only place a query key is built. Every key starts
`['progres', uuid, …]`, so a cache entry cannot answer another student's query even if a wipe
fails. The uuid is lowercased (MESRS may send it uppercase) and a malformed uuid throws
`InvalidStudentUuidError` rather than creating an entry. Academic keys carry the selected year and
enrolment; a year switch is a cache miss, not stale data.

`noStudentKey(resource)` is the one disabled placeholder: its `no-student` sentinel is not a uuid,
so no request can be built under it, and the isolation layer ignores it when it decides whose cache
this is. Screens use it for a query that cannot run yet (no session, no enrolment).

## Freshness

| Tier | `staleTime` | Applies to |
|---|---|---|
| Settled | never refetches | a year that is not `AnneeAcademiqueEncours`, once the current year has resolved |
| Slow | 24 h | profile, photo, enrolments, current year, periods, groups, timetable, coefficients, transport, accommodation, discharge |
| Live | 15 min | current-year exam grades, continuous-assessment grades and bilans |

`resolveFreshnessTier` settles a past year only when both years are known. Queries are
offline-first, refetch on focus and reconnect, never poll, and retry only network failures and 5xx,
at most twice.

## Starting the cache

```ts
const queryClient = createQueryClient()
const cache = await startQueryCache({
  client,
  queryClient,
  platform: 'web',
  store: indexedDbStore(),
})

await cache.ready // the old student is wiped, then the kept cache is hydrated
```

`startQueryCache` compares the live session's uuid with the persisted owner **before** hydrating, so
a different student's data never enters memory. On web a session end clears the query cache, the
persisted cache and the owner (ticket #32 broadcasts that wipe to the other tabs); on mobile the
cache becomes a Saved copy.

Call `client.restore()` before `startQueryCache`: on web, starting with no live session clears the
cache (a tab may have died before its session-end wipe). After a sign-in that follows a mobile Saved
copy, call `cache.isolation.prepare(identity.uuid)` before navigating: it wipes when the new uuid
differs from the copy's owner.

## The year selection

`resolveYearSelection({uuid, enrollments, currentYearCode, stored})` answers which enrolment a
screen reads: the student's stored choice while that enrolment still exists, otherwise the current
academic year, otherwise the newest year. `orderEnrollments` is the same order Mes inscriptions
lists — current year first, past years newest first — and `isHistoricalYear` decides the read-only
gate once the current year has resolved.

`createYearSelectionStore({store})` persists one value per origin; a stored entry that names another
student reads back as no choice. Web passes `browserKeyValueStore()` (`localStorage`); a reload
comes back to the same year.

The framework-free modules are also reachable as subpaths, so a preact island reads them without
pulling the React hooks in: `@progres/hooks/selection`, `@progres/hooks/state`,
`@progres/hooks/freshness`, `@progres/hooks/persistence`.

## Screen states

`resolveScreenState({query, session, online, now, staleTime, platform, gate})` returns one of
Loading, Empty, Error, Cached, Saved copy, Gated or Ready. Saved copy is returned only on mobile;
a web session end resolves to the `signed-out` gate instead. A failed refetch over cached data
stays Cached, never Error. `canWriteInState` is true only for Ready.

## Web integration

`bindSessionCache` clears only the tab that owns the client. Multi-tab completeness comes from
ticket #32: the shell broadcasts the wipe on `BroadcastChannel('progres-session')` and wires
`startWebSession` — both the broadcast session end and every deliberate sign-out — to
`isolation.clear()`. A session end while persistence hydration is in flight awaits that hydration
and clears again, so the previous student's queries cannot reappear after sign-out.
