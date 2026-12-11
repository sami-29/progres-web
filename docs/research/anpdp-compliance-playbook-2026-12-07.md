# ANPDP Compliance Playbook for Hosting Progres 2.0 Web Proxy in Algeria

> **Disclaimer:** This document is statutory and regulatory research based on publicly available primary sources (JORADP, `anpdp.dz`, and official provider documentation) as of December 2026. It is **not** formal legal advice. Consult a qualified Algerian legal practitioner or the ANPDP directly before launching a public service.

---

## 1. ANPDP Prior Declaration (Art. 12, Loi n° 18-07) for an Individual (*Personne Physique*)

### Can a solo individual without a *registre de commerce* file?
**Yes.** Article 12 of **Loi n° 18-07 du 10 juin 2018** (JORADP n° 34, 2018) applies to any *personne physique* (natural person) or *personne morale* (legal entity) that processes personal data, regardless of whether they hold a *registre de commerce* (RC).
- **Default regime (Déclaration préalable):** Notifying the ANPDP via the prior declaration form, committing to comply with Loi n° 18-07.
- **Authorization regime (Art. 17–19):** If the processing presents manifest risks to privacy (Art. 17), involves sensitive data (Art. 18), or interconnects files (Art. 19), the ANPDP may escalate the filing from a declaration to a prior authorization (*autorisation préalable*). A simple stateless/pass-through web proxy for student academic data generally falls under the standard prior declaration regime unless it stores or profiles sensitive data.

