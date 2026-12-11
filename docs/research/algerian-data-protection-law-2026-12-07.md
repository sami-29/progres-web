# Algerian Data Protection & Cybercrime Law Analysis for Progres 2.0

**Date:** 2026-12-07  
**Scope:** Primary-source legal research on Algerian data protection law (**Loi n° 18-07**, as amended by **Loi n° 25-11**) and cybercrime law (**Code pénal, Art. 394 bis – 394 noniès**, as amended by **Loi n° 24-06**, and **Loi n° 09-04**) as applied to Progres 2.0's architecture ([GLOSSARY.md](../../GLOSSARY.md), [ADR 0001](../adr/0001-web-proxy-and-session-handling.md)).

> **Disclaimer:** This document is technical-legal research compiled from official Algerian statutory texts for internal architectural risk assessment. **It is not formal legal advice.** Algerian data protection enforcement (especially following the July 2025 amendment, Loi n° 25-11) is evolving, and administrative practice by the ANPDP is not fully published. Before operating any public hosted service handling Algerian student data, consult a licensed Algerian lawyer (*avocat*) specializing in ICT and data protection law.

---

## Primary Sources Consulted

All statutory citations below are verified directly against official texts published in the *Journal Officiel de la République Algérienne Démocratique et Populaire* (JORADP):

1. **Loi n° 18-07 du 25 Ramadhan 1439 correspondant au 10 juin 2018** relative à la protection des personnes physiques dans le traitement des données à caractère personnel — *JORADP n° 34 du 10 juin 2018, pp. 10–20* (`https://www.joradp.dz/FTP/JO-FRANCAIS/2018/F2018034.pdf`).
2. **Loi n° 25-11 du 28 Moharram 1447 correspondant au 24 juillet 2025** modifiant et complétant la loi n° 18-07 du 10 juin 2018 — *JORADP n° 48 du 24 juillet 2025, pp. 14–18* (`https://www.joradp.dz/FTP/JO-FRANCAIS/2025/F2025048.pdf`).
3. **Ordonnance n° 66-156 du 8 juin 1966 portant Code pénal** (Section 7 bis, *Des atteintes aux systèmes de traitement automatisé de données*, Art. 394 bis à 394 noniès):
   - Introduced by **Loi n° 04-15 du 10 novembre 2004** — *JORADP n° 71 du 10 novembre 2004, p. 10* (`https://www.joradp.dz/FTP/JO-FRANCAIS/2004/F2004071.pdf`).
   - Penalties amended by **Loi n° 24-06 du 28 avril 2024** — *JORADP n° 30 du 30 avril 2024, pp. 18–19* (`https://www.joradp.dz/FTP/JO-FRANCAIS/2024/F2024030.pdf`).
4. **Loi n° 09-04 du 5 août 2009** portant règles particulières relatives à la prévention et à la lutte contre les infractions liées aux technologies de l'information et de la communication — *JORADP n° 47 du 16 août 2009, pp. 4–7* (`https://www.joradp.dz/FTP/JO-FRANCAIS/2009/F2009047.pdf`).
5. **Autorité Nationale de Protection des Données à Caractère Personnel (ANPDP)** — Established by Loi n° 18-07, Art. 22; members appointed by Décret présidentiel n° 22-187 and installed on **11 August 2022**; the one-year transitional compliance window (Loi n° 18-07, Art. 75) expired on **11 August 2023**. Official portal: `https://www.anpdp.dz`.

---

## Executive Summary

