# Official student card: logo endpoint, fonts, printed fields, background (2026-12-08)

Scope: public sources only. No login, no authenticated calls, no APK download, no personal data sent anywhere. Community sources are pinned to commits so the links stay stable.

Sources used:

- **[DEV]** `devlotfi/webetu-progres-web-client` at commit `cdb06c018bed602e2422ffbb675e07e72732792b` (README says "Unofficial"; no LICENSE file in the repo).
- **[FAY]** `faycal-gh/Progres` at commit `5793e690bdebb006ad399a71477599ce483bcd02` (MIT, per its LICENSE; unofficial).
- **[ALLOW]** this repo, `packages/client/src/generated/allowlist.ts`.

No official MESRS or WebEtu documentation, SDK, or public FVE web JS was found. Web search returned only App Store pages and unrelated results.

## 1. Logo for the student card

- **Endpoint (verified in [DEV]).** `dia-item.tsx` calls `GET /api/infos/logoEtablissement/{etablissementId}`. The OpenAPI-generated schema describes it as: "Gets the logo of the current university/school encoded as a Base64 String" (`src/__generated__/schema.ts`, the `/api/infos/logoEtablissement/{etablissementId}` path entry). The 200 response is `"application/json"` with schema `String`. It also lists a 403.
- **Format (verified for the schema, inferred for the image type).** The body is a base64 string in JSON. The client renders it as `data:image/jpeg;base64,${data}`. The schema does not state the image's content type, so the MIME type is the client's assumption.
- **Id (verified in [DEV]).** `etablissementId` is `${dia.refEtablissementId}`, where `dia` is an item from `GET /api/infos/bac/{userUUID}/dias` (`src/context/dashboard-data-context.tsx`, the `dias` query). The schema field is `refEtablissementId: number` on that dia object.
- **Where it is shown (verified).** [DEV] shows it inside each dia (year/level) card, `alt="etablissement"`. It does not use it on a student card.
- **Top-right on the official card (unverified).** No source shows the official card placing a logo top-right.
- **Route status (verified by grep).** `packages/client/src/generated/allowlist.ts` has no `logoEtablissement` entry. `/api/infos/image/{uuid}` is allowlisted, and `/api/infos/bac/{uuid}/dias` is too. A new route needs an allowlist entry and a fresh check against the upstream shape.
- **Conflicting claim.** [FAY] `progres_api_docs.md` (the "Student Card Data Mapping" table, near the end of the file) lists `establishmentLogo` as `byte[]` in the `dias` response. [FAY]'s card does not use it, and [DEV]'s schema does not contain it. The document's header says "March 2023 (Updated February 2026)".

Confidence: endpoint and id, high (two community clients agree, and the client code is verified). Image type, medium. Top-right placement, none. Conflicting `establishmentLogo` field, unresolved.

## 2. Fonts

- **Official (unverified).** No official font source found.
- **Community [FAY].** `frontend/src/app/layout.tsx` loads Tajawal from `next/font/google` with `subsets: ["arabic", "latin"]` and weights 400/500/700. The card title "بطاقة الطالب" uses inline `fontFamily: 'serif'` (`frontend/src/components/StudentCard.tsx`). Numbers use `font-mono`. Which family body text actually resolves to is unclear: `globals.css` maps `--font-sans` to `--font-geist-sans`, which this layout does not define. Inferred only.

Confidence: community fonts verified as written, but they are not the official ones. Official fonts, none.

## 3. Printed fields and `numeroInscription` placement

- **Official (unverified).** Not in any source found.
- **Community [FAY] `StudentCard.tsx` prints:**
  - Header: Arabic "الجمهورية الجزائرية الديمقراطية الشعبية", "وزارة التعليم العالي والبحث العلمي", `llEtablissementArabe`, and the title "بطاقة الطالب".
  - Photo (from `/api/infos/image/{uuid}`).
  - Surname (Arabic, with birth place and birth date), given name (Arabic, Latin), domain (`ofLlDomaineArabe`), branch/specialty.
  - QR code pointing to `https://progres.mesrs.dz/api/infos/checkInscription/{card id}`.
  - Footer: `UN{numeroInscription}` and "السنة الجامعية" with `anneeAcademiqueCode`.
- **`numeroInscription` placement.** In [FAY] it is the first child of a footer flex row (`justify-between`) with no `dir` attribute, so in DOM order it sits on the left, before the year. The whole card is rotated -90 degrees, so visual placement is inferred. [FAY] does not put it bottom-right.

Confidence: field list, verified in [FAY] code, but this is a reimplementation, not the official card. Bottom-right placement on the official card, unverified.

## 4. Background template

- **Community [FAY].** `frontend/public/card_student_empty_dz.webp`, a lossy WebP (VP8X container with a VP8 chunk). I read the header bytes: **1012 x 638 px**. That is not full resolution.
- **Licence.** [FAY] is MIT for its code. Nothing in the repo says the image is licensed for reuse. Its origin (official template or community scan) is unknown. Do not copy it into this repo without clearance.
- **[DEV]** has no card template.

Confidence: the file and its size, verified. Its origin and licence, unverified.

## Open questions

1. Does the official app show an establishment logo on the student card, and if so where? Needs an official screen capture or the official app's own layout, which I did not access.
2. Is `refEtablissementId` the right id for the logo, or does the official app use another one (for example `refCodeEtablissement`)? [DEV] shows only the dia-card usage.
3. What is the logo image's real content type (JPEG, PNG, or other)? The schema does not say.
4. Does the `dias` response contain `establishmentLogo` as [FAY] claims, or is that stale? Needs a check against a shape we have legitimately captured.
5. Official fonts and official background at full resolution: no public source found. Options are (a) the official app's bundled assets, read from a device we are authorised to inspect, or (b) a licence-cleared template. Option (a) raises legal questions for the operator to decide.
6. Official printed-field list and footer placement: no source beyond [FAY].
