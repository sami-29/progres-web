# Web routes

The web app's route tree, one row per navigable destination. `apps/web/src/routes.ts` is the
single source: it holds `SCREEN_SLUGS` (the canonical slug per screen), the `ScreenName` union,
and the `href(locale, screen)` builder. A page or a link names a **screen**; only `href` writes a
URL. `apps/web/src/routes.test.ts` fails when a slug is written twice, when a screen has no page,
or when a screen builds a locale prefix by hand.

Every page lives at `apps/web/src/pages/[locale]/<slug>.astro` and is statically prerendered per
locale (`getStaticPaths` over `LOCALES`); `astro.config.mjs` redirects `/` to `/fr/`. Every route
is a deep link and survives a reload (inventory, "Deep links"). The screens themselves, and their
state sets, are in [screen-inventory.md](./screen-inventory.md).

`planning-examens` is the canonical exam-schedule slug. Ticket #39 built the page as
`examens.astro` while Accueil already linked `/{locale}/planning-examens`, so that shortcut was
dead at the integration tip; this branch renamed the page and pointed every link at `routes.ts`.

## The table

| Screen (inventory) | `ScreenName` | Slug | Path | Page owner | Exists |
|---|---|---|---|---|---|
| Accueil | `home` | *(empty)* | `/{locale}/` | #36 | yes |
| Sign-in | `signIn` | `connexion` | `/{locale}/connexion` | #31 | yes |
| CGU acceptance | `terms` | `cgu` | `/{locale}/cgu` | #33 | yes |
| Profil | `profile` | `profil` | `/{locale}/profil` | #38 | yes |
| Two-factor authentication | `twoFactor` | `deux-facteurs` | `/{locale}/deux-facteurs` | #46, gated by #45 | **no** |
| Mes inscriptions | `enrollments` | `inscriptions` | `/{locale}/inscriptions` | #35 | yes |
| Emploi du temps | `timetable` | `emploi-du-temps` | `/{locale}/emploi-du-temps` | #39 | yes |
| Planning examens | `examSchedule` | `planning-examens` | `/{locale}/planning-examens` | #39 | yes |
| Notes | `notes` | `notes` | `/{locale}/notes` | #40 | yes |
| Grade detail | `gradeDetail` | `notes-detail` | `/{locale}/notes-detail?module={moduleId}` | #41, #70 | yes |
| Relevé | `transcript` | `releve` | `/{locale}/releve` | #43 | yes |
| Situation administrative | `situation` | `situation-administrative` | `/{locale}/situation-administrative` | #43 | yes |
| Quitus | `discharge` | `quitus` | `/{locale}/quitus` | #43 | yes |
| Transport | `transport` | `transport` | `/{locale}/transport` | #43 | yes |
| Hébergement | `accommodation` | `hebergement` | `/{locale}/hebergement` | #43 | yes |
| Cartes | `cards` | `cartes` | `/{locale}/cartes` | #37 | yes |

## Grade detail: a static page with a query parameter

Grade detail is the one route that needs a parameter. A static build cannot enumerate module ids
(they only exist after an authenticated notes query), so the page is a static
`apps/web/src/pages/[locale]/notes-detail.astro`, prerendered per locale like every other page,
and the module travels in the query string: `/{locale}/notes-detail?module={moduleId}`. The
component reads `module` from `location.search` (`moduleIdFromSearch`) after hydration, so a
reload or a direct visit lands on that module. `href(locale, 'gradeDetail', { module })` builds
the URL and URL-encodes the value. No host rewrite is involved, so the Node host and Cloudflare
serve it the same way. A missing or empty `module` shows the "module not found" state.

The value is the key of the Notes row the student opened (`joinModuleGrades`): the module id, or
`cc-N` for a module with continuous-assessment marks only. A module sat in more than one period
adds the period, as in `?module=9.semestre-2`, so each row opens its own marks and appeal flags.
Older links still land (`findModuleGrades`): a bare module id opens that module's first row, and
`cc-N` opens the module that holds the N-th continuous-assessment mark.

## The page still owed

`routes.test.ts` exempts exactly these, each with the ticket that closes it. The exemption asserts
the page does **not** exist yet, so the test fails the moment one lands: the allow-list can only be
shrunk, and deleting the entry is the fix.

- **Two-factor authentication** — `/{locale}/deux-facteurs`, route reserved. ADR 0003 gates the
  build on one live capture of the `verifyToEnable` credential rotation: ticket #45 *Capture the
  two-factor token rotation* (ready-for-human) blocks #46, which lands the page. Profil links to
  it today, so that entry point is dead until #46 merges — deliberately, because the route is the
  agreed seam and hiding it would defer the work without recording it.

## Adding a screen

1. Add the slug to `SCREEN_SLUGS` in `apps/web/src/routes.ts`, and a `ScreenParams` entry if the
   screen takes query parameters.
2. Add `pages/[locale]/<slug>.astro`, prerendered per locale like its neighbours. A value that
   cannot be enumerated at build time goes in the query string, read after hydration.
3. Add the row above with the ticket that owns the page, and link through `href` — never a
   literal — from whichever screen points at it.
