# Progres 2.0 screen inventory

What Progres 2.0 shows a signed-in student, on web and on iOS/Android, and the interaction states every screen must handle. The reasoning and the rejected alternatives are in [ADR 0006](../adr/0006-three-destinations-and-a-fixed-state-set.md); contested layouts are being comped in Prototype the Home, grade-detail and Cartes layouts.

**Unit.** One row is one navigable destination: a route on web, a stack screen on mobile. A tab counts as the screen it shows. Dialogs and sheets are states of their parent, not rows. Public pages (blog, legal, marketing) are not app screens and are out of this inventory.

**Platforms.** Every row ships on both unless the table says otherwise. Only two things differ in kind: mobile keeps a **Saved copy** after a Session ended, and web shows a service-worker update prompt.

**Queries** name the MESRS operation from the OpenAPI catalogue; wire names stay in the catalogue and are never rendered.

## Shell

Mobile has three destinations, in the order below: a bottom tab bar with one stack above it; a pushed screen covers the bar and returns to the tab it came from. The web has four, in this order: **Accueil**, **Emploi du temps**, **Notes** and **Cartes**, as a bar fixed to the bottom of a phone and as the header navigation on a wide screen, one route per screen under `/{locale}/`, statically prerendered per locale. On the web, **Accueil** lists the screens with no tab of its own after its own sections: Planning examens, Relevé, Situation administrative, Quitus, Mes inscriptions, Transport, Hébergement and Profil (ADR 0006, amendments).

| Destination | Web route | Mobile | Content |
|---|---|---|---|
| **Accueil** | `/{locale}/` | tab 1 | Announcement banner, current-enrolment card with the year selector, shortcut row, grouped service grid |
| **Cartes** | `/{locale}/cartes` | tab 2 | Enrolment, hébergement and transport QR codes — no query, works offline |
| **Profil** | `/{locale}/profil`, under Accueil on the web | tab 3 | Identity, photo, establishment, language, Two-factor authentication, sign out |

The Accueil grid groups its cards instead of the official app's flat fourteen:

- **Études** — Emploi du temps, Planning examens, Notes, Relevé.
- **Situation administrative** — Situation administrative, Quitus, Mes inscriptions.
- **Services** — Transport, Hébergement.

**Year selector.** One persisted selection, shown year + filière, in the app bar of every academic screen and on Accueil's enrolment card; **Mes inscriptions** also switches it. It is part of the Query key, so a year switch is a cache miss, not stale data. A student with one enrolment sees a static label, not a picker.

**Deep links.** Every web route is a deep link and survives a reload. Mobile deep links are out of v1 with push notifications.

## The state contract

Every screen backed by a query declares all six of the following, plus a **Gated** state where the table names a reason. **Ready** is the ordinary content. A screen without a query (Cartes) declares only the states that apply.

| State | When | Behaviour |
|---|---|---|
| **Loading** | A query is in flight and no cached data exists | Skeleton matching the final layout. No spinner, no full-page takeover |
| **Empty** | MESRS answered `null` or `[]` | Names what is missing and does not offer a retry. `null` and `[]` are the same empty |
| **Error** | The query failed after the automatic retries (network or 5xx, at most twice) | Plain-language cause, **Réessayer**, never the upstream body. A 403 is not an error here unless it means "no data" |
| **Cached** | A live session, data older than its freshness tier, or offline | Renders the data with a dated banner: *« Hors ligne — données du ⟨date⟩ »*. Stays interactive |
| **Saved copy** | Mobile only, Session ended (ADR 0004) | *« Déconnecté — données du ⟨date⟩ »* plus **Se connecter**. Every write is hidden or disabled; the year selector only offers cached years |
| **Gated** | A named condition blocks this screen or action | The reason, what the student can do, and one action. Never a bare disabled control |
| **Ready** | The query succeeded | Content |

Rules:

- Every state is ours to word in ar/fr/en, RTL-mirrored for ar. No upstream text is displayed.
- A failed refetch over cached data stays **Cached**, never **Error**.
- Loading never replaces content that already exists; it shows as a subtle indicator instead.
- Writes are disabled whenever the screen is not live: offline, Cached, or Saved copy. None are queued.
- An error and an empty are different screens; only empty may say "nothing here".

### Gates

