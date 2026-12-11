# Expo builds the mobile apps, Astro + Preact builds the web client, and they share TypeScript packages, not UI

Progres 2.0 ships iOS and Android from React Native + Expo (SDK 58) and the web client from Astro, in one pnpm workspace: `apps/mobile`, `apps/web`, `packages/client` (transport and domain models), `packages/hooks` (React hooks on TanStack Query over the client) and `packages/i18n` (one ar/fr/en message catalog with CLDR plurals). Only markup and styling are written twice. We chose this because the web client is the zero-install path for students on metered data and low-end phones, so it must stay light, and react-native-web would make it the heaviest part of the product.

## Considered Options

- **Expo static output for web (react-native-web + Expo Router).** Rejected: one UI codebase, but roughly 200 KB+ gzipped of framework JS before app code on exactly the path that has to be light, and the blog/SEO pages lose Astro's zero-JS output.
- **Web PWA + Capacitor for everything.** Kept as the fallback. On a mid-range 120Hz Redmi it painted the list about 2× slower than RN after cold start (1.08–1.39 s vs 0.54–0.66 s), though its APK was about 7× smaller (3.2 vs 22.4 MB).
- **Flutter.** Rejected: a Dart core cannot be shared with the web client.
- **Alpine islands (the legacy web app).** Rejected: shares no code with the mobile app, so every screen's data binding would be written twice.
- **React DOM islands.** Fallback only: same hook reuse as Preact, but about 9× the runtime weight.
- **Per-request SSR on the Worker.** Rejected: student data is fetched client-side through the ADR 0001 proxy, so the server never renders it; SSR would only add invocations and defeat edge caching.

## Consequences

- Web pages are static shells prerendered per locale under a single `[locale]` route tree, each setting `<html lang dir>`; only `/api/*` runs on demand.
- The mobile Play download has a 25 MB budget, tracked in `docs/case-study/BENCHMARKS.md`.
- Low-end Android (≤ 3 GB RAM, API ≤ 29) is an accepted unknown, not a tripwire: that measurement was never run, because no such device was available, so RN ships unverified on the class most Algerian students use. Revisit only if field reports show jank or slow launch-to-list there.
- iOS ships built by EAS without on-device testing; ProMotion behaviour is an accepted unknown.
- If `preact/compat` breaks a library the hooks layer needs, the web islands move to React DOM and the size cost is recorded in the benchmark ledger.
