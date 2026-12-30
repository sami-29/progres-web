# Benchmark ledger: legacy vs Progres 2.0

Baseline vs 2.0 figures for the case-study post. A row with no 2.0 value is a target still to be measured.

"Legacy" means two things here. The **legacy web prototype** is this repo at commit `350e4eb` (Astro 5 SSR on a Cloudflare Worker, Alpine, daisyUI). The **official app** is WebEtu for Android. A row says which one it measures.

## How the baseline was measured

Recorded 2026-10-27 for Establish baseline engineering metrics ledger and legacy app flaw catalog.

- Web weights: `pnpm build`, served with `wrangler dev`. Each `/en/*` page was fetched with a dummy `USER_DATA` cookie, which gets past the SSR guard. Nothing went to MESRS, because pages load their data in the browser. Then the page's `<script src>` tags were followed through their static imports. Sizes are per file, gzip -9 and brotli at default quality. "Requests" counts HTML + JS + CSS before any image or API call.
- Upstream timings: `curl` from a home connection in Algeria, with fresh connections and no credentials. One request was the public portal page. The other was an API path sent without a token.

## How the 2.0 numbers were measured

Recorded 2026-11-02 in the ticket #52 worktree (base `7a0ba87`). No student credential was used: the request harness injects a fake session, and the network probe sends no `Authorization` header. Every number below is from these scripts on this machine; a row that could not be measured says so and names the command.

