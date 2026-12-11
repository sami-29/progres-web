# Web goes through a same-origin proxy; mobile calls MESRS directly

`progres.mesrs.dz` sends no CORS headers and answers every preflight with `400 missing or malformed JWT`, so a browser cannot call it. The web client therefore talks to a thin, stateless proxy at `/api/*` on its own origin, while the native iOS/Android clients (not subject to CORS) call MESRS directly. All request logic (fan-out, deduplication) lives in the shared `@progres/client` core, never in the proxy, so both platforms behave the same; the core takes its base URL and auth handling as configuration.

On web the token never reaches JavaScript: at login the proxy moves it from the upstream response into an `HttpOnly; Secure; SameSite=Strict; Path=/api` cookie (lifetime from the JWT `exp`; name and path amended to `__Host-progres_session`, `Path=/` by ADR 0003) and translates that cookie into the raw `Authorization` header on each forwarded request.

## Considered Options

- **Unified: mobile also through the proxy.** Rejected: every student's password would transit our infrastructure, mobile would gain latency and a single point of failure, and all traffic would reach MESRS from a handful of Cloudflare egress IPs.
- **Backend-for-frontend that aggregates upstream calls.** Rejected: aggregation would exist only on web and diverge from mobile, defeating the shared core.
- **Token held by the client (cookie or storage readable from script).** Rejected: any XSS steals a session. This is what the legacy app does.
- **Server-side session store (KV / Durable Object).** Rejected as unnecessary: the cookie carries the token, so the Worker stays stateless.

## Consequences

- The proxy forwards only an allowlist of method + path patterns across `progres.mesrs.dz/api` and `quittance.mesrs.dz`, generated from the OpenAPI spec once it exists; anything else is 404. (Amended by ADR 0007: the allowlist covers `api-webetu.mesrs.dz` alone, and the quittance route is dropped.)
- The deployable entry is the `@astrojs/cloudflare` adapter plus one on-demand route, `src/pages/api/[...path].ts` with `prerender = false`, delegating to `handleApiRequest`. Every screen stays a prerendered shell under `dist/client`; the adapter emits `dist/server/entry.mjs` and its `wrangler.json`, so a deploy has a worker to answer `/api/*` instead of 404ing. This is a deployment choice, not request logic: the proxy stays a framework-free fetch handler.
- It never logs bodies, the `Authorization` header or the cookie, only method, path template, status and latency, and passes upstream status codes through unchanged.
- Login is rate-limited at the proxy so it cannot become a credential-stuffing relay; data endpoints are not limited. The bucket key is the deployment's trusted client address plus a hash of the submitted username, never a request header. Only a 401/403 from the upstream charges the bucket: a success, a timeout or an upstream fault releases its reservation, so a working sign-in never consumes an attempt and one shared NAT cannot lock out a neighbour who tries a different account.
- The counter is an in-isolate `Map`, and that is accepted rather than hidden: the deployment has no Cloudflare rate-limit/Durable Object binding, so the limit is per isolate, not global. A cold isolate starts empty. It still bounds a single isolate's credential-stuffing rate; making it durable needs a binding and is deliberately out of scope here.
- Non-GET requests with a foreign `Origin` are rejected (CSRF defence on top of `SameSite=Strict`).
- There is no refresh endpoint: an upstream 401 clears the session (cookie on web, stored token on mobile) and sends the student back to login. No silent re-authentication with a stored password.
- On web the login response's `expirationDate` is not trusted: the proxy replaces it with the ISO form of the token's own `exp`, so the client applies the same 60-second pre-expiry rule even though the token itself never reaches page scripts. A client that still receives both uses the JWT `exp` and ignores a disagreeing field.
- The proxy is a framework-free fetch handler, so it survives whichever web delivery target is chosen.
- Known, accepted risk: MESRS may rate-limit or geo-block Cloudflare egress IPs, which would break web (not mobile). No fallback is designed until that happens.