### Forms, Documents, Fees, and Timeline
- **Portal:** Electronic submission via the official ANPDP portal: [`www.anpdp.dz`](https://www.anpdp.dz).
- **Required Forms:**
  1. **Formulaire de déclaration préalable** (Prior Declaration Form) describing the processing purpose, data categories, retention, and security measures.
  2. **Formulaire de désignation** of the data controller (*responsable du traitement*) or their authorized representative domiciled in Algeria (for a solo Algerian developer, this is yourself).
- **Fees:** No statutory filing fee is charged for the Art. 12 prior declaration.
- **Processing Timeline:** Upon electronic submission on `anpdp.dz`, the ANPDP issues an electronic **récépissé de dépôt** (receipt of filing) **immediately or within 48 hours**, allowing you to commence processing under your own responsibility.

---

## 2. Loi n° 25-11 (24 July 2025) Practical Requirements

**Loi n° 25-11 du 24 juillet 2025** (published in **JORADP n° 48**, 24 July 2025) amended and supplemented Loi n° 18-07, introducing **Chapitre I bis** (Articles **41 bis** to **41 bis 3**).

### A. Data Protection Officer / DPO (Art. 41 bis & Art. 41 bis 1)
- **Self-designation:** Art. 41 bis requires the data controller (*responsable du traitement*) to designate a *Délégué à la protection des données à caractère personnel* (DPO) and communicate their contact details to the ANPDP.
  - The law requires the DPO to be chosen based on **professional qualifications and specialized knowledge in data protection law and practices** (Art. 41 bis).
  - For a solo *personne physique* operator, there is no separate staff to appoint; in practice, the operator acts as both *responsable du traitement* and point of contact/DPO, provided they document their competence and register their contact details with the ANPDP.
- **Implementing Decrees (*Décrets exécutifs*):** As of the primary JORADP texts reviewed (JORADP n° 48 of 2025), the statutory obligations in Art. 41 bis–41 bis 3 are directly in force via Loi n° 25-11; no separate *décret exécutif* restricting solo DPO self-designation was identified in JORADP.

### B. Processing Register (Art. 41 bis 2) & Automated Operations Logbook (Art. 41 bis 3)
- **Processing Register (Art. 41 bis 2):** You must maintain a written/electronic *registre des activités de traitement* documenting your proxy's processing operations (purpose, data categories, recipients, retention, security measures) and keep it available for ANPDP inspection.
- **Automated Operations Logbook / Audit Log (Art. 41 bis 3):** Data controllers and processors must maintain an automated logbook (*carnet automatisé des opérations*) tracing operations on personal data:
  - **Operations to log:** Creation, **consultation**, **modification**, **communication** (transmission), and **effacement** (deletion).
  - **Required metadata:** User/system identifier, date and timestamp, operation type, and purpose/grounds.
  - **Keeping passwords & JWTs out of logs:** **Yes.** Art. 41 bis 3 requires logging *metadata* about the operation (who accessed/transmitted what, when, and why)—**not** the raw credential values, passwords, or session JWTs. In `apps/web/src/server/proxy.ts`, you should log structured audit events (e.g., `action: "proxy_auth" | "proxy_fetch"`, `timestamp`, `anonymized_or_hashed_user_id`, `endpoint`, `status_code`) while **strictly redacting** `Authorization` headers, cookies, JWTs, and request bodies containing `password` or `matricule`.

### C. Express Consent & Privacy Notice (Art. 7 & Art. 32, Loi n° 18-07)
Before a student submits their `matricule` and password on the login screen:
1. **Prior Information (Art. 32):** You must display a clear, unambiguous notice stating:
   - **Identity** of the data controller (your full name / contact / DPO contact).
   - **Purpose** of the processing (e.g., proxying authentication and academic data requests to the official Progres 2.0 API).
   - **Recipients** (only the official Progres 2.0 backend; no third-party sharing).
   - **Mandatory/optional nature** of the fields and consequences of not providing them (cannot log in).
   - **Data subject rights** (access, rectification, objection, withdrawal of consent) and how to exercise them.
   - **Cross-border transfer disclosure** (state clearly that data is hosted and processed **exclusively in Algeria**, with no cross-border transfer).
2. **Express Consent (Art. 7):** Silence or pre-ticked boxes are invalid. Require an **explicit, affirmative action** (e.g., an unchecked checkbox: *"I have read the privacy notice and expressly consent to..."*) before enabling the login submit button, and inform the user of their right to withdraw consent at any time.

---

## 3. Hosting Physically Inside Algeria (Avoiding Art. 44 Cross-Border Transfer)

Article 44 of Loi n° 18-07 restricts transferring personal data outside Algeria without ANPDP authorization. Hosting the proxy server physically in Algeria keeps all HTTP traffic and processing domestic.

### Reputable Algerian VPS Providers (Supporting Node.js / Deno / Bun)
Any Linux VPS (Ubuntu/Debian/AlmaLinux) with full `root` SSH access supports running Node.js, Deno, or Bun (`apps/web/src/server/proxy.ts`) behind Nginx/PM2.

| Provider | Accepts Individuals (No RC)? | Rough Pricing (DZD) | Notes |
| :--- | :--- | :--- | :--- |
| **VPS Algérie** (`vpsalgerie.com`) | **Yes** — explicitly accepts **CIN** (National ID) for individuals alongside RC for businesses. | Custom / quote-based for VPS; affordable shared plans. | Local DZD payment; `.dz` domains & Linux VPS. |
| **Octenium** (`octenium.com`) | **Yes** — serves individuals & project owners. | From **~2,400 DA/month** (promo ~900 DA for 1st-year discovery). | Servers in Algeria, fixed IP, RAID 10, Anti-DDoS, unlimited traffic. |
| **Hostarts** (`hostarts.dz`) | Contact/verify at checkout. | From **3,600 DZD/month**. | KVM, SSD RAID10, datacenter in Algiers. |
| **Novihost** (`novihost.net`) | Contact/verify at checkout. | From **5,000 DZD/month** (60,000 DZD/year). | 1 vCore, 4 GB RAM, 200 GB SSD. |
| **Icosnet** (`icosnet.com.dz`) | Primarily B2B. | From **5,500 DZD HT/month** (~6,545 DZD TTC). | VMware Cloud in Algeria. |
| **WebServices.dz** (`webservices.dz`) | Primarily B2B. | From **9,500 DA/month** (Bronze: 2 vCPU, 4 GB RAM). | Full root SSH Linux VPS. |
| **AYRADE / ISSAL NET** | **Primarily B2B / Enterprise** (often require RC/NIF). | Enterprise pricing. | ARPCE-accredited sovereign cloud; stricter B2B onboarding. |

### Cloudflare in DNS-Only Mode (Grey Cloud) vs. Proxied (Orange Cloud)
- **Grey Cloud (`DNS Only`):** **Avoids Art. 44 cross-border transfer of HTTP traffic.** Cloudflare acts strictly as an authoritative DNS resolver, returning your Algerian VPS's IP address directly to the student's browser. All HTTP/HTTPS traffic flows directly between the student in Algeria and your server in Algeria—Cloudflare never routes, inspects, terminates TLS, or caches the HTTP payload.
  - *Trade-off:* You must manage TLS certificates directly on your Algerian VPS (e.g., via Let's Encrypt + Certbot/Caddy/Nginx) and rely on your host's network-level Anti-DDoS.
- **Orange Cloud (`Proxied`):** **Do NOT use.** Traffic is routed through Cloudflare's global anycast edge (often outside Algeria), which constitutes a cross-border transfer of personal data (credentials, matricule, academic records) subject to Art. 44.

---

## Primary Sources
- **Loi n° 18-07 du 10 juin 2018** relative à la protection des personnes physiques dans le traitement des données à caractère personnel — [JORADP n° 34 (2018)](https://www.joradp.dz/FTP/JO-FRANCAIS/2018/F2018034.pdf)
- **Loi n° 25-11 du 24 juillet 2025** modifiant et complétant la loi n° 18-07 — [JORADP n° 48 (2025)](https://www.joradp.dz/FTP/JO-FRANCAIS/2025/F2025048.pdf)
- **ANPDP Official Portal** — [`www.anpdp.dz`](https://www.anpdp.dz)
- **Cloudflare DNS-Only (Grey Cloud) Documentation** — [`cloudflare.com`](https://www.cloudflare.com)
- **Algerian VPS Providers** — [`vpsalgerie.com`](https://vpsalgerie.com), [`octenium.com`](https://octenium.com), [`hostarts.dz`](https://hostarts.dz), [`novihost.net`](https://novihost.net), [`icosnet.com.dz`](https://icosnet.com.dz), [`webservices.dz`](https://webservices.dz), [`ayrade.com`](https://ayrade.com), [`issal.dz`](https://issal.dz)