| Gate | Where | Copy (fr, canonical) | Action |
|---|---|---|---|
| No enrolment | Every academic screen, Situation, Transport, Hébergement, Cartes | *« Aucune inscription pour 2025–2026. »* | **Choisir une inscription** → Mes inscriptions |
| Historical year | Academic screens when the selected enrolment is not the current year | *« Année 2023–2024 — lecture seule »* | **Revenir à l'année en cours** |
| Appeal not allowed | Grade detail | *« Les recours ne sont pas ouverts pour ce module. »* | none |
| Appeal window closed | Grade detail, when the deposit dates are present and past | *« Le délai de recours est clos. »* | none |
| Appeal already filed | Grade detail, `recoursDemande` | *« Recours déjà déposé. »* | none |
| Transport not activated | Transport, `transportPayed` false | *« Le transport n'est pas activé pour cette inscription. »* | none |
| Experimental | Two-factor authentication, enabling | *« Fonction expérimentale — MESRS ne permet pas de récupérer un compte. »* | **Continuer** |

### Write states

Each of the three writes has the same small machine: **Idle** → **Submitting** → **Sent** or **Unconfirmed**. Sent is only ever a 2xx. Unconfirmed says the request may or may not have reached MESRS and that a retry can repeat it; it never retries by itself.

| Write | Screen | On Sent |
|---|---|---|
| Accept CGU | CGU acceptance | Enter the shell |
| File an appeal | Grade detail | Local "appeal sent" marker, action disabled until the next grades refetch supplies `recoursDemande` |
| Enable / disable 2FA | Two-factor authentication | Update state; when MESRS returns a new Credential, the seam replaces it before the screen leaves the submitting state |

## Inventory

Sixteen screens. States beyond Ready are listed; `L` loading, `Em` empty, `Er` error, `Ca` cached, `SC` Saved copy, `G` gated.

| # | Screen | Queries | States | Notes |
|---|---|---|---|---|
| 1 | **Sign-in** | `POST mfa/isMfaEnabled`, `POST authentication/v1/` | Idle (matricule) · Checking · Password · Second factor · Submitting · Invalid credentials · Too many attempts · Upstream error · Offline | One route, fields revealed in steps. The language choice is here too, before any account. *Retour* clears the password. No biometric gate, no "forgot password" |
| 2 | **CGU acceptance** | `individu` (`accepter_cgu`), `POST acceptecgu/{uuid}` | L · Er · Offline (blocked) · Submitting | Blocking, non-dismissible, after sign-in and before Accueil. No skip |
| 3 | **Accueil** | `bannerInformations`, `dias`, `AnneeAcademiqueEncours` | L · Em (no announcements) · Er (banner only, grid stays) · Ca · SC · G (no enrolment) | Banner failure is non-blocking. Grid groups as above |
| 4 | **Cartes** | none — cached enrolment only | Ready · SC · G (no enrolment; no hébergement record) | Three QR cards, display-only. No L/Er: nothing to fetch |
| 5 | **Profil** | `individu`, `image`, `dias` | L · Em (no photo → initials) · Er · Ca · SC | Language switch and sign-out confirm are local states, not screens |
| 6 | **Mes inscriptions** | `dias` | L · Em (no enrolments at all) · Er · Ca · SC | Current + previous, year and filière. Switching writes the global selection |
| 7 | **Emploi du temps** | `seanceEmploi/inscription/{diaId}` | L · Em (no sessions published) · Er · Ca · SC · G (no enrolment / historical year) | Web: day tabs opening on today (or the next day with classes), the class in progress and the next one marked; mobile: week grid. Both plus a list view |
| 8 | **Planning examens** | `Examens/.../examens` | L · Em (none published) · Er · Ca · SC · G (no enrolment / historical year) | Grouped by date, then period |
| 9 | **Notes** | `noteExamens`, `notesCC`, `periodes` | L · Em (no notes yet) · Er · Ca · SC · G (no enrolment / historical year) | Web: one row per module with the exam and **Contrôle continu** marks side by side, the whole row opening grade detail. Mobile: segments **Examens** and **Contrôle continu**, one row per module. Period selector when there is more than one |
| 10 | **Grade detail** | Derived from Notes; refetches on a cold deep link | Ready · G (not allowed / window closed / already filed / historical year) · Submitting · Sent · Unconfirmed · Offline · SC | Exam note, CC note, coefficient, period, appeal block. Appeal is a visible affordance; confirm is a dialog |
| 11 | **Relevé** | `dias/{diaId}/periode/bilans`, `dia/{diaId}/annuel/bilan` | L · Em (no bilan) · Er · Ca · SC · G (no enrolment / historical year) | Period bilan and annual bilan; browser print on web, no export |
| 12 | **Situation administrative** | `absences`, `exclusions`, `conges`, `dettes` | L · Em · Er · Ca · SC · G (no enrolment) | Segments **Assiduité**, **Exclusions**, **Congé académique**, **Dettes**, each queried lazily |
| 13 | **Quitus** | `quitus` | L · Em (no record) · Er · Ca · SC · G (no enrolment) | Five `sit_*` statuses with their rejection motifs; browser print on web |
| 14 | **Transport** | `getCardeTransportSetram`, `demandeTransport`, `wilayaInscription` | L · Em (no request) · Er · Ca · SC · G (no enrolment / transport not activated) | Sections: SETRAM card + QR, request status, wilaya of inscription. Display-only |
| 15 | **Hébergement** | `demandesHebregement` | L · Em (no record) · Er · Ca · SC · G (no enrolment) | Read-only. The renewal POST is out of scope |
| 16 | **Two-factor authentication** | `getMfaStatus`, `generate`, `verifyToEnable`, `verifyToDisable` | Off · Enabling (secret + code) · On · Disabling · Submitting · Rejected code · Er · Offline | Under Profil, both platforms. Enabling shows the secret as QR and as a manual key, requires the code before the POST, and warns that MESRS has no recovery. Build is gated on one live capture (see below) |

