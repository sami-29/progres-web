# MESRS responses captured from a real session

Shape inventory of the authenticated surface, captured 2026-10-28 for authenticated
payload sizes and per-endpoint latency with your own account.
Raw material for tightening the `UnverifiedPayload` half of
[`mesrs.openapi.yaml`](../../packages/client/openapi/mesrs.openapi.yaml).

**Method.** `scripts/capture-mesrs.mjs`, one account, one session. Only that student's own `uuid`
and `dia` were requested; every POST was skipped, so nothing was mutated. Field *values* are not
reproduced below — only key names, JSON types and array lengths. The raw bodies stay outside the
repo, because they are personal data. Sizes and timings are in
[BENCHMARKS](../case-study/BENCHMARKS.md#authenticated-payloads-and-latency-mesrs-one-real-account).

**Reading the entries.**

- `array[N]` is the top-level length for this enrollment.
- Field lists are the union of keys across the array's elements; `(n/N)` marks a key absent from
some of them.
- `null` at the top level is the server's "no data" answer. `[]` and `null` are both used for empty,
so the client cannot treat one as the only empty case.
- `string` covers dates, numeric codes, Arabic/French labels and base64.

**What this settles, and what it does not.** Captured with real content: `/quitus` (24 fields,
including the five `sit_*` flags and their `sit_*_motif_rejet`), `/bannerInformations`,
`/configuration` (14 boolean flags plus `newsPageUrl`, `ttl`, `urlApiProgres`, `urlApiOnou`,
`urlApiTrans`, `urlApiResto` — the app reads its other hosts from here), `/wilayaInscription`
(a JSON string, not an object), and `/anneeAcademique/{yearId}/dia` (answered `null`, the documented
"no enrollment for that year"). Still unshaped, because this account has no data there and the
server answered `[]` or `null`: absences, exclusions, conges, dettes, transport, setram,
hebergement. Those seven need a student who actually has the records.

## R5 annee-academique-encours

`application/json`, gzip, 28 B decoded.

- `code`: string
- `id`: number

## R2 individu

`application/json`, br, 249 B decoded.

- `accepter_cgu`: boolean
- `dateNaissance`: string
- `id`: number
- `lieuNaissance`: string
- `lieuNaissanceArabe`: string
- `nomArabe`: string
- `nomLatin`: string
- `nss`: string
- `prenomArabe`: string
- `prenomLatin`: string

## R3 image

`image/jpeg;charset=UTF-8`, 6924 B. Not JSON.

```
/9j/4AAQSkZJRgABAgAAAQABAAD/2wBDAAgGBgcG…
```

## R4 dias

`application/json`, br, 6574 B decoded.

Top level: array[6].

- `anneeAcademiqueCode`: string
- `anneeAcademiqueId`: number
- `codeNiveau`: string
- `etablissementId`: number
- `id`: number
- `individuDateNaissance`: string
- `individuLieuNaissance`: string
- `individuLieuNaissanceArabe`: string
- `individuNomArabe`: string
- `individuNomLatin`: string
- `individuPrenomArabe`: string
- `individuPrenomLatin`: string
- `llEtablissementArabe`: string
- `llEtablissementLatin`: string
- `niveauId`: number
- `niveauLibelleLongAr`: string
- `niveauLibelleLongLt`: string
- `numeroInscription`: string
- `ofLlDomaine`: string
- `ofLlDomaineArabe`: string
- `ofLlFiliere`: string
- `ofLlFiliereArabe`: string
- `ofLlSpecialite`: string | null
- `ofLlSpecialiteArabe`: string | null
- `ouvertureOffreFormationId`: number
- `refLibelleCycle`: string
- `refLibelleCycleAr`: string
- `situationId`: number
- `uuid`: string

## A10 dia-annee

`application/json`, gzip, 4 B decoded.

Top level: `null` (the server's empty payload).

## R7 periodes

`application/json`, br, 557 B decoded.

Top level: array[2].

- `code`: string
- `id`: number
- `libelleLongAr`: string
- `libelleLongArCycle`: string
- `libelleLongArNiveau`: string
- `libelleLongFrCycle`: string
- `libelleLongFrNiveau`: string
- `libelleLongLt`: string
- `rang`: number

## R6 groups

`application/json`, br, 253 B decoded.

Top level: array[2].

- `id`: number
- `nomGroupePedagogique`: string
- `nomSection`: string
- `periodeId`: number
- `periodeLibelleLongLt`: string

## R11 emploi

`application/json`, gzip, 2 B decoded.

Top level: array[0].

_Empty array._

## R8 examens

`application/json`, br, 7197 B decoded.

Top level: array[25].

- `dateExamen`: string
- `duree`: number
- `heureDebut`: string
- `libellePeriode`: string
- `libellePeriodeAr`: string
- `libelleSalle`: null
- `mcLibelleAr`: string
- `mcLibelleFr`: string
- `typeSession`: string

## R13 coefficients

`application/json`, br, 3779 B decoded.

Top level: array[14].

- `coefficientControleContinu`: number
- `coefficientControleIntermediaire`: number
- `coefficientExamen`: number
- `mcLibelleAr`: string
- `mcLibelleFr`: string
- `periodeLibelleAr`: string
- `periodeLibelleFr`: string

## R16 notes-examens

`application/json`, br, 6391 B decoded.

Top level: array[14].

- `autorisationDemandeRecours`: boolean
- `dateDebutDepotRecours`: string
- `dateLimiteDepotRecours`: string
- `id`: number
- `idPeriode`: number
- `id_dia`: number
- `mcLibelleAr`: string
- `mcLibelleFr`: string
- `noteExamen`: number
- `planningSessionId`: number
- `planningSessionIntitule`: string
- `rattachementMcCoefficient`: number
- `rattachementMcId`: number
- `recoursAccorde`: null | boolean
- `recoursDemande`: null | boolean

## R17 notes-cc

`application/json`, br, 5333 B decoded.

Top level: array[15].

- `absent`: boolean
- `apCode`: string
- `autorisationDemandeRecours`: boolean
- `id`: number
- `id_dia`: number
- `llPeriode`: string
- `llPeriodeAr`: string
- `note`: number | null
- `observation`: string | null
- `rattachementMcMcLibelleAr`: string
- `rattachementMcMcLibelleFr`: string
- `recoursAccorde`: null | boolean
- `recoursDemande`: null | boolean

## R14 bilans-periode

`application/json`, br, 4560 B decoded.

Top level: array[2].

- `bilanUes`: array<object>
- `creditAcquis`: number
- `id`: number
- `moyenne`: number
- `moyenneSemestre`: number
- `moyenneSn`: number
- `niveauLibelleLongAr`: string
- `niveauLibelleLongLt`: string
- `periodeLibelleAr`: string
- `periodeLibelleFr`: string

Nested in the first element:

- `bilanUes`: array[4]
  - [4 items]
    - `bilanMcs`: array<object>
    - `credit`: number
    - `creditAcquis`: number
    - `id_bilan_session`: number
    - `moyenne`: number
    - `ueLibelleAr`: string
    - `ueLibelleFr`: string
    - `ueNatureLcAr`: string
    - `ueNatureLcFr`: string

## R15 bilan-annuel

`application/json`, gzip, 147 B decoded.

Top level: array[1].

- `creditAcquis`: number
- `moyenne`: number
- `typeDecisionLibelleAr`: string
- `typeDecisionLibelleFr`: string

## A29 quitus

`application/json`, br, 810 B decoded.

Top level: array[1].

- `anneeAcademiqueCode`: string
- `anneeAcademiqueId`: number
- `llEtablissementArabe`: string
- `llEtablissementLatin`: string
- `niveauLibelleLongAr`: string
- `niveauLibelleLongLt`: string
- `ofLlDomaine`: string
- `ofLlDomaineArabe`: string
- `ofLlFiliere`: string
- `ofLlFiliereArabe`: string
- `ofLlSpecialite`: string
- `ofLlSpecialiteArabe`: string
- `refLibelleCycle`: string
- `refLibelleCycleAr`: string
- `sit_bc`: boolean
- `sit_bc_motif_rejet`: null
- `sit_bf`: null
- `sit_bf_motif_rejet`: null
- `sit_brs`: null
- `sit_brs_motif_rejet`: null
- `sit_dep`: null
- `sit_dep_motif_rejet`: null
- `sit_ru`: null
- `sit_ru_motif_rejet`: null

## A30 absences

`application/json`, gzip, 2 B decoded.

Top level: array[0].

_Empty array._

## A31 exclusions

`application/json`, gzip, 2 B decoded.

Top level: array[0].

_Empty array._

## A32 conges

`application/json`, gzip, 2 B decoded.

Top level: array[0].

_Empty array._

## A34 dettes

`application/json`, gzip, 4 B decoded.

Top level: `null` (the server's empty payload).

## R9 transport

`application/json`, gzip, 4 B decoded.

Top level: `null` (the server's empty payload).

## A18 setram

`application/json`, gzip, 4 B decoded.

Top level: `null` (the server's empty payload).

## A33 wilaya-inscription

`application/json`, gzip, 4 B decoded.

Top level: `string`.

## R12 hebergement

`application/json`, gzip, 4 B decoded.

Top level: `null` (the server's empty payload).

## A35 banner

`application/json`, br, 208 B decoded.

Top level: array[1].

- `id`: number
- `titleFr`: string
- `titleEn`: string
- `titleAr`: string
- `descriptionFr`: string
- `descriptionEn`: string
- `descriptionAr`: string
- `url`: string
- `image`: string

## A1 configuration

`application/json`, br, 413 B decoded.

- `option1`: boolean
- `option2`: boolean
- `option3`: boolean
- `option4`: boolean
- `option5`: boolean
- `option6`: boolean
- `option7`: boolean
- `option8`: boolean
- `option9`: boolean
- `option10`: boolean
- `option11`: boolean
- `option12`: boolean
- `option13`: boolean
- `option14`: boolean
- `newsPageUrl`: string
- `ttl`: number
- `urlApiProgres`: string
- `urlApiOnou`: string
- `urlApiTrans`: string
- `urlApiResto`: string

## Q1 qitus-legacy

Not captured — 0: curl: (6) Could not resolve host: quittance.mesrs.dz

