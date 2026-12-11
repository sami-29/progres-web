# MESRS FVE portal comparison, 1 December 2026

## Scope and limits

Both sites were observed in a browser with one student account (Licence 3, Informatique). We looked at the official [FVE login](https://progres.mesrs.dz/webfve/login.xhtml), its authenticated portal, and every authenticated screen of progres.samibentaleb.com, which runs on the self-hosted proxy. The results are specific to this account and role. They are not an inventory of every MESRS role or portal. No form that changes data was submitted. Credentials, session identifiers, personal records and raw authenticated captures do not belong in this file.

Timings come from the browser's Performance API in one desktop Chromium tab (1280 × 800) on one home connection, measured once per page. They show orders of magnitude and are not a benchmark.

## The main finding

The two sites do different jobs. For a student role, the official FVE web portal shows no study data at all. Its home page lists 32 "Annonces et ouvertures", and those are staff features: doctoral-exam appeals, registration validation, RFID card sync and changes of assignment, each with the staff role that may use it. Beyond that, a student gets an assignment picker, a password-change form, and profile and notification links that both answer "access denied". Grades, timetable, exams, transcript, cards, quitus, transport and housing exist only in the official mobile app, and on the web only in Progres.

So the web portal gives Progres little to catch up on. Most of what a student needs is in the official app, and that app is what Progres replaces. Below, "missing" means a feature the official web portal has and Progres lacks.

## Feature comparison

| Capability | Official FVE web (student role) | Progres web | Verdict |
|---|---|---|---|
| Sign-in | One form: username, password and the 2FA key, plus an SSO button, a "stay signed in" checkbox and a forgotten-password link that only says to contact MESRS. | Two steps: matricule, then password, plus the code when 2FA is on. Works since PR #59 (it gave a 502 before). | **Missing:** SSO and "stay signed in". The one-page form is agreed and not yet built. |
| Change password | Form with current, new and confirmation fields; the rule is 8–14 characters with mixed case, digits and symbols. | None; the inventory excludes it. | **Missing.** We have not checked that the FVE password is the same one the student API uses. |
| Password recovery | A link to a text page that says to contact MESRS. | None. | Parity: neither site offers real recovery. |
| 2FA settings | Only the key field at login. | Profile has an "Authentification à deux facteurs" section. | Progres does more. |
| Announcements | 32 staff-feature listings, none for students. | Accueil shows `bannerInformations`. | Not comparable: different sources and audiences. |
| Profile | Access denied for the student role. | Name, establishment, language (ar/fr/en) and sign-out. | Progres does more. |
| Notifications | Access denied for the student role. | None; push is out of scope. | **Possible gap**, not shown to work for students. |
| Assignment and year | A role picker with three identically named student assignments and a presidential-prize assignment, plus a year control. | Year switching through `Mes inscriptions` (six years listed), with past years read-only. | Different ideas: the official one picks a *role*, ours picks an *enrolment*. Presidential-prize candidacy is **missing**, though it showed only Accueil, with no workflow. |
| Grades, CC and exams, per period | — | `/fr/notes` | Progres only. |
| Grade detail | — | `/fr/notes/{n}` gives **404** on the Node host. | Progres bug (the rewrite exists only in Cloudflare `_redirects`). The agreed fix moves it to `/fr/notes-detail?module=…`. |
| Transcript (period and annual summaries, UE, credits) | — | `/fr/releve` | Progres only. |
| Exam schedule | — | `/fr/planning-examens` | Progres only. |
| Timetable | — | `/fr/emploi-du-temps` (empty for this enrolment: nothing published) | Progres only. |
| Cards (enrolment and SETRAM QR, photo) | — | `/fr/cartes` | Progres only. |
| Administrative situation | — | `/fr/situation-administrative` | Progres only, with bugs (below). |
| Quitus, with printing | — | `/fr/quitus` | Progres only. |
| Enrolment history, groups and sections | — | `/fr/inscriptions` | Progres only. |
| Transport and housing | — | `/fr/transport`, `/fr/hebergement` | Progres only. |
| Languages | French UI with an Arabic header; `<html>` has no `lang`. | ar, fr and en, with RTL. | Progres does more. |

## Network and performance

| Measure | Official FVE | Progres |
|---|---|---|
| Login page, cold cache | 15 requests, **1.5 MB** (about 1 MB of JS, 0.3 MB of CSS), load at 0.6 s | 13 requests, **86 KB** (42 KB of JS), load at 0.38 s |
| Login to home page | about **10 s** from submit to the rendered home page | Under 2 s from "Se connecter" to Accueil, with every API call at 130–270 ms |
| Home page after sign-in | 37 requests, 1.6 MB (17 from cache), load at 1.9 s | 6 API calls, about 10 KB |
| Each other screen | — | 0.45–1.1 s to content, with 1–9 API calls of 100–250 ms each |
| Stack | JSF/PrimeFaces, server-rendered, every action a full-page postback | Astro static pages, Preact islands, and a same-origin `/api/*` proxy to `progres.mesrs.dz` |

On the official site, after sign-in the session ID goes into the URL path (`index.xhtml;jsessionid=…`). A browser can then leak it through history, shared links or the Referer header. Progres keeps the Credential in an HttpOnly cookie that only its proxy reads.

Progres sends more requests than it needs to:

- `/api/infos/bac/{uuid}/individu` (the student record) is fetched again on every screen, and twice on Accueil and Profil. The agreed boot module fixes this.
- A signed-out visit to `/fr/` first downloads Accueil's code (Accueil, CguGate, StudentCard and others) and only then redirects to `/fr/connexion`. That causes the skeleton flash the user reported. The agreed head-script redirect fixes it.
- `Mes inscriptions` calls `/dia/{n}/groups` once per enrolment, six times for this account. That is acceptable but could be loaded on demand.

## Bugs found in Progres during this pass

1. **Grade detail gives 404** on the Node host (see above).
2. **Situation administrative** shows four headings (Assiduité, Exclusions, Congé académique, Dettes) with nothing under them. By design, each section loads only when it is opened (`SituationAdministrative.tsx:89`). Still, nothing on the page says the headings can be opened, so it reads as empty. This is a UX issue, not broken data.
3. **Mes inscriptions** repeats words from the upstream labels ("Groupe Groupe 1 Section Section 1"), and some rows end in "Section" with no number.
4. **Planning examens:** subject names keep a trailing "-" from upstream ("Interface Homme Machine-").
5. **Transport:** the enrolment wilaya shows as the raw code ("23") instead of its name.
6. **Cartes:** "Présentez ce code à l'entrée." appears for the SETRAM card while Transport says no SETRAM card exists. The page also starts with a bare "QR non disponible." with no context.
7. **Accueil:** "Situation administrative" appears twice in the menu list.

## What Progres is missing, as a list

From the official web portal:

- Change password.
- SSO sign-in ("Se connecter avec SSO").
- "Stay signed in".
- Presidential-prize candidacy (`Candidature au prix du président`). No workflow was visible on this date.
- Notifications. They are access-denied for students on the official side, so this is low priority.

From the agreed redesign:

- One-page sign-in.

## Follow-up

- File bugs 1 and 3–7 as issues, and bug 2 as a UX issue. Bug 1 and the duplicate `individu` fetches are already covered by the settled design (boot module, `notes-detail` URL).
- Check what the password-change form submits and to which host before proposing the feature. It is a write, so check it with the user.
- Find out where SSO leads and whether it is available to students.
- Measure the official mobile app on the same screens, since the app is what Progres actually replaces.