- **Cookie mode (hosted web proxy on Cloudflare Workers) carries high statutory exposure under Loi n° 18-07 / 25-11.** Even though the proxy is stateless and does not log bodies or persist student data to disk, relaying and transforming credentials and student records almost certainly constitutes **processing (*traitement*)** under Art. 3, makes the operator a **controller (*responsable du traitement*)**, triggers **ANPDP prior declaration** (Art. 12), **DPO appointment** (Art. 41 bis, added by Loi 25-11), **register and automated logbook duties** (Art. 41 bis 2–3, added by Loi 25-11), and **cross-border transfer restrictions** (Art. 44) because Cloudflare Workers execute outside Algeria. Non-compliance carries **criminal penalties** (1–5 years' imprisonment and fines up to 1,000,000 DA under Art. 56 and Art. 67).
- **Token mode (mobile app calling MESRS directly) eliminates almost all Loi n° 18-07 / 25-11 exposure for the developer.** When student data flows strictly between the student's phone and `api-webetu.mesrs.dz` (with the Saved copy kept only on-device and no developer-side telemetry collecting personal data), the developer performs no *traitement*, and the student's own use falls under the personal/domestic exemption (Art. 6(1)).
- **Cybercrime law (Penal Code Art. 394 bis – 394 noniès) requires fraudulent intent (*frauduleusement*).** A student accessing their own account with their own valid credentials via a third-party client is not *per se* committing unauthorized access. However, because MESRS is a public body (*organisme/établissement de droit public*), **Art. 394 quinquies** (as amended by Loi n° 24-06) escalates any Section 7 bis offense targeting it to **2–10 years' imprisonment** — making strict adherence to authorized endpoints, rate discipline, and non-disruption essential.

---

## 1. Loi n° 18-07 (2018) as Amended by Loi n° 25-11 (2025)

### 1.1 What Loi n° 25-11 (24 July 2025) Actually Changed

Contrary to some secondary blog summaries, reading the official JORADP text (*JORADP n° 48 du 24 juillet 2025, pp. 14–18*) confirms that **Loi n° 25-11 did NOT amend Art. 12 (prior declaration), Art. 44–45 (general cross-border transfers), or Art. 54–74 (criminal penalties)**. Those provisions remain verbatim from Loi n° 18-07.

What Loi n° 25-11 **did** add/modify:
- **Art. 2** (amending Art. 3 & Art. 6): Added definitions of *données biométriques*, *profilage*, *pseudonymisation*, *autorité compétente*, *violation des données à caractère personnel*, and *organisation internationale*; narrowed Art. 6 exclusions by removing criminal/judicial data (moving it into the new Titre V bis).
- **Art. 3** (adding Art. 27 bis): Created **ANPDP regional poles (*pôles régionaux*)** for control and audit.
- **Art. 4** (adding Art. 41 bis & Art. 41 bis 1): Made the designation of a **Data Protection Officer (*délégué à la protection des données à caractère personnel*)** mandatory for controllers, with contact details communicated to ANPDP.
- **Art. 5** (adding Art. 41 bis 2 & Art. 41 bis 3): Required both controllers and processors to keep a **register of processing activities (*registre des activités de traitement*)** and an **automated logbook of processing operations (*carnet automatisé des opérations de traitement*)**.
- **Art. 6** (adding Titre V bis, Art. 45 bis – 45 bis 14): Added a dedicated framework for law-enforcement/judicial data processing (including DPIA in Art. 45 bis 6 and 5-day breach notification in Art. 45 bis 8). *Note:* Art. 41 bis 1 (which applies generally to all DPOs) cross-references Art. 45 bis 6 for DPIA advisory duties, creating an interpretive ambiguity as to whether Art. 45 bis 6–11 apply beyond law-enforcement authorities.
- **Art. 7**: Repealed Art. 10 and Art. 11 of Loi n° 18-07 (replaced by Art. 45 bis and Art. 45 bis 1).

---

### 1.2 Does a Stateless Reverse Proxy Count as *Traitement* (Processing)?

**Yes — very likely.**

Under **Loi n° 18-07, Art. 3** (*JORADP n° 34/2018, p. 11*):
- **« Données à caractère personnel »**: *"toute information, quel qu'en soit son support, concernant une personne identifiée ou identifiable [...] d'une manière directe ou indirecte, notamment par référence à un numéro d'identification ou à un ou plusieurs éléments spécifiques de son identité physique, physiologique, génétique, biométrique, psychique, économique, culturelle ou sociale."*  
  Student credentials, student ID/matricule, full name, photo, Enrollment details, and grades are unambiguously personal data. *(Note: a standard student photo is personal data, but under Loi n° 25-11 Art. 2 / amended Art. 3, it only becomes "données biométriques" if subjected to a "traitement technique spécifique" enabling unique identification, which Progres 2.0 does not perform.)*
- **« Traitement des données à caractère personnel »**: *"toute opération ou tout ensemble d'opérations effectués à l'aide de moyens ou de procédés automatisés ou non et appliquées à des données à caractère personnel, telles que la collecte, l'enregistrement, l'organisation, la conservation, l'adaptation ou la modification, l'extraction, la consultation, l'utilisation, la **communication par transmission**, la diffusion ou toute autre forme de mise à disposition, le rapprochement ou l'interconnexion, ainsi que le verrouillage, le cryptage, l'effacement ou la destruction."*

Absence of disk persistence or body logging does **not** remove an operation from Art. 3. In Cookie mode ([ADR 0001](../adr/0001-web-proxy-and-session-handling.md)), the hosted Worker:
1. **Collects / receives** the student's username, password, optional Second factor, and MESRS JWT in plaintext inside Worker memory;
2. **Extracts and modifies/adapts** the upstream login payload (stripping the JWT into `__Host-progres_session`, rewriting `expirationDate` from the JWT `exp`, and translating the cookie back into an `Authorization` header on every request);
3. **Hashes and stores in memory** the client IP + submitted username in an in-isolate `Map` for login rate-limiting (still personal/pseudonymized data under Art. 3 as amended by Loi n° 25-11);
4. **Communicates by transmission** personal academic data (grades, photo, enrollment, identity) from `api-webetu.mesrs.dz` to the student's browser.

**Territorial scope & the "transit" carve-out (Art. 4 & Art. 53):**
- **Art. 4(1)** (*JORADP n° 34/2018, p. 12*): Applies whenever the controller is established in Algeria (*"exerce une activité sur le territoire algérien dans le cadre d'une installation, quelle que soit sa forme juridique"*).
- **Art. 4(2)**: Applies when a foreign-established controller uses automated or non-automated means located in Algeria, *"à l'exclusion des traitements qui ne sont utilisés qu'à des fins de transit sur le territoire national."* This narrow transit exception applies **only** to foreign controllers whose data merely transits *through* Algeria; it does **not** exempt an Algerian-established operator running a reverse proxy abroad.
- **Art. 53** (*JORADP n° 34/2018, p. 19*): Grants Algerian criminal courts **extraterritorial jurisdiction** over Loi n° 18-07 offenses committed *outside* Algeria by an Algerian national, a foreigner domiciled in Algeria, or an Algerian legal entity.

---

### 1.3 Controller (*Responsable du traitement*) vs. Processor (*Sous-traitant*) & Consent

Under **Loi n° 18-07, Art. 3** (*JORADP n° 34/2018, p. 11*):
- **« Responsable du traitement »**: *"personne physique ou morale, publique ou privée ou toute autre entité qui, seule ou conjointement avec d'autres, détermine les finalités et les moyens du traitement de données."*
- **« Sous-traitant »**: *"toute personne physique ou morale, publique ou privée ou toute autre entité qui traite des données à caractère personnel pour le compte du responsable du traitement."*

For a hosted Progres 2.0 web proxy:
- The operator is **not** a *sous-traitant* of MESRS: there is no contract or written instruction from MESRS as required by **Art. 39**.
- Because the operator independently defines the purpose (providing an alternative web UI) and technical means (Cloudflare Workers, cookie translation, allowlist, rate-limiting), the operator would almost certainly be classified as an independent **responsable du traitement**, with Cloudflare acting as the operator's **sous-traitant** (triggering **Art. 39** written-contract and security-vetting duties).

**Does voluntary student login satisfy Consent (Art. 7)?**
- **Art. 7** (*JORADP n° 34/2018, p. 12*) requires *"le consentement exprès de la personne concernée"* (retractable at any time), defined in Art. 3 as *"toute manifestation de volonté, en connaissance de cause."* Art. 7 also permits processing necessary for *"l'exécution d'un contrat auquel la personne concernée est partie ou à l'exécution de mesures précontractuelles prises à la demande de celle-ci."*
- However, valid consent requires prior **information (Art. 32)** (*JORADP n° 34/2018, p. 16*): the controller must expressly inform the student of (i) controller identity, (ii) processing purposes, (iii) recipients, rights of access/rectification/opposition, and **any transfer of data abroad**, plus (iv) an open-network security warning (Art. 32 al. 3).
- **Crucially:** Even perfect Art. 7 consent and Art. 32 notice **do NOT exempt a controller from ANPDP prior declaration (Art. 12), DPO appointment (Art. 41 bis), or register/logbook duties (Art. 41 bis 2–3).**

---

### 1.4 Prior Declaration / Authorization & Loi n° 25-11 Governance Duties

1. **Prior declaration — Art. 12–16** (*JORADP n° 34/2018, pp. 13–14*):
   - **Art. 12:** *"Nonobstant toute disposition législative contraire, toute opération de traitement des données à caractère personnel, est soumise à une déclaration préalable à l'autorité nationale ou à son autorisation."*
   - **Art. 13–14:** Filed with ANPDP (electronically via `anpdp.dz`), detailing controller identity, purposes, data categories, recipients, **foreign transfers (Art. 14(5))**, retention period, security measures, and subcontracting (Art. 14(9)). ANPDP issues a *récépissé* within 48 hours.
   - **Art. 17 & Art. 20 (Escalation to Prior Authorization):** Within 10 days of a declaration, if ANPDP considers the processing poses *"des dangers manifestes"* to privacy or fundamental rights, it can require **prior authorization** (2-month decision window, extendable by 2 months; silence = rejection).
2. **DPO (*Délégué à la protection des données*) — Art. 41 bis** (*Loi n° 25-11, Art. 4; JORADP n° 48/2025, p. 15*):
   - Every *responsable du traitement* must designate a DPO based on specialized legal/practical data protection knowledge and notify ANPDP of their contact details. (One DPO may serve multiple controllers depending on organizational size/structure.)
3. **Register & Automated Logbook — Art. 41 bis 2 & 41 bis 3** (*Loi n° 25-11, Art. 5; JORADP n° 48/2025, pp. 15–16*):
   - **Art. 41 bis 2:** Controller and processor must maintain a *registre des activités de traitement* (paper or electronic, available to ANPDP on demand).
   - **Art. 41 bis 3:** Controller and processor must each maintain a **carnet automatisé des opérations de traitement** (automated logbook) covering at least collection, extraction, consultation, use, communication by transmission, etc., recording motifs, date/time, and—where possible—the identity of the person who used/consulted/disclosed the data and recipients.
   - **Direct architectural tension:** Progres 2.0's stateless proxy intentionally avoids logging user identities or request bodies to maximize privacy ([ADR 0001](../adr/0001-web-proxy-and-session-handling.md)). If the operator is legally a *responsable du traitement*, this privacy-minimizing design collides directly with Art. 41 bis 3's logging mandate.

---

### 1.5 Cross-Border Data Transfers (Art. 44 & Art. 45) — Cloudflare Workers

**Art. 44** (*JORADP n° 34/2018, p. 18*; unchanged by Loi n° 25-11):
> *« Le responsable d'un traitement ne peut transférer, les données à caractère personnel vers un Etat étranger, que **sur autorisation de l'autorité nationale**, conformément aux dispositions de la présente loi et que si cet Etat assure un **niveau de protection suffisant** de la vie privée et des libertés et droits fondamentaux des personnes [...]. »*
>
> *« **Il est interdit, dans tous les cas**, de communiquer ou de transférer des données à caractère personnel vers un pays étranger, lorsque ce transfert est susceptible de porter atteinte à la sécurité publique ou aux intérêts vitaux de l'Etat. »*

**Impact on Cloudflare Workers:**
- Standard Cloudflare Workers execute on Cloudflare's global edge PoPs outside Algeria (typically routed to European or other international data centers). Routing Algerian student credentials and MESRS academic records through foreign servers is very likely classified as a **transfert vers un Etat étranger** under Art. 44, even if data is only held transiently in RAM.
- **Art. 45 Derogation — Express Consent** (*JORADP n° 34/2018, p. 18*):
  - **Art. 45(1°)** allows transfer to a non-adequate country *"si la personne concernée a consenti expressément à leur transfert"* (and **Art. 45(2°)(d)** if necessary for executing a contract with the data subject).
  - **Legal uncertainty requiring an Algerian lawyer:** The statutory text of Art. 45 begins *"Par dérogation aux dispositions de l'article 44..."*, which on its face could derogate from both adequacy and prior authorization. However, in administrative practice, ANPDP has treated foreign hosting/cloud transfers strictly and requires disclosure in the Art. 14(5) declaration and/or formal transfer authorization via `anpdp.dz`. Moreover, **Art. 44 al. 3** (transfers affecting public security or vital state interests) is an absolute bar that **cannot** be waived by student consent; whether mass routing of MESRS university portal credentials through foreign infrastructure could be argued to implicate state/public-sector interests is an open enforcement risk.

---

### 1.6 Administrative & Criminal Penalties (Titre VI, Art. 46–74)

All provisions below are from **Loi n° 18-07** (*JORADP n° 34/2018, pp. 19–20*; unchanged by Loi n° 25-11):

| Provision | Violation | Penalty |
|---|---|---|
| **Art. 46** | General non-compliance | Administrative: warning, formal notice, suspension (up to 1 yr) or permanent withdrawal of declaration/authorization, fine. |
| **Art. 47** | Refusing Art. 32/34/35/36 rights or failing Art. 4/14/16 notifications | Administrative fine of **500,000 DA** (recidivism → criminal Art. 64). |
| **Art. 54** | Violating Art. 2 (human dignity, privacy, honor) | **2–5 years** imprisonment + **200,000–500,000 DA**. |
| **Art. 55** | Processing without Art. 7 consent / despite opposition | **1–3 years** imprisonment + **100,000–300,000 DA**. |
| **Art. 56** | **Processing without Art. 12 prior declaration/authorization** (or false declaration) | **2–5 years** imprisonment + **200,000–500,000 DA**. |
| **Art. 59** | Collecting personal data by fraudulent, unfair, or illicit means | **1–3 years** imprisonment + **100,000–300,000 DA**. |
| **Art. 60** | Allowing unauthorized persons access to personal data | **2–5 years** imprisonment + **200,000–500,000 DA**. |
| **Art. 65** | Violating Art. 38–39 (security measures / processor contract) | **200,000–500,000 DA** fine. |
| **Art. 66** | Service provider failing to notify breach (Art. 43) | **1–3 years** and/or **100,000–300,000 DA**. |
| **Art. 67** | **Unlawful cross-border transfer violating Art. 44** | **1–5 years** imprisonment + **500,000–1,000,000 DA**. |
| **Art. 69** | Causing/facilitating abusive or fraudulent use **even by negligence** | **1–5 years** imprisonment + **100,000–500,000 DA**. |
| **Art. 73 / 74** | Attempt / Recidivism | Same penalty as completed offense / **Doubled**. |

---

## 2. Cybercrime Law: Algerian Penal Code (Art. 394 bis et seq.) & Loi n° 09-04

### 2.1 Penal Code Section 7 bis (as Amended by Loi n° 24-06 of 28 April 2024)

Originally introduced by **Loi n° 04-15** (*JORADP n° 71/2004, p. 10*), the core cybercrime articles were significantly stiffened by **Loi n° 24-06** (*JORADP n° 30 du 30 avril 2024, p. 19*):

- **Art. 394 bis (Fraudulent access or remaining in a STAD):**
  - Accessing or remaining **fraudulently** (*frauduleusement*) in all or part of an automated data processing system (*système de traitement automatisé de données*, STAD), or attempting to do so: **6 months to 2 years** imprisonment + **60,000 to 200,000 DA**.
  - Doubled if data deletion or modification results.
  - If **alteration of the system's functioning** (*altération du fonctionnement*) results: **1 to 3 years** + **100,000 to 300,000 DA**.
- **Art. 394 ter (Fraudulent data interference):** Fraudulently introducing, deleting, or modifying data in a STAD: **1 to 3 years** + **500,000 to 2,000,000 DA**.
- **Art. 394 quater (Cybercrime tools / illicitly obtained data):** Voluntarily and fraudulently:
  1. Designing, searching, gathering, making available, disseminating, or commercializing data stored/processed/transmitted by a computer system by which Section 7 bis offenses can be committed; or
  2. Holding, revealing, divulging, or making any use of data obtained via a Section 7 bis offense.  
  Penalty (as amended by Loi 24-06): **1 to 5 years** + **1,000,000 to 5,000,000 DA**.
- **Art. 394 quinquies (Aggravation for public bodies — CRITICAL FOR MESRS):**
  > *« La peine est l'emprisonnement de **deux (2) ans à dix (10) ans** et l'amende de **700.000 DA à 2.000.000 DA**, lorsque les infractions prévues dans la présente section portent atteinte à la défense nationale, aux **organismes ou établissements de droit public**, sans préjudice de l'application des peines plus sévères. »*  
  *(JORADP n° 30/2024, p. 19)*
- **Art. 394 octiès** (*JORADP n° 71/2004, p. 10*): Confiscation of instruments/programs and **closure of websites** (*fermeture des sites*).

### 2.2 Does an Unofficial Client / Reverse-Engineered API Trigger Art. 394 bis?

**Not by itself when a student uses their own valid credentials — but there are concrete boundaries.**

Modeled on France's *Loi Godfrain* (French Penal Code Art. 323-1), Algerian Art. 394 bis requires the mental and material element of **fraudulent access/remaining (*frauduleusement*)** — i.e., accessing a system without authorization or deliberately exceeding one's authorization:

- **Low cybercrime risk:** A student authenticating to `api-webetu.mesrs.dz` with their own valid credentials to read their own grades, schedule, or Enrollment, or to file their own Appeal, is authorized to access that data. Using a third-party UI instead of the official Webetu app does not, by itself, turn authorized access into *accès frauduleux* (assuming no authentication bypass, no scraping of other students' records, and no exploitation of server vulnerabilities).
- **High cybercrime risk triggers to strictly avoid:**
  1. **Exceeding authorization (*dépassement d'autorisation*):** Calling undocumented administrative/internal endpoints that the student is not permitted to use, or bypassing server-side/access-control checks.
  2. **System disruption / load:** If a centralized proxy concentrates traffic from thousands of students onto a few Cloudflare egress IPs and causes service degradation or trips MESRS rate-limits, MESRS could characterize it as *altération du fonctionnement* (Art. 394 bis al. 3), aggravated under **Art. 394 quinquies** (public body = 2–10 years).
  3. **Publishing exploits or bypasses:** Documenting public API shapes observed from one's own authorized traffic is materially different from publishing security bypasses; anything enabling unauthorized access could implicate **Art. 394 quater(1)**.
  4. **Uncertain area (needs local counsel):** Whether MESRS could argue that using a third-party client violates implicit terms of use and therefore constitutes *accès frauduleux* — Algerian case law on unauthorized third-party API clients is sparse/unpublished, and prosecutors take a broad view when public-sector portals are involved.

### 2.3 Loi n° 09-04 (5 August 2009) — Surveillance, Jurisdiction & Service Provider Duties

**Loi n° 09-04** (*JORADP n° 47/2009, pp. 4–7*) is primarily procedural (judicial electronic surveillance, remote computer searches/seizures, and the national cybercrime prevention organ), **not** a separate set of substantive hacking offenses. Two provisions are directly relevant:

1. **Extraterritorial jurisdiction (Art. 15):** Algerian courts have jurisdiction over ICT offenses committed *abroad* even by a foreigner when they target *"les institutions de l'Etat algérien"*.
2. **Service provider data retention (Art. 2(d) & Art. 11):** Art. 2(d) defines *fournisseurs de services* broadly (*"toute entité publique ou privée qui offre aux utilisateurs de ses services la possibilité de communiquer au moyen d'un système informatique [...] et toute autre entité traitant ou stockant des données informatiques pour ce service de communication ou ses utilisateurs"* — the same wording appears in Loi n° 18-07, Art. 3). **Art. 11** requires *fournisseurs de services* to retain user-identification and traffic data for **1 year** (with **6 months to 5 years** imprisonment if non-compliance obstructs a judicial investigation). While aimed primarily at ISPs, telecom operators, and hosts, an Algerian court or regulator could potentially argue that a hosted web proxy falls within Art. 2(d) — another risk that disappears completely when no developer-hosted proxy exists.

---

## 3. Architecture Comparison for Progres 2.0

Comparing the three deployment/delivery models described in [GLOSSARY.md](../../GLOSSARY.md) and [ADR 0001](../adr/0001-web-proxy-and-session-handling.md):

| Legal Dimension | 1. Cookie Mode (Hosted Web Proxy on Cloudflare) | 2. Token Mode (Mobile App Direct to MESRS) | 3. Open-Source Code / Self-Hosted Proxy |
|---|---|---|---|
| **Data touches developer server?** | **Yes** (credentials, JWT, grades, photo, Enrollment transit Worker RAM; IP + hashed username in isolate `Map`) | **No** (device ↔ `api-webetu.mesrs.dz` directly; Saved copy stays on phone only) | **No** for the author; **Yes** for whoever deploys a hosted instance |
| **Loi 18-07 Art. 3 *Traitement*?** | **Yes (very likely)** — transmission, extraction, modification of login response, in-memory hashing | **No** for developer (assuming zero PII telemetry/crash logs); student's own use exempt under **Art. 6(1)** (personal/domestic) | **No** for publishing code; individual self-hoster likely exempt under **Art. 6(1)**; public deployer triggers full Loi 18-07 |
| **Role under Loi 18-07** | Independent **responsable du traitement** (Cloudflare = *sous-traitant* under Art. 39) | Software publisher only (not controller/processor of MESRS data) | Software author only (third-party public deployer becomes controller) |
| **ANPDP Prior Declaration (Art. 12) + DPO (Art. 41 bis) + Logbook (Art. 41 bis 2–3)** | **Required** (and Art. 41 bis 3 logbook conflicts with stateless no-log design) | **Not required** for developer | **Not required** for author; required for any public third-party deployer |
| **Cross-border Transfer (Art. 44)** | **Triggered** (Cloudflare Workers execute outside Algeria → ANPDP authorization required; Art. 45 consent derogation uncertain; Art. 44 al. 3 public-interest risk) | **Not triggered** (traffic stays Algeria ↔ `api-webetu.mesrs.dz`, or wherever the student physically is) | **Not triggered** for author; triggered if a public deployer hosts outside Algeria |
| **Loi 09-04 Art. 11 (*fournisseur de services*)** | Possible interpretive risk | Not applicable | Not applicable to author |
| **Penal Code Art. 394 bis / 394 quinquies** | Higher operational risk (shared Cloudflare egress IPs can look like scraping/load; site closure under Art. 394 octiès; central point of attribution) | Low risk if strictly calling authorized student endpoints with student's own credentials and respectful rate limits | Low risk for clean open-source client (must not contain exploits/bypasses that could implicate Art. 394 quater(1)) |
| **Overall Legal Risk Profile** | **HIGH** (criminal exposure under Art. 56 & Art. 67 if operated without ANPDP compliance) | **LOW** | **LOW** (for author); **HIGH** (for any third party hosting it publicly abroad without ANPDP compliance) |

---

## 4. Practical Takeaways & Open Questions for Local Counsel

### Immediate Architectural Implications
1. **If you want minimal legal exposure without formal ANPDP registration/DPO/local hosting:** Ship **Token mode (mobile)** and publish the web/proxy code as **open-source (self-hostable)** rather than operating a public hosted proxy on Cloudflare Workers.
2. **If you do operate a public hosted Cookie-mode web proxy:**
   - **Hosting inside Algeria** (e.g., an Algerian data center / sovereign cloud) eliminates the **Art. 44 / Art. 67** cross-border transfer problem — though it does **not** eliminate Art. 12 prior declaration, Art. 41 bis DPO, Art. 41 bis 2–3 register/logbook, or Art. 7/32 express consent & privacy notice.
   - **Never add analytics, error-tracking (e.g., Sentry), or logging** that captures student IDs, names, grades, or tokens in either web or mobile mode (doing so in Token mode would re-introduce *traitement* and cross-border transfers).
   - **Maintain strict endpoint discipline:** Only call read/write endpoints the student is already authorized to use in Webetu, never bypass MESRS controls, and do not use MESRS trademarks/logos in a way that suggests official affiliation.

### Questions Only a Licensed Algerian Lawyer Can Resolve
1. **ANPDP enforcement posture on stateless proxies:** Does ANPDP treat a zero-persistence HTTP reverse proxy operated by an individual developer as requiring full Art. 12 declaration, Art. 41 bis DPO, and Art. 41 bis 3 automated logbook, or is any simplified regime (Art. 15) available?
2. **Art. 45(1°) express consent vs. Art. 44 authorization:** In ANPDP practice, does a student's explicit opt-in consent to foreign-hosted proxying (Art. 45(1°)) eliminate the need for prior ANPDP transfer authorization, or does ANPDP still require a transfer filing?
3. **Art. 44 al. 3 (public security / vital state interests):** Would ANPDP view routing MESRS authentication credentials through foreign edge infrastructure as falling under the absolute prohibition of Art. 44 al. 3?
4. **Scope of Loi n° 25-11 Titre V bis (Art. 45 bis 6–11):** Does the cross-reference in Art. 41 bis 1 mean private controllers are also bound by the DPIA (Art. 45 bis 6) and 5-day breach notification (Art. 45 bis 8) rules, or only law-enforcement *autorités compétentes*?
5. **MESRS authorization / Terms of Use under Penal Code Art. 394 bis:** Could MESRS successfully assert that an unofficial third-party client constitutes *accès frauduleux* even when students use their own valid credentials?