- **Web first load.** `pnpm --filter @progres/web build`, then `node scripts/measure-web-weight.mjs en`. The build is static Astro, so a shell has no `<script src>`: its enter points are the inline island runtime, the `<astro-island component-url>` and `renderer-url` attributes, and any `<script src>` or local `<link rel=stylesheet>`. The script follows those and their static `import ... from` graph (13–15 local JS files per page), counts inline `<style>` as CSS and removes it from the HTML byte count so nothing is counted twice, lists the images a page references from its HTML, CSS or JS (reported separately, not in the first-load total), and compresses each file individually with gzip -9 and Node's brotli defaults (quality 11, window 22 — the `brotli` CLI default). The Google Fonts stylesheet is a third-party request not present in `dist/`; its bytes are not in the totals. All 15 `/en/*` pages are measured; "median" is the median of those 15 and "heaviest" is the largest.
- **Requests per refresh.** `pnpm exec vitest run --config scripts/benchmarks/vitest.config.ts`. It drives the real `createProgresClient` over the `FetchLike` seam (the same one `client.test.ts` uses) and the real `@progres/hooks` query layer (`createQueryClient`, `createProgresQueryOptions`, `createStudentKeys`, and Situation's real `createSituationController`/`situationSpec`). Accueil and Mes inscriptions are the screens' own `loadAccueil` and `loadEnrollments`; the other screens' query specs are restated from their hook bodies (file and line range in the test header) because the hooks need a React renderer. Fake MESRS answers are the wire shapes, with one and then three enrolments. "Cold" is an empty in-memory cache; "warm" re-runs the same screens on the same cache. A whole refresh opens every screen once with one shared QueryClient. Retry counts come from the client's own policy.
- **Android install size.** `scripts/measure-android-size.sh` (Expo prebuild + `./gradlew assembleRelease`), measured as the produced release APK, i.e. the download/install package, not the on-device installed footprint.
- **Upstream TTFB.** `node scripts/measure-ttfb.mjs 9`, HTTP/2 explicitly (ALPN h2; Node's `https` module speaks only HTTP/1.1), with no credentials. Cold starts the timer at the connection attempt, so TCP + TLS are inside it as in the baseline; warm is nine streams on one kept-alive session. The vantage is the build machine, not the Algerian home connection of the baseline, so the absolute milliseconds are not comparable between the two; the handshake share and the reuse saving are.

### Requests per refresh, per screen (mobile, 2026-11-02)

Cold cache, one screen opened by itself. "Distinct" counts the upstream URLs, so a duplicate shows as more requests than distinct URLs.

| Screen | K = 1 | K = 3 | Reads, and any duplicate |
|---|---|---|---|
| Accueil | 5 / 5 | 5 / 5 | enrolments, current year, student, photo, announcements |
| Mes inscriptions | 3 / 3 | 5 / 5 | enrolments, current year, then one `groups` request per enrolment |
| Emploi du temps | 3 / 3 | 3 / 3 | scope, then the selected enrolment's week |
| Planning examens | 3 / 3 | 3 / 3 | scope, then the selected offer/level's exams |
| Notes | 5 / 5 | 5 / 5 | scope, periods, exam grades, CC grades |
| Détail note | 5 / 5 | 5 / 5 | same reads as Notes; opened after Notes it costs 0 |
| Relevé | 4 / 4 | 4 / 4 | scope, period bilans, annual bilan |
| Quitus | 3 / 3 | 3 / 3 | scope, discharge |
| Transport | 5 / 5 | 5 / 5 | scope, request, SETRAM card, wilaya |
| Hébergement | 3 / 3 | 3 / 3 | scope, residence record |
| Situation administrative | 2 / 2 | 2 / 2 | scope on mount; +4 when the four lazy segments are opened (6 / 6) |
| Cartes | 0 / 0 | 0 / 0 | cache only, never MESRS |
| Profil | 3 / 3 | 3 / 3 | student, photo, enrolments |
| **Whole cold refresh** | **22 / 22** | **24 / 24** | every screen once, Situation's four segments opened; 18 / 18 and 20 / 20 with them closed |
| **Warm re-run** | **0** | **0** | same cache, all queries fresh |

No duplicate remains: Notes' period list was read twice on a cold read before the fix (once through the periods query, once directly from the exam-grades fetch), and now `useGrades` reads it through the cache so the one in-flight request is shared. It is measured, not inferred. A `400` is sent once; a `500` is sent three times (the initial attempt plus two retries).

Scope: these are the mobile client's screens, where the shared query layer is wired. The web page loaders call the same client directly, so their per-page counts are not these and were not part of this measurement.

On web (`apps/web/src/components/Accueil.tsx`), Accueil loads **7** requests on a cold start (`enrolments`, `current year`, `student`, `photo`, `announcements`, `timetable`, `exam schedule`, verified in `apps/web/src/components/Accueil.test.tsx`) and reuses the shared `timetable` and `examSchedule` query keys so a warm cache from `Timetable` or `ExamSchedule` costs 0 new schedule requests.

## Web shell weight (legacy web prototype)

KiB, brotli unless marked raw. The first-load total is HTML + JS + CSS. Images and API calls come on top.

| Page | Requests | JS raw | JS | CSS | HTML | First load | Lazy JS |
|---|---|---|---|---|---|---|---|
| `/en/transcripts/` | 10 | 439.0 | 123.6 | 17.4 | 1.5 | **142.5** | 91.1 |
| `/en/exams-schedule/` | 10 | 436.1 | 123.3 | 17.4 | 1.6 | **142.4** | 91.1 |
| `/en/login/` | 10 | 116.2 | 32.4 | 17.4 | 2.1 | **51.9** | – |
| `/en/account/` | 10 | 81.3 | 26.8 | 17.4 | 2.1 | **46.3** | – |
| `/en/transport/` | 10 | 78.3 | 26.1 | 17.4 | 1.8 | **45.3** | – |
| `/en/` | 11 | 70.4 | 22.1 | 17.4 | 2.7 | **42.2** | – |
| `/en/loading/` | 11 | 68.2 | 21.4 | 17.4 | 1.2 | **40.1** | – |
| `/en/grades/` | 10 | 65.0 | 20.6 | 17.4 | 1.6 | **39.7** | – |
| `/en/academic-results/` | 10 | 64.6 | 20.4 | 17.4 | 1.3 | **39.1** | – |
| `/en/timetable/` | 8 | 56.7 | 18.2 | 17.4 | 1.6 | **37.2** | – |
| `/en/discharge/` | 8 | 58.6 | 18.5 | 17.4 | 1.3 | **37.2** | – |
| `/en/subjects/` | 8 | 55.3 | 17.9 | 17.4 | 1.5 | **36.8** | – |
| `/en/coefficients/` | 8 | 52.9 | 17.3 | 17.4 | 1.7 | **36.3** | – |
| `/en/accommodation/` | 8 | 54.8 | 17.5 | 17.4 | 1.4 | **36.3** | – |
| `/en/groups/` | 8 | 54.1 | 17.5 | 17.4 | 1.2 | **36.1** | – |
| `/en/enrollments/` | 8 | 51.7 | 16.9 | 17.4 | 1.3 | **35.6** | – |

Median first load: 39.7 KiB. The `/en/login/` row was measured without the cookie. Its JS includes the Auth island (59.8 KiB raw, 15.9 KiB gzip), which bundles Zod v4.

| Metric | Legacy | 2.0 target | 2.0 measured | Notes |
|---|---|---|---|---|
| Median page first load (br) | 39.7 KiB | **≤ 48 KiB** | **47.8 KiB** (2026-11-02); **41.2 KiB** `ar`, **41.1 KiB** `fr`, **40.6 KiB** `en` (2026-12-03, #86); **46.8 KiB** `ar`, **46.8 KiB** `fr`, **46.6 KiB** `en` (2026-12-15, #141 re-run) | 2026-11-02 `/en/transport/`: JS 147.6 raw / 44.7 br / 50.0 gz, CSS 2.8 / 1.1 / 1.4, HTML 5.9 / 2.0 / 2.4; first load 156.3 / 47.8 / 53.8 KiB. By `146e02b` (2026-12-02), `Shell.astro` inlining CSS and per-locale message JSON moved the median to `ar` 54,630 B, `fr` 54,570 B, `en` 54,063 B; on #79 (with #80 schedule UI and `compactCss` in `Shell.astro`), median `/situation-administrative/` is 53.7 KiB `ar` (55,020 B) and `fr` (54,958 B), and 53.2 KiB `en` (54,443 B); on #83 (the record screens in the reading-room world, and `academicCss` inlined only on record screens), median `/situation-administrative/` is 53.8 KiB `ar` (55,083 B), 53.7 KiB `fr` (55,006 B) and 53.2 KiB `en` (54,477 B). After the #77 review fixes (Accueil on its comp, year reads through the query cache), median `/situation-administrative/` is 53.7 KiB `ar` (55,028 B), 53.7 KiB `fr` (54,962 B) and 53.1 KiB `en` (54,425 B). On #86 (2026-12-03, base `28913c3`), `createI18n` moved from the `@progres/i18n` root to `@progres/i18n/i18next`, so the islands no longer bundle i18next (the 13.4 KiB br `jsxRuntime` chunk was mostly i18next): median `/situation-administrative/` is 41.2 KiB `ar` (42,187 B), 41.1 KiB `fr` (42,108 B) and 40.6 KiB `en` (41,581 B); `ar`: JS 94.0 raw / 31.4 br / 34.6 gz, CSS 24.0 / 4.0 / 4.6, HTML 21.0 / 5.8 / 7.1; first load 139.1 / 41.2 / 46.3 KiB. The #141 re-run (2026-12-15, the `backlog-2026-12-15` review fixes on `be98588`, `pnpm build` then `node scripts/measure-web-weight.mjs --check`) puts the median on `/transport/`: 46.8 KiB `ar` (47,906 B), 46.8 KiB `fr` (47,949 B) and 46.6 KiB `en` (47,679 B), against 46.8 / 46.9 / 46.6 KiB at `be98588` itself; `ar`: JS 109.3 raw / 37.2 br / 41.2 gz, CSS 23.4 / 5.2 / 5.9, HTML 14.0 / 4.4 / 5.3; first load 146.8 / 46.8 / 52.4 KiB. Fonts are self-hosted and precached by the service worker, outside the first-load total and the budget (#141): each of the 15 pages declares 136.6 KiB (`alexandria-arabic`, `bricolage-latin`, `bricolage-latin-ext` woff2) and preloads 30.6 KiB on `ar` (`alexandria-arabic`) and 76.0 KiB on `fr` and `en` (`bricolage-latin`). CI enforces ≤ 48 KiB. |
| Heaviest page first load (br) | 142.5 KiB | PDF code loads only on export; **≤ 64 KiB** | **63.8 KiB** (2026-11-02); **56.0 KiB** `ar`, **55.9 KiB** `fr`, **55.4 KiB** `en` (2026-12-03, #86); **58.4 KiB** `ar`, **58.4 KiB** `fr`, **58.1 KiB** `en` (2026-12-15, #141 re-run) | 2026-11-02 `/en/`: JS 187.5 raw / 57.9 br / 64.9 gz, CSS 9.0 / 2.2 / 2.6, HTML 19.3 / 3.7 / 4.4; first load 215.9 / 63.8 / 71.9 KiB. On #79 (with #80 schedule blocks lazy-loaded via `import('./AccueilSchedule')` in parallel with their queries, 2,753 B raw / 1,297 B br chunk plus 1,540 B raw / 849 B br in `timetableRows`, `examSubject`, `scheduleQueries`, and inline CSS compacted at build time), Accueil is 69.9 KiB `ar` (71,614 B) and `fr` (71,567 B), and 69.4 KiB `en` (71,039 B); On #83, `Shell.astro` stops inlining `academicCss` on Accueil, Connexion, CGU and Cartes, which never used it: Accueil is 68.4 KiB `ar` (70,040 B), 68.3 KiB `fr` (69,986 B) and 67.8 KiB `en` (69,452 B). After the #77 review fixes, Accueil is 68.6 KiB `ar` (70,196 B), 68.5 KiB `fr` (70,133 B) and 68.0 KiB `en` (69,610 B). On #86 (2026-12-03), with i18next out of the islands, Accueil is 56.0 KiB `ar` (57,313 B), 55.9 KiB `fr` (57,246 B) and 55.4 KiB `en` (56,730 B); `ar`: JS 137.5 raw / 45.9 br / 51.1 gz, CSS 19.2 / 4.2 / 4.9, HTML 21.0 / 5.8 / 7.1; first load 177.8 / 56.0 / 63.1 KiB. On the #141 re-run (2026-12-15) the heaviest page is Cartes: 58.4 KiB `ar` (59,817 B), 58.4 KiB `fr` (59,820 B) and 58.1 KiB `en` (59,516 B), 21 requests; `ar`: JS 143.6 raw / 48.3 br / 53.6 gz, CSS 24.8 / 5.5 / 6.3, HTML 14.9 / 4.6 / 5.6; first load 183.4 / 58.4 / 65.5 KiB. CI enforces ≤ 64 KiB. Images come on top and are not in this total. |
| Shared stylesheet | 127.1 KiB raw / 17.4 KiB br, one file for all pages | | **no shared stylesheet file**; 2.8 KiB raw / 1.1 br inline on the median page, 9.0 raw / 2.2 br on the home page; `/print.css` 766 B (310 br) | Measured 2026-11-02. The base and page CSS are inlined per shell; `print.css` is the only stylesheet file. |
| Images on `/en/account/` | 785 KiB (`cardbg.jpg` 415 KiB, `logo.png` 368 KiB) | | n/a: the 2.0 pages are under different routes (see the two rows below) | logo is a 2394×2049 PNG drawn at card-badge size |
| Images on `/en/transport/` | 368 KiB (`logo.png`) | | n/a: the 2.0 pages are under different routes | same file |
| Images on the 2.0 home (`/<locale>/`) | n/a | crest at ≤ 2× drawn size | **442.5 KiB**: `crest.png` 25.5 + `favicon.png` 1.8 + `cardbg.jpg` 415.3 (down from **783.6 KiB** on 2026-11-02) | Re-measured 2026-12-02 from `apps/web/dist/client/` (#79): the 2394×2049 `logo.png` (377,152 B) was replaced by `crest.png` (204×175, 26,085 B, 2× the 102 px StudentCard width, shared by the Accueil badge and watermark) and `favicon.png` (32×32, 1,805 B). |
| Images on the 2.0 cards page (`/<locale>/cartes/`) | n/a | crest at ≤ 2× drawn size | **442.5 KiB**: `crest.png` 25.5 + `favicon.png` 1.8 + `cardbg.jpg` 415.3 (down from **783.6 KiB** on 2026-11-02) | Same three assets as home: `StudentCard` draws `cardbg.jpg` and `crest.png` (26,085 B), and `Shell.astro` links `favicon.png` (1,805 B). |
| Edge-cacheable HTML | 0 pages (`output: 'server'`, every page rendered per request) | all shells static, per [ADR 0002](../adr/0002-expo-mobile-astro-preact-web.md) | **45 of 45 shells prerendered static** (15 screens × 3 locales); only `/api/*` runs on demand | Measured 2026-11-02; `astro build` emitted a static `index.html` for every route. |
| Authenticated full refresh | 41 requests, 174.8 KiB decoded / 36.7 KiB br, 4.9 s on cold connections (modelled, upper bound) | one request per query, deduped, persisted | **22 requests / 22 distinct** (K = 1), **24 / 24** (K = 3) | Measured 2026-11-02 for every screen opened once, Situation's four lazy segments included; 18 / 18 and 20 / 20 with them closed. Payload bytes were not re-measured. See [Requests per refresh](#requests-per-refresh-per-screen-mobile-2026-11-02) and [API requests](#api-requests). |

## Upstream network (MESRS, measured from Algeria)

| Metric | Value | Notes |
|---|---|---|
| TCP connect | 80–97 ms | |
| TLS 1.3 handshake on top of TCP | 160–400 ms | the most expensive part of a cold request |
| TTFB, cold connection | 415–671 ms (median ≈ 460 ms, n = 9) | |
| TTFB, reused connection | 98 ms | so a client that keeps one HTTP/2 connection saves about 320 ms on each request after the first |
| Requests that hung | 1 of 10 (no response within 20 s) | the 2.0 client needs a timeout and a retry that cancels the request |
| HTTP version | HTTP/2 (ALPN h2) | many parallel requests can share one connection |
| Missing token | `400 text/plain "missing or malformed JWT"` | not 401; see the flaw catalog below |

Authenticated payload sizes and per-endpoint TTFB are measured in the next section.

### 2.0 re-measurement (2026-11-02, build machine, not Algeria)

`node scripts/measure-ttfb.mjs 9` with no credential, HTTP/2 explicitly (ALPN h2; Node's `https`
speaks only HTTP/1.1). Cold TTFB starts at the connection attempt, so TCP + TLS are inside it, as
in the baseline; warm is nine streams on one kept-alive session. The machine is the benchmark machine
(Linux 7.2.6) and both names resolve to the benchmark host. This is **not** the Algerian home
connection the baseline used, so the absolute times are not comparable across the two rows; the
handshake share and the reuse saving are.

| Host / path | TCP connect (median) | TLS 1.3 (median) | TTFB cold | TTFB warm | HTTP | Status |
|---|---|---|---|---|---|---|
| `api-webetu.mesrs.dz/api/infos/AnneeAcademiqueEncours` | 25 ms (20–54 over the other eight; 329 ms on the first) | 57 ms (47–102 over the other eight; 394 ms on the first) | **77 ms** median, 71–452 (n = 9) | **16 ms** median, 15–23 (n = 9) | HTTP/2 (ALPN h2) | `400` missing JWT |
| `progres.mesrs.dz/webetu/` | 29 ms (24–36) | 63 ms (60–88) | **93 ms** median, 77–110 (n = 9) | **15 ms** median, 14–33 (n = 9) | HTTP/2 (ALPN h2) | `302` to plain HTTP |

0 of 9 requests hung in either mode, against 1 of 10 in the baseline. Connection reuse saved about
61 ms per request on the API and 78 ms on the portal at this vantage. A fresh connection on this
machine is cheap compared with the Algerian mobile/home path, which is why the absolute cold
figures are roughly a fifth of the baseline's.

## Authenticated payloads and latency (MESRS, one real account)

Recorded 2026-10-28 for authenticated payload sizes and per-endpoint latency with your own
account, with `scripts/capture-mesrs.mjs` from a
home connection in Algeria. One account, one session: each endpoint was called once **cold** (a fresh
process, so TCP + TLS are paid again) and twice on a **reused** connection, once with
`Accept-Encoding` and once without. Nothing was mutated — only GETs ran, and only for that student's
own `uuid` and `dia`. The raw bodies stayed out of the repo; their shapes are in
[mesrs-authenticated-shapes](../research/mesrs-authenticated-shapes.md).

This account has no enrollment for the current year (`2026/2027`, id 25) — its six enrollments end at
`2024/2025` — so the captures read the `2024/2025` enrollment, and `anneeAcademique/25/dia` answered
`null`, which is the documented "no enrollment for that year".

| Ref | Endpoint | HTTP | Body (B) | Identity wire (B) | Compressed (B) | TTFB cold / warm (ms) | Notes |
|---|---|---|---|---|---|---|---|
| R5 | `annee-academique-encours` | 200 | 28 | 28 | 48 (gzip) | 202 / 164 | |
| R2 | `individu` | 200 | 249 | 249 | 178 (br) | 122 / 16 | |
| R3 | `image` | 200 | 6924 | 6924 | 6801 (gzip) | 197 / 81 | base64 JPEG (≈ 5.1 KiB of JPEG) |
| R4 | `dias` | 200 | 6574 | 6574 | 885 (br) | 104 / 21 | six enrollments |
| A10 | `dia-annee` | 200 | 4 | 4 | 24 (gzip) | 129 / 15 | `null` |
| R7 | `periodes` | 200 | 557 | 557 | 196 (br) | 93 / 20 | |
| R6 | `groups` | 200 | 253 | 253 | 124 (br) | 91 / 14 | |
| R11 | `emploi` | 200 | 2 | 2 | 22 (gzip) | 109 / 18 | `[]` |
| R8 | `examens` | 200 | 7197 | 7197 | 962 (br) | 113 / 16 | 25 exams |
| R13 | `coefficients` | 200 | 3779 | 3779 | 799 (br) | 98 / 17 | |
| R16 | `notes-examens` | 200 | 6391 | 6391 | 1096 (br) | 159 / 21 | 14 module rows |
| R17 | `notes-cc` | 200 | 5333 | 5333 | 695 (br) | 112 / 19 | 15 rows |
| R14 | `bilans-periode` | 200 | 4560 | 4560 | 1181 (br) | 96 / 18 | two periods, nested UEs |
| R15 | `bilan-annuel` | 200 | 147 | 147 | 148 (gzip) | 112 / 15 | |
| A29 | `quitus` | 200 | 810 | 810 | 396 (br) | 125 / 15 | 24 fields, five `sit_*` flags |
| A30 | `absences` | 200 | 2 | 2 | 22 (gzip) | 148 / 22 | `[]` |
| A31 | `exclusions` | 200 | 2 | 2 | 22 (gzip) | 101 / 22 | `[]` |
| A32 | `conges` | 200 | 2 | 2 | 22 (gzip) | 101 / 14 | `[]` |
| A34 | `dettes` | 200 | 4 | 4 | 24 (gzip) | 123 / 25 | `null` |
| R9 | `transport` | 200 | 4 | 4 | 24 (gzip) | 111 / 14 | `null` |
| A18 | `setram` | 200 | 4 | 4 | 24 (gzip) | 93 / 14 | `null` |
| A33 | `wilaya-inscription` | 200 | 4 | 4 | 24 (gzip) | 81 / 15 | `"23"`, a bare JSON string |
| R12 | `hebergement` | 200 | 4 | 4 | 24 (gzip) | 94 / 15 | `null` |
| A35 | `banner` | 200 | 208 | 208 | 126 (br) | 87 / 18 | one banner |
| A1 | `configuration` | 200 | 413 | 413 | 163 (br) | 88 / 15 | 14 flags + `urlApiOnou`/`urlApiTrans`/`urlApiResto` |
| Q1 | `qitus-legacy` | — | — | — | — | — | `quittance.mesrs.dz` no longer resolves |

25 of 26 answered `200`. Totals: **42.4 KiB decoded, 42.4 KiB on the wire as identity, 13.7 KiB with
content-encoding** — a 68% cut the client gets only by asking for it. Median TTFB: **109 ms cold,
17 ms warm**, so connection reuse is worth about 92 ms per request after the first, and the first
request of a session carries the TLS handshake.

Four things the table shows that the client has to handle:

- **Compression is negotiated per response, not per API.** Every response above ~200 B came back
  brotli; the rest came back gzip. curl sent the same `Accept-Encoding` for all of them.
- **Compressing empties costs more than it saves.** Ten of the 25 responses have a 2–4 B body
  (`[]`, `null`, `"23"`) and arrived as 22–24 B. The empty case is pure overhead, and 10 of the 25
  endpoints have one.
- **The photo is base64 text labelled `image/jpeg`.** 6,924 B on the wire for ≈ 5.1 KiB of JPEG:
  base64 costs a third, and gzip cannot recover it (6,801 B). A client that decodes and caches it as
  binary, or asks MESRS for a narrower size, saves that third.
- **Identity and decoded sizes are equal for every response.** Nothing is double-encoded and no
  response is chunked in a way that adds bytes; the only lever is content-encoding.

### Legacy startup fan-out, modelled

The legacy pipeline's refresh is not 25 requests but a fan-out repeated per enrollment
(`src/lib/DataFetchingPipeline.ts`; API catalog §5.1): 3 sequential bootstrap calls, the photo and the
discharge, then six parallel groups of six calls — one per enrollment — for exams, coefficients,
period bilans, annual bilan, exam grades and CC grades. Six enrollments on this account means 41
requests.

| Step | Calls | Decoded | br |
|---|---|---|---|
| Bootstrap: `individu`, `dias`, `annee-academique-encours` | 3 | 6.8 KiB | 1.1 KiB |
| `image`, `quitus` | 2 | 7.5 KiB | 7.0 KiB |
| Per enrollment × 6: `examens`, `coefficients`, `bilans-periode`, `bilan-annuel`, `notes-examens`, `notes-cc` | 36 | 160.6 KiB | 28.6 KiB |
| **Total** | **41** | **174.8 KiB** | **36.7 KiB** |

Summed naively on cold connections that is 4.9 s of TTFB; on one reused connection, 0.93 s. Both are
upper bounds: the other five enrollments were not captured, so the 2024/2025 payload is repeated for
each. The photo alone is 6,801 of the 14,030 compressed bytes of a single pass over all 25 endpoints — 48%, because base64 JPEG does not compress.

The 2.0 comparison to make from this: the same screen needs one query per section, served from a
persisted cache across sessions (ADR 0004), over one connection — not 41 requests that re-fetch six
enrollments' worth of identical grade lists on every page view (the grades and academic-results pages
re-run `bilans-periode` and `bilan-annuel` on every load, §5.2).

## Official WebEtu app

| Metric | Legacy | 2.0 | Filled by |
|---|---|---|---|
| APK / install size | not measured | RN 22.4 MB, budget ≤ 25 MB | Pull the official WebEtu APK from a phone and record your own token metadata |
| Requests per refresh (from code) | not measured | one request per query | Statically analyse the official WebEtu APK to confirm and extend the API catalog |

## Mobile install size

| Metric | Legacy | 2.0 | Source |
|---|---|---|---|
| Android APK (RN + Expo prototype vs Capacitor prototype) | 3.2 MB (Capacitor) | 22.4 MB (RN), budget ≤ 25 MB | Benchmark React Native + Expo frame rate and cold start… |
| **Android release APK, Progres 2.0 (this workspace)** | n/a | budget ≤ 25 MB | **25.28 MB (24.11 MiB), arm64-v8a — 0.28 MB over the budget** | #52, `scripts/measure-android-size.sh`, re-measured 2026-11-02 after resource shrinking, R8 full mode, JS bundle compression and dropping the unused GIF/WebP codecs |
| Same tree, universal APK (all four ABIs), pre-shrink build | n/a | not the install unit | 85.01 MB (81.07 MiB) | Same tree with no ABI filter; the x86/x86_64 libraries make it irrelevant to a phone install. |
| `Intl.PluralRules` polyfill (`@formatjs/intl-pluralrules` 6.3.16, `ar` data) | n/a | +72,956 B APK (22,432,725 → 22,505,681), all in the Hermes bundle | Check Hermes Intl.PluralRules for Arabic… |

Version 2.0.0, measured the same way on 2026-12-30, is **26.70 MB (25.46 MiB)**, 1.70 MB over: the
fonts and icons of spec #114 and later work came after the row above.

Version 2.0.1, measured the same way on the same day, is **12.81 MB (12.21 MiB)**, 12.19 MB under the
budget. The app is the same; its native libraries are now compressed inside the APK
(`expo.useLegacyPackaging`). Android unpacks them when it installs the app, so the download is half
the size and the installed app takes more room than before. The paragraph below is about the builds
before 2.0.1.

The 25.28 MB is the release APK for one ABI (arm64-v8a), which is the closest APK equivalent of the
ABI split Play serves from an app bundle. The size settings live in
`apps/mobile/plugins/withAndroidSize.js` (resource shrinking, R8 full mode, JS bundle compression,
and no GIF/WebP codecs because the app renders neither), so a clean prebuild reproduces them.
They cut 2.94 MB from the 28.22 MB #52 build: `classes.dex` 5.48 → 5.07 MB, `resources.arsc`
1.31 → 0.83 MB, `libgifimage.so`/`libstatic-webp.so` gone (0.82 MB), and the bundle is compressed.
It is still a real 0.28 MB overrun, not a toolchain failure. Largest entries now: `libreactnative.so`
7.05 MB, `classes.dex` 5.07 MB, `libhermesvm.so` 2.71 MB, `assets/index.android.bundle` 2.34 MB,
`libexpo-sqlite.so` 1.72 MB, `libexpo-modules-core.so` 1.59 MB, `libc++_shared.so` 1.29 MB,
`libreact_codegen_rnscreens.so` 1.23 MB. The floor is the RN/Expo native libraries, Hermes and the
SQLite module; the remaining lever is recompressing the used `cardbg.jpg` (425 KB) and
`logo.png` (377 KB), left alone to avoid a visual change. The 22.4 MB row above is the earlier
prototype from issue #7, measured before this tree's expo-sqlite/screens modules.

Hermes 260318099.0.4 (Expo SDK 58, release build, Redmi Note 10 Pro, Android 13) exposes `Intl` but
no `Intl.PluralRules`. Without the polyfill i18next returns `zero, one, other, other, other, other`
for n = 0, 1, 2, 3, 11, 100 in Arabic; with it, all six CLDR categories. iOS is not measured.

## i18n runtime weight (web, esbuild, minified)

| Bundle | min | gzip | br | Source |
|---|---|---|---|---|
| `i18next` 26.5.11 core | 43.0 KiB | 13.8 KiB | 12.6 KiB | Check Hermes Intl.PluralRules for Arabic… |
| `i18next` + `react-i18next` 17.1.9 (Preact external) | 60.7 KiB | 21.0 KiB | 18.9 KiB | same |
| `@formatjs/intl-pluralrules` polyfill, `ar` only (mobile only, not shipped on web) | 67.5 KiB | 18.6 KiB | 15.0 KiB | same |
| same, `ar` + `fr` + `en` | 70.1 KiB | 18.9 KiB | 15.2 KiB | same |

Low-end Android (≤ 3 GB RAM, API ≤ 29) is never measured, on either prototype: no such device was
available. RN frame rate and launch-to-list on the class most students use stay an accepted unknown
(see [ADR 0002](../adr/0002-expo-mobile-astro-preact-web.md)).

## API requests

K = number of enrollments (`dia`). Legacy counts are from code, see the API catalog §5 on `research/webetu-api-catalog`.

| Scenario | Legacy | 2.0 target | 2.0 measured | Source |
|---|---|---|---|---|
| Refresh, K = 1 | ~18 (up to ~54 with retries) | one request per query, no duplicates | **22 requests / 22 distinct** for every screen opened once with Situation's four lazy segments open; 18 / 18 with them closed. The Accueil start-up read alone is 5. | Design offline caching and invalidation in the shared hooks layer; measured for #52 with `scripts/benchmarks/measure-requests.test.ts` |
| Refresh, K = 3 | ~30 (up to ~90 with retries) | one request per query, no duplicates | **24 / 24**; 20 / 20 with the segments closed. Only Mes inscriptions grows, by one `groups` request per extra enrolment. | same |
| Warm start, cache fresh | 0 (3-day snapshot) | 0 | **0** measured: a second pass over every screen on the same cache sent nothing. | same |
| Grades / results page view | +2 duplicate bilan fetches | 0 when fresh | **0**: Détail note opened after Notes adds no request, and the period list is read once on a cold Notes read. | same |
| Retries on a 4xx | up to 3 attempts | 0 | **0 retries** measured: a `400` is sent once; a `500` is sent three times as designed. | same |

## Legacy flaw catalog

Flaws found in code and the API are written up in §6 of the API catalog (`docs/research/webetu-api-catalog.md` on branch `research/webetu-api-catalog`). This ledger only points to them. "2.0 answer" names the decision that removes each one.

| Flaw | Severity | Catalog | 2.0 answer |
|---|---|---|---|
| Proxy logs passwords and tokens | high | §6.1 | [ADR 0001](../adr/0001-web-proxy-and-session-handling.md) |
| Token and PII in a script-readable cookie | high | §6.2 | ADR 0001, [ADR 0003](../adr/0003-client-auth-strategies-and-session-ended.md) |
| Open proxy with `Access-Control-Allow-Origin: *` | medium | §6.3 | ADR 0001 (allowlist, same origin) |
| Image errors returned as 200 and stored as the photo | medium | §6.4 | ADR 0001 |
| Retries non-transient failures, three attempts each | medium | §6.5 | [ADR 0004](../adr/0004-offline-cache-survives-session-end-on-mobile-only.md) |
| Empty 200 body breaks list endpoints | medium | §6.6 | OpenAPI contract (issue #6) |
| Discharge request goes to the wrong host | medium | §6.7 | OpenAPI contract (issue #6) |
| Eager per-enrollment fan-out | medium | §6.8 | ADR 0004 |
| Duplicate bilan fetches | low | §6.9 | ADR 0004 |
| `?test=true` backdoor | low–medium | §6.10 | not carried over |
| Errors classified by substring match | low | §6.11 | ADR 0003 |
| Cross-student authorisation (unverified, out of scope) | high | §6.14 | none (MESRS server-side) |

Found while measuring for this ledger, and not in the catalog:

- **A missing token gets 400, not 401.** `GET /api/infos/AnneeAcademiqueEncours` with no `Authorization` header returns `400 text/plain` with the body `missing or malformed JWT`. ADR 0003 ends a session only on a 401 or on expiry. Whether an *expired* token also gets 400 is the question in Capture MESRS's response to an expired and a malformed token.
- **Error responses are publicly cacheable for an hour.** The same 400 carries `cache-control: public,max-age=3600`. A browser or shared cache can replay an auth error after the user signs in. The 2.0 proxy and client must not cache non-2xx responses, whatever upstream says.
- **The portal redirects HTTPS to plain HTTP.** `https://progres.mesrs.dz/webetu/` returns `302` to `http://progres.mesrs.dz/webetu/login.xhtml`. HSTS (`max-age=31536000; includeSubDomains; preload`) makes browsers that already know the host upgrade it again. A first visit, or a client that ignores HSTS, follows a plaintext hop. This corrects §6.16 ("not found"), which covered only API URLs.
- **The upstream sometimes hangs.** 1 of 10 cold requests got no response within 20 s. Combined with §6.5, the legacy pipeline can wait up to 3 × that hang per call.
- **Heavy libraries load up front.** jsPDF is a static import on the transcripts and exams-schedule pages, so about 106 KiB br of export code loads before the page is usable. Exporting then pulls another 91 KiB lazily (html2canvas, DOMPurify).
- **Oversized images.** `logo.png` is 2394×2049 (368 KiB) and appears at badge size on the account and transport pages. `cardbg.jpg` adds 415 KiB to the account page.
- **No page can be cached at the edge.** `output: 'server'` renders every page per request just to check that a cookie parses. Data loads in the browser anyway, so the shells could be static.
