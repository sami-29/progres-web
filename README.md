# Progres 2.0

Unofficial student client for the Algerian MESRS Progres portal: a static web shell and a React Native (Expo) mobile app sharing one set of TypeScript packages.

Try the web app without signing in at [progres.samibentaleb.com](https://progres.samibentaleb.com) using the "Try demo (no sign-in)" button on the sign-in screen. Demo mode runs locally on fictional student data across two academic years, in Arabic (RTL), French, and English, and makes zero requests to MESRS.

Not affiliated with MESRS.

## Android app

Download the APK from the [latest GitHub release](https://github.com/sami-29/progres-web/releases/latest). It requires Android 7 or later and runs on 64-bit phones only. The app does not update itself; download a newer release from the same page to update.

## How it works

```
browser ──► Cloudflare ──► /api/* on the app's own origin ──► progres.mesrs.dz
phone   ────────────────────────────────────────────────────► progres.mesrs.dz
```

MESRS sends no CORS headers, so a browser cannot call it directly. The web app therefore talks to one thin proxy route on its own origin. The proxy matches the request against a generated allowlist of MESRS routes, forwards it unchanged, and moves the token MESRS issued into an `HttpOnly` cookie that page scripts cannot read. Everything else returns 404. The hosted site sits behind Cloudflare, which decrypts each request, a sign-in included, before passing it to the proxy.

The phone app has no proxy in the middle. It calls MESRS straight from the device and keeps the session in the OS keychain.

Both clients share the same TypeScript core, so a request and its normalisation exist once.

## What it stores

| Where | What is there |
|---|---|
| The proxy's server | Nothing. No database, no session store, no queue: the session is the cookie, sent back by the browser on each request. Its log has four fields per request (method, route, status, time), never a password, body, cookie or token. |
| The cookie `__Host-progres_session` | The MESRS session token, `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`. Page scripts cannot read it, and it never appears in a URL. |
| Your browser's storage | Your identity (`progres.session`: student id, name, matricule, expiry, no password), the year you were reading, and a cache of the screens you already opened so they paint before the network answers. Signing out, or a session ending, clears all of it. |
| Your phone | The session token in the OS keychain, marked this-device-only, and the same kind of local cache. Signing out wipes both. |
| Demo mode | Fictional sample data in the browser only. No account, no request to MESRS, and appeal writes disabled. |

## Workspace layout

| Path | What it is |
|---|---|
| `apps/web` | Astro static build, one prerendered shell per screen per locale |
| `apps/mobile` | Expo SDK 58 app: three tabs (Accueil, Cartes, Profil) with one stack above them |
| `packages/client` | Transport, auth strategies, generated OpenAPI wire types, route allowlist, and domain normalizers |
| `packages/hooks` | TanStack Query hooks, persistence, and freshness tiers |
| `packages/i18n` | Arabic (RTL), French, and English catalogs with CLDR plurals |

The shared packages are consumed directly as TypeScript source (`exports` points at `src/index.ts`), so there is no separate package build step.

## Features beyond Webetu and the official portal

- Full student surface in the browser: grades per semester and module, transcript (relevé), exam schedule, timetable, student and SETRAM QR cards, administrative situation, clearance (quitus), enrollments, groups, transport, and accommodation.
- Client-side LMD average and UE compensation simulator on the transcript screen (nothing is saved or sent to MESRS).
- RFC 5545 `.ics` timetable export in `Africa/Algiers` (`UTC+01:00`) for Google Calendar and Apple Calendar.
- Arabic right-to-left, French, and English.
- Year switching across previous enrollments.
- Demo mode backed by local fixture data so anyone can inspect every screen without entering a password.

## Privacy, security, and Algerian law

- The web proxy (`apps/web/src/server/proxy.ts`) forwards only a generated allowlist of 34 MESRS routes (`packages/client/src/generated/allowlist.ts`). Most routes are reads; the rest are login, two-factor setup, accepting the CGU, and filing a grade appeal. There is no route for changing your university, your speciality or your password, so a compromised session cannot do it through this app.
- Login is rate-limited at the proxy, and a write from a foreign `Origin` is rejected. The allowlist and the wire types are generated from the MESRS OpenAPI contract, and the build fails if they are stale.
- Progres is not affiliated with MESRS and does not claim to be. It only reads a student's own record, with that student's own login, through the same requests the official clients make.
- Architecture and legal notes (Loi n° 18-07 and Loi n° 25-11, Algerian domestic hosting, ANPDP declaration) are in `docs/adr/` and `docs/research/`.
- Found a hole in the above? `SECURITY.md` says where to send it.

## Benchmarks

Measured on one student account on 1 December 2026 against the official Progres web portal (`docs/research/official-webfve-comparison-2026-12-01.md` and `docs/case-study/BENCHMARKS.md`):

| Metric | Official Progres web (student account) | Progres 2.0 web |
|---|---|---|
| Login page weight | 1.5 MB | 86 KB |
| Login to home page | ~10 s | < 2 s |
| Home page after login | 37 requests, 1.6 MB | 6 API calls, ~10 KB |
| Session transport | `;jsessionid=...` in URL | `HttpOnly` `SameSite=Strict` cookie |
| Languages | French, Arabic header only | Arabic (RTL), French, English |

Every build checks first-load Brotli weight across all three locales (`apps/web/src/build.test.ts`) and fails if the median exceeds 48 KiB or the heaviest page exceeds 64 KiB.

## Commands

Run from the repository root:

```sh
pnpm install
pnpm build           # apps/web static build + apps/mobile JS bundle
pnpm test            # Vitest
pnpm lint            # OpenAPI contract lint (Redocly + evidence rules)
pnpm typecheck       # tsc per workspace, astro check for the web app
pnpm generate        # regenerate wire types, proxy allowlist, and operations table
pnpm check:generated # fail if a generated artefact is stale
pnpm dev:web         # Astro dev server
pnpm dev:mobile      # Expo dev server
```

Node is pinned to `.node-version` (22.16.0) and pnpm to `packageManager` (10.14.0).

## Provenance and license

The original manually coded Astro prototype from February 2025 is preserved at tag `legacy-web-prototype` as the baseline for `docs/case-study/BENCHMARKS.md`.

Licensed under the [MIT License](LICENSE).
