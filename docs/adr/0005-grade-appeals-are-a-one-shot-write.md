# An appeal is a one-shot write with a fixed French motive and no retry

Progres 2.0 ships both grade appeals — exam and continuous assessment — on web and mobile. MESRS offers no endpoint to read back or withdraw an appeal, no evidence of idempotency, and takes the motive as a URL segment that the official app fills with its localized label. We send one fixed French label per motive whatever the student's locale (the app displays its own localized wording), ask for confirmation before sending, and count only a 2xx as sent. A network failure or 5xx leaves the grade in an unconfirmed state whose retry the student must press deliberately, warned that it may file a second appeal; nothing is queued or retried automatically. The appeal affordance is gated on the grade row's own flags: `autorisationDemandeRecours` (MESRS allows an appeal) and `recoursDemande` (one is already on file). After a 2xx the grade keeps a local "appeal sent" marker and its action stays disabled until the next grades refetch supplies `recoursDemande`.

## Considered Options

- **Sending the localized motive, as the official app does.** Rejected: the server appears to store the motive as free text (the official app sends Arabic, French and English labels), so a fixed value loses nothing, and a wire value that changes with the phone's language makes the appeal record inconsistent and untestable.
- **An internal code (`motif1`/`motif2`).** Rejected: nothing shows MESRS accepts codes; the official app sends text.
- **Free-text motive.** Rejected: unvalidatable text typed under deadline pressure widens what reaches MESRS, and the two fixed motives are what students are actually offered.
- **Automatic retry or an offline write queue.** Rejected: a retry may file a second appeal the student never saw confirmed, possibly after the window closed.
- **Optimistic success, reconciled later.** Rejected: it would tell a student their grade is being reconsidered when it may not be.
- **Gating on the deposit dates.** Rejected as the primary gate: `dateDebutDepotRecours`/`dateLimiteDepotRecours` exist in our spec but not in the official app, so we cannot rely on them arriving. They are used for display and an extra block when present; the row flags are the gate.

## Consequences

- The two French labels are the ones the official app ships: `Absence de la note de l'examen` and `erreur de notation`, sent without the accidental trailing space and URL-encoded once. The English and Arabic wordings are ours to write in the i18n catalog and never reach the wire.
- The web proxy's allowlist gains `POST` for exactly the two appeal paths (no request body — every argument is a path segment). CSRF rests on the `__Host-` `SameSite=Strict` cookie plus the exact-`Origin` check from ADR 0001/0003; no new machinery.
- The OpenAPI `motif` parameter becomes an enum of the two fixed labels; `NoteExamen` and `NoteCc` gain `recoursDemande` and `recoursAccorde`. The two operations stay `x-evidence: inferred` for their response body and for whether MESRS stores the motive as free text; the path itself is confirmed against the bytecode (a 7-argument concat ending at `{motif}`).
- The "appeal sent" marker lives in the Query cache, so on mobile it survives a session end inside the Saved copy (ADR 0004). Clearing web storage or reinstalling loses it; `recoursDemande` on the next fetch is the durable truth.
- Writes are never served from the Saved copy: with no connection the action is disabled and says so, rather than promising something that will be sent later.
- The success toast shows our own localized confirmation, never the upstream response text the official app displays.
