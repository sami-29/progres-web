# Progres 2.0 ships three destinations and sixteen screens, each with a fixed state set

The screen inventory lives in [`docs/specs/screen-inventory.md`](../specs/screen-inventory.md). Progres 2.0 keeps the official app's three-destination shell — **Accueil**, **Cartes**, **Profil** — on mobile (the web shell has four, see the amendments below), with Accueil's flat fourteen-card grid regrouped into Études, Situation administrative and Services, and every workflow pushed above it. That yields sixteen navigable destinations: two auth screens, three destinations, Mes inscriptions, five academic screens, Situation administrative, Quitus, two service screens and Two-factor authentication. One row is one route on web or stack screen on mobile; dialogs and sheets are states of their parent.

Every query-backed screen declares the same minimum set: **Loading**, **Empty**, **Error**, **Cached**, **Saved copy** (mobile only) and **Gated** where a named condition applies. Cached and Saved copy are deliberately two states: one asks the student to reconnect, the other to sign in again, and only the Saved copy disables every write. The official app's six academic screens become five: exam and continuous-assessment grades merge into Notes, coefficients move into Grade detail, and the transcript becomes Relevé, while the timetable and exam schedule stay separate. Two-factor enrolment and disabling come back into scope, amending ADR 0003.

## Considered Options

- **A five-destination shell (Accueil, Emploi, Notes, Cartes, Profil).** Rejected: it invents structure the official app does not have, makes Cartes compete with features it is not, and splits the web navigation from the mobile one for one saved tap. Amended for the web below.
- **Keep the official flat fourteen-card grid.** Rejected: fourteen undifferentiated cards are a menu, not a hierarchy, and grouping them into three named groups costs no destination.
- **Keep the official six academic screens.** Rejected: exam grades, CC grades and coefficients are three screens for one module, and the student asks one question.
- **One cached-data state on both platforms.** Rejected: what the student can do differs, and so does the copy.
- **Comp the contested layouts before resolving.** Rejected: comps are assets, not the decision; they belong to a prototype ticket (#23).
- **Keep two-factor enrolment out.** Reversed: the three endpoints exist and the official app uses them; the cost is one screen and a Credential rotation the seam can carry.
- **A password-change screen.** Rejected: MESRS exposes no password endpoint; the official app's screen only alerts its own form values.

## Consequences

- Web serves one prerendered route per screen under `/{locale}/`; mobile is three tabs with a single stack above them, and a pushed screen returns to the tab it came from. The web's destinations are the amendment's.
- The year selection is one persisted value, shown as year + filière in the app bar of every academic screen and in Mes inscriptions, and it is part of the Query key, so switching years is a cache miss rather than stale data.
- Cartes fires no query: its three QR payloads come from the cached enrolment, so it works offline and inside a Saved copy.
- Coefficients render in Grade detail and Relevé; group and section render in Mes inscriptions. Neither gets a screen.
- The state set is a review criterion: a screen missing one of its declared states does not pass review, and a failed refetch over cached data must never render as Error.
- Two-factor authentication adds three operations to the proxy allowlist; the proxy replaces the `__Host-` cookie when `verifyToEnable` returns a token, and mobile rewrites secure storage. Its build waits on one live capture confirming the token rotation.
- No screen exports a PDF. Relevé and Quitus print through the browser on web; mobile has no export.
- Out of scope: password change, biometric unlock, push notifications, ONOU meals and deposits, and the residence renewal POST.
- The seven endpoints that answered `[]`/`null` in the only capture — absences, exclusions, conges, dettes, transport, SETRAM, hébergement — ship with permissive shapes and untested non-empty states.
- Choosing a year is a device-local preference, not a write to MESRS, so a Saved copy allows it. The Saved copy disables only writes that reach MESRS: the year chooser stays usable offline, and the choice persists on the phone.

## Amendment: the web shell has five destinations (2026-12-03, #95)

The web shell's destinations are **Accueil**, **Emploi du temps**, **Notes**, **Cartes** and **Plus**. On a phone they are a bar fixed to the bottom of the screen, and on a wide screen they are the header navigation. **Plus** is a new web route that lists the remaining screens in Accueil's grouped rows: Planning examens, Relevé, Situation administrative, Quitus, Mes inscriptions, Transport, Hébergement and Profil. Two-factor authentication is still reached from Profil, and grade detail belongs to Notes. The header is one line. The ministry's name stays on Connexion, the terms page and the page metadata.

We changed this because Emploi du temps and Notes are the two screens a student opens most, and on the web both sat a scroll down Accueil: the header offered only Accueil, Cartes and Profil. For the web this reverses the rejection of a five-destination shell above, with Plus where that proposal had Profil, so that every other screen is listed in one place.

Mobile keeps its three destinations (Accueil, Cartes, Profil) and its current screens for now, so the two platforms differ until a follow-up brings the change to the app.

Plus reads nothing, so it declares no state set. The page is prerendered and ships no island of its own.

## Amendment: one year picker, no read-only wording on the web (2026-12-09)

Every year-dependent web screen carries the same year picker under its title, and it stays on screen for a past year. The "read-only" chip and the "Back to the current year" box are gone. A past year is still never refetched and files no appeal; the Gated state keeps that rule in the state resolver, it just no longer draws a box. Switching year dims the screen's data region (inert, `aria-busy`, a small spinner) until the new data lands, and every screen draws Loading, Empty and Error through one shared view, with an error boundary around the body so a render error shows Error with a retry. Mobile keeps its read-only wording for now.

## Amendment: the web shell has four destinations; Plus is removed (2026-12-09)

The web shell's destinations are **Accueil**, **Emploi du temps**, **Notes** and **Cartes**. **Plus** and its route are gone, with no redirect. Accueil lists what Plus listed, after today's classes, the next exam and the announcements: Planning examens, Relevé, Situation administrative, Quitus, Mes inscriptions, Transport, Hébergement, and Profil on its own row. The three screens that have a tab (Emploi du temps, Notes, Cartes) are not listed again, a group of one row has no heading, and every listed screen sits under Accueil, so its tab is the highlighted one. Two-factor authentication still follows Profil, and grade detail still belongs to Notes.

We changed this because the Reddit feedback pass emptied Accueil: the student card moved to Cartes and the services list went. Plus was only a list of links and nothing else, so a tab bar item and a page existed to hold what Accueil now has room for. Four tabs also leave each one wider on a 360 px phone. The service rows read nothing, so the page prerenders them beside the Accueil island, outside it, and no script ships for them; Accueil's page weight stays inside the 48 KiB median budget.

Mobile is unchanged: three destinations, and its screens keep their current parents.

This supersedes the Plus half of the 2026-12-03 amendment above. Its reasoning for putting Emploi du temps and Notes in the web shell stands.
