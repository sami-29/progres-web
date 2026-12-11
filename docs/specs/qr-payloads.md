# QR payloads

Cartes (`/{locale}/cartes`) shows three codes. Each payload is a **path built from the enrolment's
own uuid** (`dia.uuid`), not the student's uuid and not a URL. The forms come from the official
WebEtu app's bundle; none has been verified against a scanner yet.

## The three forms

| Code | Payload | Source | Evidence | Open |
|---|---|---|---|---|
| Enrolment | `/checkInscription/<uuid>` | official app, screen literal at `decompiled.js:740219` (`/checkInscription/<dia.uuid>`) | **verified** as a bundle literal; **not verified** against a scanner | scanner check |
| Transport | `/checkTransport/<uuid>` | official app, `decompiled.js:741930` (`/checkTransport/<dia.uuid>`) | **verified** as a bundle literal; **not verified** against a scanner | scanner check |
| Accommodation | `checkHebergement/<uuid>` | official app, `decompiled.js:741062` | **guess**: the literal carries **no leading slash** and its argument was not captured. The build passes the enrolment's uuid because that is the only input the screen has. | scanner check |

Evidence levels are the notes' vocabulary (`notes/official-app-navigation.md` §2.1,
`notes/progres-2.0/04-screens-and-comps.md`): **verified** means a primary source says it,
**inferred** means reasoned from a source, **guess** means no source confirms it.

## What the build emits

`packages/hooks/src/cards.ts` (the one builder; the fix pass that removed the web copy moved
it here):

```ts
inscriptionPayload(uuid)   // `/checkInscription/${uuid}`
transportPayload(uuid)     // `/checkTransport/${uuid}`
accommodationPayload(uuid) // `checkHebergement/${uuid}`
```

The leading slash of the enrolment form is part of the official literal. The merged Accueil
screen omitted it before this ticket; #37 corrected the builder, so Accueil now shows the same form.

A **missing uuid produces no payload**. The screen says the code is unavailable rather than
inventing one; `Cartes` never renders a QR for an enrolment whose `uuid` is `null`.

## The pending scanner check

No code has been read by a scanner. When one is available, scan: (1) the enrolment code, (2) the
transport code, (3) the accommodation code. Record which scanner/verifier was used and what it
reported, then update this table:

- If a form is accepted, change its evidence to **verified against a scanner**.
- If a form is rejected, record the observed form and change the code in `packages/hooks/src/cards.ts`; do not "fix" a
  payload by guessing another path.

The accommodation form is the one most likely to change: the missing slash and the uncaptured
argument are both unexplained by the bundle.
