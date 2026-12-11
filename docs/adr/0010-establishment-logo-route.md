# The establishment logo is the 34th allowlisted route, read-only, with the crest as its fallback

The official student card prints the student's university logo at the top right. Two community clients read it from `GET /api/infos/logoEtablissement/{etablissementId}`, whose generated schema describes the answer as the logo "encoded as a Base64 String", a JSON body of type string (`docs/research/official-card-logo-and-fonts-2026-12-08.md`, section 1). We add that route to the contract (`getEstablishmentLogo`, `x-evidence: inferred`), which makes it the 34th entry of the generated proxy allowlist. It is a GET with one integer path segment, carries no student uuid, and sends nothing upstream beyond the cookie-attached Credential every other read already carries. No write, no query string and no other method reach MESRS through it.

The client method returns a `data:` URL or `null`. It accepts the raw base64 string, the same string behind a `data:` prefix, and a JSON-quoted string, and it reads the image type from the decoded bytes (JPEG, PNG, GIF or WebP), never from a prefix or a header, so a mislabelled payload is not shown. An empty body, a non-image body, anything over 1 MB of text, a non-2xx status and a network failure all answer `null`: the logo is decoration, and a student must never see an error for it. The one exception is a 401, which ends the session like on any other route (ADR 0003). The card draws the ministry crest whenever the logo is `null`.

The id field is unverified. Our own capture of `dias` names it `etablissementId` (`docs/research/mesrs-authenticated-shapes.md`, R4), and that is what `Enrollment.establishmentId` carries. Community clients read `refEtablissementId` for the same route. We have not called the route with a live Credential, so we do not know that `etablissementId` is the id it expects, nor what image type it answers. If a capture shows the two ids differ, the fix is the field read in `toEnrollment`; the route, the allowlist and the fallback stay as they are. Until then a wrong id costs a student nothing visible: the crest shows.

## Considered Options

- **Bundle the logos of every Algerian university.** Rejected: it ships images we hold no licence for and grows every page past the weight budgets.
- **Read `establishmentLogo` from the `dias` body, as one community document claims.** Rejected: our capture of `dias` has no such field.
- **Keep the crest only.** Rejected: the official card shows the university's own logo, and the card must look like the official one, since a gate reads it.
- **Treat a failed logo read as a screen error.** Rejected: the card is usable without it, and an error state would hide the QR code a student needs at a gate.

## Consequences

- `packages/client/openapi/mesrs.openapi.yaml` is the source; `pnpm generate` rewrites the allowlist, and `pnpm check:generated` fails when they drift.
- `apps/web/src/server/proxy.test.ts` proves the route is forwarded with the cookie, and that other methods, shapes and sub-paths stay not found.
- The logo is cached with the rest of the student's copy under its own query key, so it is wiped with them at sign-out (ADR 0004). Demo mode answers the route with no logo, so the demo card shows the crest.
