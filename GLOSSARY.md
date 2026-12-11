# Glossary

**Credential**:
The secret a student's sign-in yields, which proves to MESRS that requests come from that student. Only the web proxy or the phone's secure store ever holds it; app code never reads it.
_Avoid_: session, auth data

**Second factor**:
The six-digit code from the student's authenticator app that MESRS demands at sign-in alongside the password, when the account has two-factor on.
_Avoid_: OTP, MFA token

**Session identity**:
The non-secret facts a sign-in yields about the student (their identifiers, display name and when the sign-in expires), readable by the app on every platform.
_Avoid_: user data, token

**Enrollment**:
A student's registration for one academic year of one programme (MESRS calls it a `dia`), carrying the level, establishment, filière, group and the identifiers every academic query needs. A student can hold several; exactly one is selected at a time.
_Avoid_: DIA (in prose), dossier, inscription

**Session ended**:
The moment a student's sign-in stops being usable, because MESRS rejected the Credential, its expiry passed, or (on web) nobody used it for thirty minutes; the student is sent back to sign in.
_Avoid_: logout (a logout is the student ending the session on purpose)

**Appeal**:
A student's request that MESRS re-examine one grade they believe is wrong. Progres 2.0 files it from that grade and can neither edit nor withdraw it afterwards.
_Avoid_: recours, claim, contestation

**Appeal window**:
The dates during which MESRS accepts an Appeal for an exam grade. A continuous-assessment grade carries only a yes-or-no permission and no window.
_Avoid_: deadline, filing period

**Saved copy**:
The student's last-fetched data kept on their own phone, readable after a Session ended so they can still check their schedule and grades without signing in; only a logout or another student signing in removes it. The web client never keeps one.
_Avoid_: cache, offline data, snapshot

**Cookie mode**:
How the web client signs requests: the browser carries the Credential to the same-origin proxy, out of reach of app code.

**Token mode**:
How the mobile apps sign requests: the app attaches the Credential itself when calling MESRS directly.

**Demo mode**:
A client-side preview mode backed by realistic fictional fixture data, with zero requests to MESRS, no Credential, a persistent demo indicator, and writes disabled.
_Avoid_: guest mode, sandbox, mock mode

**Student card**:
The student's official identity card for one Enrollment, rendered on the official MESRS layout: name, first name, birth date and place, domain, filière, academic year, photo, the enrolment QR code and the Registration number.
_Avoid_: ID card, enrolment card (in prose)

**Registration number**:
The number MESRS assigns to one Enrollment and prints on the Student card (MESRS calls it `numeroInscription`). It differs from the matricule the student signs in with.
_Avoid_: matricule (for this number), inscription number

**Transport card**:
The university bus card for one Enrollment, on the official MESRS layout, carrying the transport QR code that campus scanners read.
_Avoid_: SETRAM card, bus pass

**SETRAM card**:
The tram card issued by SETRAM, carrying its own QR code; MESRS holds it only for some students, and a student without one is shown no such card.
_Avoid_: transport card, tram pass