## Dropped and merged official screens

The official app registers 25 routes. Mapping, so nothing disappears silently:

| Official route | In Progres 2.0 |
|---|---|
| `Login`, `MfaVerify` | Sign-in (one route, progressive steps) |
| CGU modal | CGU acceptance (a blocking screen, not a dismissible modal) |
| `Dashboard`, `Card`, `Profile` | Shell: Accueil, Cartes, Profil |
| `Examens`, `Controle` | Notes, segments Examens / Contrôle continu |
| `CoefExam` | Folded into Grade detail and Relevé |
| `Notes` | Relevé |
| `PlaningTable` | Emploi du temps |
| `Planing` | Planning examens |
| `Inscriptions` | Mes inscriptions |
| `Groupe` | Folded into Mes inscriptions (group and section belong to an enrolment) |
| `Qitus` | Quitus |
| `Dettes`, `CongeAcademique`, `AbsencesExclusion` | Situation administrative (segments) |
| `Setram`, `Transport` (ONOU) | Transport, sections |
| `Hebergement` | Hébergement (linked, unlike the official app) |
| `RecoursNoteExamen`, `RecoursNoteCc` | Grade detail's appeal block |
| `MfaSetup` | Two-factor authentication (enrolment reinstated by ADR 0006) |
| `Services` | Dropped — only a menu that opens Setram |
| `Resto`, `OnouServices` | Out of scope (ONOU) |
| `Passwordscreen` | Dropped — no MESRS endpoint; the official screen only alerts its own form values |

## Platform differences

| Capability | Web | Mobile |
|---|---|---|
| Saved copy after Session ended | No — cache wiped in every tab | Yes, read-only |
| Cached data while offline, signed in | Yes | Yes |
| Service-worker update prompt | Yes, a shell state | No |
| QR display | Yes | Yes, including in a Saved copy |
| Print (Relevé, Quitus) | Browser print | No |
| PDF export | No | No |
| Biometric unlock | No | No |
| Push notifications / deep links | No | No (out of v1) |

## Before build

- **2FA capture.** The build of Two-factor authentication waits on one live capture on the driver's own account: confirm `verifyToEnable` returns `{ valid, token }`, that the token really replaces the Credential, and what the wrong-code response is. Until then the screen is specified, not shippable.
- **QR contract.** The payload is the official app's `checkInscription/<dia.uuid>` and `checkTransport/<dia.uuid>` forms. Neither has been verified against a scanner; build to that, and record any divergence rather than guessing.
- **Uncaptured shapes.** Absences, exclusions, conges, dettes, transport, SETRAM and hébergement were `[]`/`null` in the only capture and stay permissive. Their empty states are the only states we can test until a student with records is available.
- **Layouts.** Accueil, Grade detail and Cartes are contested; comps live in Prototype the Home, grade-detail and Cartes layouts. The other thirteen inherit this document's structure.
