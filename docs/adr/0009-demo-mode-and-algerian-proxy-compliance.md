# Demo mode for zero-credential preview and Algerian-hosted proxy compliance

ADR 0001 placed the web proxy (`Cookie mode`) on Cloudflare Workers with stateless stdout-only logs (`method, route, status, ms`) and no user identifier or persistence. Launching `progres.samibentaleb.com` surfaced two structural problems with that setup:

1. **Zero-credential preview gap**: Every screen sits behind Connexion, so anyone unwilling to enter their `Credential` into a third-party site cannot inspect the product, RTL Arabic, speed, cards, or client-side utilities.
2. **Algerian statutory compliance (Loi n° 18-07 as amended by Loi n° 25-11)**: Legal research (`docs/research/algerian-data-protection-law-2026-12-07.md`, `docs/research/anpdp-compliance-playbook-2026-12-07.md`) established that even a stateless TLS-terminating reverse proxy forwarding student credentials and academic records counts as *traitement* (Art. 3). Running it through foreign Cloudflare edge PoPs triggers cross-border transfer restrictions (Art. 44–45), and Loi n° 25-11 requires ANPDP prior declaration (Art. 12), DPO designation (Art. 41 bis), a processing register (Art. 41 bis 2), an automated operations logbook (Art. 41 bis 3), and an informed express-consent notice at login (Art. 7, Art. 32).

Progres 2.0 adopts a three-part architecture to solve both without requiring students to self-host:

- **Demo mode (`GLOSSARY.md`)**: A 100% client-side preview mode reachable in one click from Connexion, implemented as a dynamically imported `FetchLike` fixture transport passed into `createProgresClient` (so non-demo page loads stay within the 48 KiB median / 64 KiB heaviest Brotli budgets). It runs realistic fictional L3 student data across two `Enrollment` years in Arabic (RTL), French, and English, renders dummy student and SETRAM QR cards, shows a persistent demo indicator across every protected screen, makes zero requests to MESRS or `/api/*`, holds no `Credential`, and disables `Appeal` writes with an explicit reason.
- **Mobile `Token mode` as a direct-to-MESRS client**: The Android app (signed APK via GitHub Releases and `progres.samibentaleb.com`, followed by Google Play; iOS later) talks straight from the student's phone to `progres.mesrs.dz` with zero developer-operated proxy, zero MITM surface, and personal/domestic exemption under Loi 18-07 Art. 6(1) (with zero PII telemetry).
- **Compliant Algerian-hosted `Cookie mode` proxy (amending ADR 0001)**: Rather than abandoning live web login or pushing students to self-host, the hosted web proxy migrates off Cloudflare Workers/proxied orange-cloud traffic to a VPS physically located inside Algeria (with Cloudflare in DNS-only grey-cloud mode and TLS terminated on the VPS), files a solo *personne physique* Art. 12 declaration and DPO designation with ANPDP, displays an Art. 32 privacy notice paired with an unchecked consent checkbox on Connexion, and writes an append-only **metadata-only** local audit log (`timestamp`, `routeTemplate`, `operationType`, non-secret user ID/hash, `status`, `ms`) to satisfy Art. 41 bis 3 while strictly excluding passwords, cookies, JWTs, and response bodies.

## Considered Options

- **Demo-only website + self-hosted proxy for web users.** Rejected: regular university students will not deploy their own Cloudflare Worker or Node server; ease of use requires a working hosted web option alongside the mobile app.
- **Keep Cloudflare Workers proxy unchanged and rely on "no storage" as a defense.** Rejected: Loi 18-07 Art. 3 covers transmission and modification regardless of disk persistence, Cloudflare edge PoPs trigger Art. 44 cross-border transfer rules, and Art. 56/67 carry criminal penalties.
- **Static demo fixtures bundled directly into `boot.tsx` or `SignIn.tsx`.** Rejected: first-load web weight is 42.3 KiB median (48 KiB ceiling) and 56.5 KiB heaviest (64 KiB ceiling); static fixtures would breach the page-weight budget for real students.
- **Separate mock implementation of `ProgresClient` for Demo mode.** Rejected: mocking at the `FetchLike` boundary exercises the real `createProgresClient` normalizers, `SessionStore`, and query hooks, preventing demo mode from drifting away from the MESRS contract.

## Consequences

- `GLOSSARY.md` defines `Demo mode` beside `Cookie mode` and `Token mode`.
- Entering Demo mode seeds `progres.demo`, `progres.session`, `progres.last-activity`, and the IndexedDB query cache (so `Cartes`, which issues no live queries, renders immediately on direct visit), and uses a no-op logout so exiting Demo mode never calls `POST /api/session/logout`.
- ADR 0001's "no persistence, stdout-only logs, Cloudflare Worker deployment" clauses are amended for the hosted Algerian VPS deployment; the core security invariants (HttpOnly `SameSite=Strict` cookie, route allowlist, CSRF origin check, login rate-limit, zero logging of credentials/JWTs/bodies) remain unchanged.
- Open-sourcing the repository requires a clean two-milestone MIT release (`legacy-web-prototype` scrubbed + Progres 2.0 scrubbed) because early pre-2.0 git history contained a real student JSON capture.
