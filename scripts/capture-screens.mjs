#!/usr/bin/env node
// Captures the signed-in web screens with real-looking data: every /api call answers from the
// sample student below, the clock is fixed, and the built site is served from this process.
// Use it for design review and for the captures a redesign PR carries. `scripts/shots.mjs`
// shoots the prerendered pages with no session, so it shows only Connexion and redirects.
//
//   pnpm build
//   node scripts/capture-screens.mjs                 # every screen and state
//   node scripts/capture-screens.mjs accueil notes   # only these screens
//
// Screens: connexion, `connexion-states` (the prerendered frame, the refused consent, the call in
// flight, the second factor, each sign-in error, a session that ended and the focus ring),
// `cgu-states` (the prerendered frame, Loading, Error, offline, sending, unconfirmed, the focus
// ring and the gate in front of Accueil), the keys of SCREENS below, `notes-states` (Loading, Empty, Error, Cached and
// Gated at 390), `releve-states` (the same five, a failed and a missing year, the simulator, the
// focus ring and print media, which fails on any painted ground), `notes-detail-states` (the same
// five, a failed mark and every appeal state, at 390 and 1440), `cartes-states` (the prerendered
// frame, Loading, the no-enrollment gate, offline, the printed page and the student card alone),
// `profil-states` (the prerendered frame, Loading, no photo, Error, Cached, the sign-out question
// and the focus ring), `quitus-states`, `situation-administrative-states`, `inscriptions-states`, `transport-states` (with
// the inactive, unrequested and card-less answers), `hebergement-states` (with two records) and
// `situation-closed`. Env:
//   CAPTURE_DIR      default .scratch/captures (gitignored)
//   CAPTURE_PORT     default 4483; give each concurrent run its own
//   CAPTURE_LOCALES  default fr,ar
//   CAPTURE_SCHEMES  default light,dark
//   CAPTURE_WIDTHS   default 390,1280
//   CAPTURE_NOW      the fixed clock, an ISO time; default 2026-12-02T07:00:00+01:00
//                    (09:05 puts Accueil mid-class, with its progress bar)
//   CAPTURE_CHROME   a Chrome binary; default Playwright's own Chromium
//                    (`pnpm exec playwright-core install chromium` fetches it)
//
// Writes <dir>/<screen>-<locale>-<scheme>-<width>.png, then prints the count, every /api path
// the mocks did not answer (`UNHANDLED`) and every wait or page error (`PROBLEM`). It exits 1
// when there is a problem, so a shot of a half-loaded screen never passes as a capture.
// A new endpoint or screen gets its mock in answer() and its ready selectors in SCREENS.
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const REPO = resolve(fileURLToPath(new URL('..', import.meta.url)))
const ROOT = join(REPO, 'apps/web/dist/client')
const OUT = resolve(process.env.CAPTURE_DIR ?? join(REPO, '.scratch/captures'))
const PORT = Number(process.env.CAPTURE_PORT ?? 4483)
const list = (value, fallback) => (value ?? fallback).split(',').filter(Boolean)
const LOCALES = list(process.env.CAPTURE_LOCALES, 'fr,ar')
const SCHEMES = list(process.env.CAPTURE_SCHEMES, 'light,dark')
const WIDTHS = list(process.env.CAPTURE_WIDTHS, '390,1280').map(Number)
const ONLY = new Set(process.argv.slice(2))
const wanted = (name) => ONLY.size === 0 || ONLY.has(name)
const CONCURRENCY = 4
statSync(join(ROOT, 'fr/index.html'))
mkdirSync(OUT, { recursive: true })

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
}

const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  let file = normalize(join(ROOT, path))
  if (!file.startsWith(ROOT)) {
    res.writeHead(403).end()
    return
  }
  try {
    if (statSync(file).isDirectory()) file = join(file, 'index.html')
    const body = readFileSync(file)
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' })
    res.end(body)
  } catch {
    res.writeHead(404).end('not found')
  }
})
await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve))
const BASE = `http://127.0.0.1:${PORT}`

// Wednesday 2 December 2026, 07:00 in Algiers.
const NOW = Date.parse(process.env.CAPTURE_NOW ?? '2026-12-02T07:00:00+01:00')
const UUID = '3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a'
const DIA = 12
const DIA_PREVIOUS = 11
const session = {
  uuid: UUID,
  individualId: 7,
  establishmentId: 2,
  userId: 3,
  userName: '202540000017',
  matricule: '202540000017',
  expiresAt: NOW + 24 * 3600_000,
}

const json = (body, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
})

// A neutral portrait silhouette: the photo endpoint answers it as image/svg+xml.
const PHOTO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9d3df"/><stop offset="1" stop-color="#9fb0c4"/></linearGradient></defs><rect width="300" height="400" fill="url(#g)"/><circle cx="150" cy="150" r="62" fill="#5b6b80"/><path d="M40 400c0-96 48-148 110-148s110 52 110 148z" fill="#5b6b80"/></svg>`

// The module whose appeal window is open: exam and CC rows both allow it, nothing is filed yet,
// and the exam row's deadline (2026-12-09) is after the fixed clock.
const OPEN_APPEAL_MODULE = 302

const enrollments = [
  {
    id: DIA,
    uuid: '00000000-0000-4000-8000-000000000012',
    anneeAcademiqueCode: '2026/2027',
    anneeAcademiqueId: 4,
    niveauId: 3,
    ouvertureOffreFormationId: 9,
    niveauLibelleLongLt: 'Licence 2',
    niveauLibelleLongAr: 'السنة الثانية ليسانس',
    ofLlDomaine: 'Mathématiques et informatique',
    ofLlDomaineArabe: 'الرياضيات والإعلام الآلي',
    ofLlFiliere: 'Informatique',
    ofLlFiliereArabe: 'إعلام آلي',
    llEtablissementLatin: 'Université Oran 1 Ahmed Ben Bella',
    llEtablissementArabe: 'جامعة وهران 1 أحمد بن بلة',
  },
  {
    id: DIA_PREVIOUS,
    uuid: '00000000-0000-4000-8000-000000000011',
    anneeAcademiqueCode: '2025/2026',
    anneeAcademiqueId: 3,
    niveauId: 2,
    ouvertureOffreFormationId: 9,
    niveauLibelleLongLt: 'Licence 1',
    niveauLibelleLongAr: 'السنة الأولى ليسانس',
    ofLlDomaine: 'Mathématiques et informatique',
    ofLlDomaineArabe: 'الرياضيات والإعلام الآلي',
    ofLlFiliere: 'Informatique',
    ofLlFiliereArabe: 'إعلام آلي',
    llEtablissementLatin: 'Université Oran 1 Ahmed Ben Bella',
    llEtablissementArabe: 'جامعة وهران 1 أحمد بن بلة',
  },
]

const periods = [
  { id: 21, code: 'S3', rang: 1, libelleLongLt: 'Semestre 3', libelleLongAr: 'السداسي الثالث' },
  { id: 22, code: 'S4', rang: 2, libelleLongLt: 'Semestre 4', libelleLongAr: 'السداسي الرابع' },
]

const S3 = { fr: 'Semestre 3', ar: 'السداسي الثالث' }
const S4 = { fr: 'Semestre 4', ar: 'السداسي الرابع' }

// [moduleId, French, Arabic, coefficient, period, exam, cc, ccAbsent]
const modules = [
  [301, 'Algorithmique et structures de données', 'الخوارزميات وهياكل البيانات', 3, 21, 13.5, 15, false],
  [302, 'Bases de données', 'قواعد البيانات', 3, 21, 11.25, 14.5, false],
  [303, 'Architecture des ordinateurs', 'هندسة الحواسيب', 2, 21, 9.75, 12, false],
  [304, 'Systèmes d’exploitation 1', 'أنظمة التشغيل 1', 3, 21, null, 10.5, false],
  [305, 'Probabilités et statistiques', 'الاحتمالات والإحصاء', 2, 21, 8.5, 13, false],
  [306, 'Anglais technique', 'الإنجليزية التقنية', 1, 21, 15, 16, false],
  [401, 'Théorie des langages', 'نظرية اللغات', 3, 22, 12, 11, false],
  [402, 'Programmation orientée objet', 'البرمجة الشيئية', 3, 22, 14, 16.5, false],
  [403, 'Réseaux informatiques', 'شبكات الحاسوب', 2, 22, null, null, true],
  [404, 'Génie logiciel', 'هندسة البرمجيات', 2, 22, 10, 12, false],
]

const examGrades = modules.map(([id, fr, ar, coefficient, idPeriode, exam]) => {
  const open = id === OPEN_APPEAL_MODULE
  const closed = id === 303
  return {
    id: id * 10,
    id_dia: DIA,
    idPeriode,
    planningSessionId: 500 + (idPeriode - 20),
    planningSessionIntitule: idPeriode === 21 ? 'Session normale S3' : 'Session normale S4',
    rattachementMcId: id,
    rattachementMcCoefficient: coefficient,
    mcLibelleFr: fr,
    mcLibelleAr: ar,
    noteExamen: exam,
    autorisationDemandeRecours: open || closed,
    recoursDemande: false,
    recoursAccorde: false,
    dateDebutDepotRecours: open ? '2026-11-30' : closed ? '2026-11-12' : null,
    dateLimiteDepotRecours: open ? '2026-12-09' : closed ? '2026-11-20' : null,
  }
})

const ccGrades = modules.map(([id, fr, ar, , idPeriode, , cc, absent]) => ({
  id: id * 10 + 1,
  id_dia: DIA,
  apCode: `AP${id}`,
  llPeriode: idPeriode === 21 ? S3.fr : S4.fr,
  llPeriodeAr: idPeriode === 21 ? S3.ar : S4.ar,
  rattachementMcMcLibelleFr: fr,
  rattachementMcMcLibelleAr: ar,
  note: cc,
  absent,
  observation: absent ? 'Absence justifiée' : null,
  autorisationDemandeRecours: id === OPEN_APPEAL_MODULE,
  recoursDemande: false,
  recoursAccorde: false,
}))

const session_ = (id, day, from, to, room, fr, ar, kindFr, kindAr) => ({
  id,
  apCode: `AP${id}`,
  day,
  hourlyRangeStart: from,
  hourlyRangeEnd: to,
  locationDesignation: room,
  mcLibelleFr: fr,
  mcLibelleAr: ar,
  periodeLibelleFr: kindFr,
  periodeLibelleAr: kindAr,
  anneeAcademiqueCode: '2026/2027',
})
const CM = ['Cours magistral', 'محاضرة']
const TD = ['Travaux dirigés', 'أعمال موجهة']
const TP = ['Travaux pratiques', 'أعمال تطبيقية']
const ALGO = ['Algorithmique et structures de données', 'الخوارزميات وهياكل البيانات']
const BDD = ['Bases de données', 'قواعد البيانات']
const ARCHI = ['Architecture des ordinateurs', 'هندسة الحواسيب']
const SE = ['Systèmes d’exploitation 1', 'أنظمة التشغيل 1']
const PROBA = ['Probabilités et statistiques', 'الاحتمالات والإحصاء']
const ANGLAIS = ['Anglais technique', 'الإنجليزية التقنية']

// Day 0 is Sunday; the week runs Sunday to Thursday, with one Saturday session.
const timetable = [
  session_(1, 3, '08:30', '10:00', 'B12', ...ALGO, ...CM),
  session_(2, 3, '10:15', '11:45', 'A04', ...BDD, ...TD),
  session_(3, 3, '13:00', '14:30', 'Salle 14', ...PROBA, ...TD),
  session_(4, 0, '08:30', '10:00', 'Amphi 3', ...ALGO, ...CM),
  session_(5, 0, '10:15', '11:45', 'B07', ...ALGO, ...TD),
  session_(6, 0, '13:00', '14:30', 'Salle 12', ...ANGLAIS, ...TD),
  session_(7, 1, '08:30', '10:00', 'Amphi 3', ...BDD, ...CM),
  session_(8, 1, '10:15', '11:45', 'Salle 14', ...ARCHI, ...TD),
  session_(9, 2, '08:30', '10:00', 'Amphi 1', ...SE, ...CM),
  session_(10, 2, '10:15', '11:45', 'Labo 2', ...SE, ...TP),
  session_(11, 2, '14:00', '15:30', 'Amphi 1', ...PROBA, ...CM),
  session_(12, 4, '08:30', '10:00', 'Amphi 2', ...ARCHI, ...CM),
  session_(13, 4, '10:15', '11:45', 'Labo 1', ...BDD, ...TP),
  session_(14, 6, '09:00', '10:30', 'Salle 12', ...ANGLAIS, ...CM),
]

const exam_ = (dateExamen, heureDebut, duree, salle, [fr, ar]) => ({
  dateExamen,
  heureDebut,
  duree,
  libelleSalle: salle,
  mcLibelleFr: fr,
  mcLibelleAr: ar,
  libellePeriode: 'Semestre 3',
  libellePeriodeAr: 'السداسي الثالث',
  typeSession: 'Normale',
})
const exams = [
  exam_('2026-12-07', '09:00', 90, 'Amphi 2', SE),
  exam_('2026-12-07', '13:30', 90, 'Amphi 1', PROBA),
  exam_('2026-12-09', '09:00', 120, 'Amphi 3', ALGO),
  exam_('2026-12-10', '09:00', 120, 'Amphi 3', BDD),
  exam_('2026-12-13', '10:00', 90, 'Amphi 2', ARCHI),
  exam_('2026-12-14', '14:00', 60, 'Salle 12', ANGLAIS),
]

const reportModule = ([fr, ar], coefficient, moyenneGenerale, creditObtenu) => ({
  id_bilan_ue: 1,
  mcLibelleFr: fr,
  mcLibelleAr: ar,
  coefficient,
  moyenneGenerale,
  creditObtenu,
})
const periodReports = [
  {
    id: 31,
    periodeLibelleFr: 'Semestre 3',
    periodeLibelleAr: 'السداسي الثالث',
    niveauLibelleLongLt: 'Licence 2',
    niveauLibelleLongAr: 'السنة الثانية ليسانس',
    moyenneSemestre: 12.84,
    creditAcquis: 30,
    bilanUes: [
      {
        id_bilan_session: 1,
        ueLibelleFr: 'UE fondamentale 1',
        ueLibelleAr: 'وحدة أساسية 1',
        ueNatureLcFr: 'Fondamentale',
        ueNatureLcAr: 'أساسية',
        moyenne: 12.9,
        credit: 18,
        creditAcquis: 18,
        bilanMcs: [
          reportModule(ALGO, 3, 14.25, 6),
          reportModule(BDD, 3, 12.88, 6),
          reportModule(ARCHI, 2, 10.9, 6),
        ],
      },
      {
        id_bilan_session: 2,
        ueLibelleFr: 'UE fondamentale 2',
        ueLibelleAr: 'وحدة أساسية 2',
        ueNatureLcFr: 'Fondamentale',
        ueNatureLcAr: 'أساسية',
        moyenne: 11.4,
        credit: 8,
        creditAcquis: 8,
        bilanMcs: [reportModule(SE, 3, 11.8, 4), reportModule(PROBA, 2, 10.8, 4)],
      },
      {
        id_bilan_session: 3,
        ueLibelleFr: 'UE transversale',
        ueLibelleAr: 'وحدة أفقية',
        ueNatureLcFr: 'Transversale',
        ueNatureLcAr: 'أفقية',
        moyenne: 15.5,
        credit: 4,
        creditAcquis: 4,
        bilanMcs: [reportModule(ANGLAIS, 1, 15.5, 4)],
      },
    ],
  },
  {
    id: 32,
    periodeLibelleFr: 'Semestre 4',
    periodeLibelleAr: 'السداسي الرابع',
    niveauLibelleLongLt: 'Licence 2',
    niveauLibelleLongAr: 'السنة الثانية ليسانس',
    moyenneSemestre: 11.78,
    creditAcquis: 30,
    bilanUes: [
      {
        id_bilan_session: 4,
        ueLibelleFr: 'UE fondamentale 3',
        ueLibelleAr: 'وحدة أساسية 3',
        ueNatureLcFr: 'Fondamentale',
        ueNatureLcAr: 'أساسية',
        moyenne: 12.6,
        credit: 20,
        creditAcquis: 20,
        bilanMcs: [
          reportModule(['Théorie des langages', 'نظرية اللغات'], 3, 11.5, 7),
          reportModule(['Programmation orientée objet', 'البرمجة الشيئية'], 3, 15.2, 7),
          reportModule(['Génie logiciel', 'هندسة البرمجيات'], 2, 11, 6),
        ],
      },
      {
        id_bilan_session: 5,
        ueLibelleFr: 'UE méthodologique',
        ueLibelleAr: 'وحدة منهجية',
        ueNatureLcFr: 'Méthodologique',
        ueNatureLcAr: 'منهجية',
        moyenne: 10.2,
        credit: 10,
        creditAcquis: 10,
        bilanMcs: [reportModule(['Réseaux informatiques', 'شبكات الحاسوب'], 2, 10.2, 10)],
      },
    ],
  },
]
const annualReport = [
  {
    moyenne: 12.31,
    creditAcquis: 60,
    typeDecisionLibelleFr: 'Admis',
    typeDecisionLibelleAr: 'ناجح',
  },
]

const discharge = [
  {
    sit_dep: true,
    sit_dep_motif_rejet: null,
    sit_bf: true,
    sit_bf_motif_rejet: null,
    sit_bc: false,
    sit_bc_motif_rejet: 'Ouvrage non restitué à la bibliothèque centrale',
    sit_ru: true,
    sit_ru_motif_rejet: null,
    sit_brs: null,
    sit_brs_motif_rejet: null,
  },
]

const clearedDischarge = [
  { sit_dep: true, sit_bf: true, sit_bc: true, sit_ru: true, sit_brs: true },
]

const transportRequest = {
  id: 5501,
  dateDemandeTransport: '2026-09-20',
  dateExpirationCardSetram: '2027-06-30',
  qrCodeCardSetram: 'SETRAM-2026-0045123',
  transportPayed: true,
}
const setramCard = {
  qrCodeCardSetram: 'SETRAM-2026-0045123',
  dateExpirationCardSetram: '2027-06-30',
}

const accommodations = [
  {
    anneeAcademiqueLibelleFr: '2026/2027',
    llPrestataire: 'ONOU, Office national des œuvres universitaires',
    llResidence: 'Résidence universitaire Es Sénia 2 (filles)',
    pavillonAffecte: 'Pavillon 7, chambre 214',
  },
  {
    anneeAcademiqueLibelleFr: '2025/2026',
    llPrestataire: 'ONOU, Office national des œuvres universitaires',
    llResidence: 'Résidence universitaire Es Sénia 2 (filles)',
    pavillonAffecte: 'Pavillon 3, chambre 108',
  },
]

const banners = [
  {
    id: 1,
    titleFr: 'Dépôt des demandes d’hébergement',
    titleAr: 'إيداع طلبات الإيواء',
    descriptionFr: 'Les demandes pour le second semestre sont ouvertes jusqu’au 20 décembre.',
    descriptionAr: 'طلبات السداسي الثاني مفتوحة إلى غاية 20 ديسمبر.',
    url: null,
    image: null,
  },
]

const HANG = Symbol('hang')

/**
 * The answers of one scenario. `opts`: `cgu` (terms not accepted yet), `noEnrollments`,
 * `emptyNotes`, `failNotes` (HTTP 500 on the grade endpoints), `hangNotes` (exam grades never
 * answer), `failAppeal` (HTTP 500 on the appeal call), `emptyReport`, `failReport`, `hangReport`
 * (the transcript reads), `noAnnual` and `failedYear` (the annual bilan), `hangEnrollments`,
 * `hangPhoto`, `noPhoto` and `failProfile` (the screen's own student read). `hangStudent` and
 * `failStudent` answer the terms gate's read, `hangTerms` and `failTerms` its write; `noMfa`,
 * `hangMfa` and `loginStatus` answer a sign-in. `onRecord` gives the
 * situation an absence and a debt; `reads` (`hang`, `fail` or `empty`) answers the discharge and
 * situation reads that way, and `hang` also holds the enrollment groups; `clearedAll` delivers the
 * quitus, `yearCode` moves the current year and `failYear` fails it.
 */
function answer(url, opts, unhandled) {
  const p = new URL(url).pathname.replace(/^\/api\/infos/, '')
  if (p.endsWith('/mfa/isMfaEnabled')) return opts.hangMfa ? HANG : json({ mfaEnable: opts.noMfa !== true })
  if (p === '/api/authentication/v1/') return json({ message: 'no' }, opts.loginStatus ?? 401)
  if (/\/individu$/.test(p)) {
    // The CGU gate reads the student first; `failProfile` fails only the screen's own read.
    opts.studentReads = (opts.studentReads ?? 0) + 1
    if (opts.hangStudent) return HANG
    if (opts.failStudent) return json({ message: 'boom' }, 500)
    if (opts.failProfile && opts.studentReads > 1) return json({ message: 'boom' }, 500)
    return json({
      id: 7,
      nomLatin: 'Mansouri',
      nomArabe: 'منصوري',
      prenomLatin: 'Inès',
      prenomArabe: 'إيناس',
      dateNaissance: '12/03/2006',
      lieuNaissance: 'Oran',
      lieuNaissanceArabe: 'وهران',
      nss: '060312310045123',
      accepter_cgu: opts.cgu !== true,
    })
  }
  if (/\/bac\/[^/]+\/dias$/.test(p)) {
    if (opts.hangEnrollments) return HANG
    return json(opts.noEnrollments ? [] : enrollments)
  }
  if (p.startsWith('/image/')) {
    if (opts.hangPhoto) return HANG
    if (opts.noPhoto) return json({}, 404)
    return { status: 200, contentType: 'image/svg+xml', body: PHOTO }
  }
  if (p === '/AnneeAcademiqueEncours') {
    if (opts.failYear) return json({ message: 'boom' }, 500)
    return json({ id: 4, code: opts.yearCode ?? '2026/2027' })
  }
  if (p === '/bannerInformations') return json(banners)
  if (/^\/dia\/\d+\/groups$/.test(p)) {
    if (opts.reads === 'hang') return HANG
    return json([
      {
        id: 91,
        nomGroupePedagogique: 'Groupe 2',
        nomSection: 'Section A',
        periodeId: 21,
        periodeLibelleLongLt: 'Semestre 3',
      },
    ])
  }
  if (/^\/niveau\/\d+\/periodes$/.test(p)) {
    if (opts.failNotes) return json({ message: 'boom' }, 500)
    return json(opts.emptyNotes ? [] : periods)
  }
  if (/^\/planningSession\/dia\/\d+\/noteExamens$/.test(p)) {
    if (opts.hangNotes) return HANG
    if (opts.failNotes) return json({ message: 'boom' }, 500)
    return json(opts.emptyNotes ? [] : examGrades)
  }
  if (/^\/controleContinue\/dia\/\d+\/notesCC$/.test(p)) {
    if (opts.failNotes) return json({ message: 'boom' }, 500)
    return json(opts.emptyNotes ? [] : ccGrades)
  }
  if (/^\/seanceEmploi\/inscription\/\d+$/.test(p)) return json(timetable)
  if (/^\/Examens\/\d+\/niveau\/\d+\/examens$/.test(p)) return json(exams)
  if (/\/periode\/bilans$/.test(p)) {
    if (opts.hangReport) return HANG
    if (opts.failReport) return json({ message: 'boom' }, 500)
    return json(opts.emptyReport ? [] : periodReports)
  }
  if (/\/annuel\/bilan$/.test(p)) {
    if (opts.failReport) return json({ message: 'boom' }, 500)
    if (opts.emptyReport || opts.noAnnual) return json([])
    return json(opts.failedYear ? [{ ...annualReport[0], moyenne: 9.42, creditAcquis: 38 }] : annualReport)
  }
  if (/\/(quitus|absences|exclusions|conges)$/.test(p) || p.startsWith('/dettes/')) {
    if (opts.reads === 'hang') return HANG
    if (opts.reads === 'fail') return json({ message: 'boom' }, 500)
    const debts = p.startsWith('/dettes/')
    if (opts.reads === 'empty') return json(debts ? {} : [])
    if (p.endsWith('/quitus')) return json(opts.clearedAll ? clearedDischarge : discharge)
    if (debts) return json(opts.onRecord ? { montant: 1 } : {})
    return json(opts.onRecord && p.endsWith('/absences') ? [{ id: 1 }] : [])
  }
  if (/^\/(demandeTransport|getCardeTransportSetram|wilayaInscription)\/|\/demandesHebregement$/.test(p)) {
    if (opts.reads === 'hang') return HANG
    if (opts.reads === 'fail') return json({ message: 'boom' }, 500)
    if (p.startsWith('/demandeTransport/')) {
      if (opts.reads === 'empty' || opts.noRequest) return json({})
      return json({ ...transportRequest, transportPayed: opts.unpaid !== true })
    }
    if (p.startsWith('/getCardeTransportSetram/')) {
      return json(opts.reads === 'empty' || opts.noSetram ? {} : setramCard)
    }
    if (p.startsWith('/wilayaInscription/')) return json(opts.reads === 'empty' ? '' : '31')
    if (opts.reads === 'empty') return json([])
    // A second record of the selected year, to show two sheets.
    return json(opts.twoRecords ? [accommodations[0], { ...accommodations[1], anneeAcademiqueLibelleFr: '2026/2027' }] : accommodations)
  }
  if (p.startsWith('/acceptecgu/')) {
    if (opts.hangTerms) return HANG
    return opts.failTerms ? json({ message: 'boom' }, 500) : json({})
  }
  if (p.includes('/recours/')) return opts.failAppeal ? json({ message: 'boom' }, 500) : json({})
  unhandled.add(p)
  return json([])
}

const browser = await chromium.launch(
  process.env.CAPTURE_CHROME ? { executablePath: process.env.CAPTURE_CHROME } : {},
)
const written = []
const problems = []
const unhandled = new Set()

/** `now` is the page's clock: a stamp older than the idle limit would sign the page out. */
async function context(scheme, width, { signedIn = true, now = NOW } = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height: width >= 1000 ? 900 : 844 },
    deviceScaleFactor: 1,
    colorScheme: scheme,
    reducedMotion: 'no-preference',
    serviceWorkers: 'block',
  })
  if (signedIn) {
    // The record and its activity stamp both have to be there: the idle-end watcher reads
    // `progres.last-activity` and ends a session that has no recent one (ADR 0008), which for a
    // capture means every screen lands on Connexion with its data region idle.
    await ctx.addInitScript(
      ([entries]) => {
        try {
          for (const [key, value] of entries) localStorage.setItem(key, value)
        } catch {}
      },
      [
        [
          ['progres.session', JSON.stringify(session)],
          ['progres.last-activity', String(now)],
        ],
      ],
    )
  }
  return ctx
}

async function newPage(ctx, tag, opts) {
  const pg = await ctx.newPage()
  await pg.clock.setFixedTime(opts.now ?? NOW)
  pg.on('pageerror', (error) => problems.push(`pageerror ${tag}: ${error.message}`))
  pg.on('response', (response) => {
    const url = new URL(response.url())
    if (url.origin === BASE && response.status() >= 400 && !url.pathname.startsWith('/api/')) {
      problems.push(`http ${response.status()} ${tag}: ${url.pathname}`)
    }
  })
  await pg.route('**/api/**', (route) => {
    const out = answer(route.request().url(), opts, unhandled)
    if (out === HANG) return
    return route.fulfill(out)
  })
  return pg
}

/**
 * The phone's navigation bar is fixed to the viewport, so a full-page shot would print it across
 * the middle of a long page: the viewport grows to the page first, and the bar lands at its end.
 */
async function growToPage(pg) {
  const height = await pg.evaluate(() => {
    const bar = document.querySelector('.masthead nav')
    if (bar === null || getComputedStyle(bar).position !== 'fixed') return 0
    return document.documentElement.scrollHeight
  })
  const { width, height: current } = pg.viewportSize()
  if (height <= current) return
  await pg.setViewportSize({ width, height })
  await pg.waitForTimeout(200)
}

async function shot(pg, name, { wait = 400 } = {}) {
  const file = join(OUT, `${name}.png`)
  try {
    await pg.evaluate(() => document.fonts.ready)
  } catch {}
  await pg.waitForTimeout(wait)
  await growToPage(pg)
  await pg.screenshot({ path: file, fullPage: true })
  written.push(file)
}

/** Waits for a selector; a miss is a PROBLEM, not a crash, and the shot is still taken. */
async function need(pg, tag, selector, timeout = 10000) {
  try {
    await pg.waitForSelector(selector, { timeout })
    return true
  } catch (error) {
    const state = await pg.locator('main').first().getAttribute('data-state').catch(() => null)
    problems.push(
      `wait ${tag}: ${selector} (main data-state=${state}) ${error.message.split('\n')[0]}`,
    )
    return false
  }
}

const open = (pg, locale, slug, query = '') =>
  pg.goto(`${BASE}/${locale}/${slug}${query}`, { waitUntil: 'domcontentloaded' })

// Per screen: the slug, the query string, the selectors that prove real data is on screen.
const SCREENS = {
  accueil: { slug: '', waits: ['main[data-state="ready"] .session-row', '.exam-panel'] },
  cartes: { flow: true },
  profil: { slug: 'profil', waits: ['main.profil[data-state="ready"]'] },
  cgu: { slug: 'cgu', waits: ['main[data-state="idle"] form button[type="submit"]'], cgu: true },
  inscriptions: {
    slug: 'inscriptions',
    waits: ['main.enrollments[data-state="ready"] ol li[data-dia-id="11"]'],
  },
  'emploi-du-temps': {
    slug: 'emploi-du-temps',
    // Wednesday mid-morning, so one class is in progress and one is next.
    now: Date.parse('2026-12-02T10:30:00+01:00'),
    waits: ['main.timetable[data-state="ready"] [role="tabpanel"] li[aria-current="time"]'],
  },
  'emploi-du-temps-liste': {
    slug: 'emploi-du-temps',
    now: Date.parse('2026-12-02T10:30:00+01:00'),
    waits: ['main.timetable[data-state="ready"] [role="tabpanel"] li'],
    press: 'main.timetable [role="group"] button:last-child',
    then: 'main.timetable [data-view="list"] li',
  },
  'planning-examens': {
    slug: 'planning-examens',
    waits: ['main.exam-schedule[data-state="ready"] [data-exam-date] li'],
  },
  notes: { slug: 'notes', waits: ['main.notes[data-state="ready"] li[data-module]'] },
  'notes-detail': {
    slug: 'notes-detail',
    query: `?module=${OPEN_APPEAL_MODULE}`,
    waits: [
      'main.grade-detail[data-state="ready"] .grade-fiche',
      '.grade-appeal[data-appeal="allowed"] fieldset.grade-appeal-reasons',
    ],
  },
  releve: { slug: 'releve', waits: ['main.releve[data-state="ready"] [data-period] tbody tr'] },
  'situation-administrative': {
    slug: 'situation-administrative',
    waits: ['main.situation-administrative[data-state="ready"] li > button[aria-expanded]'],
    open: true,
    onRecord: true,
  },
  quitus: { slug: 'quitus', waits: ['main.quitus[data-state="ready"] li[data-level]'] },
  transport: { slug: 'transport', waits: ['main.transport[data-state="ready"] figure[data-qr]'] },
  hebergement: {
    slug: 'hebergement',
    waits: ['main.hebergement[data-state="ready"] li[data-record]'],
  },
}

async function captureScreen(name, locale, scheme, width) {
  const tag = `${name}-${locale}-${scheme}-${width}`
  const def = SCREENS[name]
  const ctx = await context(scheme, width, { now: def.now })
  const opts = { cgu: def.cgu === true, now: def.now, onRecord: def.onRecord }
  const pg = await newPage(ctx, tag, opts)
  try {
    if (def.flow) {
      // Cartes reads only the persisted copy: Accueil and Hébergement fill it first.
      await open(pg, locale, '')
      await need(pg, `${tag} (accueil)`, 'main[data-state="ready"] .session-row')
      await pg.waitForTimeout(2500)
      await open(pg, locale, 'hebergement')
      await need(pg, `${tag} (hebergement)`, 'main.hebergement[data-state="ready"] li[data-record]')
      await pg.waitForTimeout(2500)
      await open(pg, locale, 'cartes')
      await need(pg, tag, 'main.cartes[data-state="ready"]')
      await need(pg, tag, '[data-card="inscription"] img, [data-card="inscription"] svg')
      await need(pg, tag, '[data-card="transport"] img[data-qr]')
      await need(pg, tag, '[data-card="accommodation"] img[data-qr]')
    } else {
      await open(pg, locale, def.slug, def.query ?? '')
      for (const selector of def.waits) await need(pg, tag, selector)
      if (def.press) {
        await pg.locator(def.press).click()
        await need(pg, tag, def.then)
      }
      if (def.open) {
        await pg.locator('li > button[aria-expanded]').first().click()
        await need(pg, tag, 'section[data-segment]')
      }
    }
    await shot(pg, tag)
  } finally {
    await ctx.close()
  }
}

async function captureConnexion(locale, scheme, width) {
  const tag = `connexion-${locale}-${scheme}-${width}`
  const ctx = await context(scheme, width, { signedIn: false })
  const pg = await newPage(ctx, tag, {})
  try {
    await open(pg, locale, 'connexion')
    await need(pg, tag, 'form input')
    await need(pg, tag, 'button[type="submit"]:not([disabled])')
    await shot(pg, tag)
  } finally {
    await ctx.close()
  }
}

// Connexion: what paints before any script, then each thing a submit can show.
const CONNEXION_SHOTS = {
  'state-boot': { boot: true },
  'consent-refused': { submit: true, consent: false, wait: '.consent-required' },
  checking: { opts: { hangMfa: true }, submit: true, wait: '.running-label' },
  'second-factor': { submit: true, wait: 'main[data-state="second-factor"]' },
  'invalid-credentials': { opts: { noMfa: true }, submit: true, wait: 'main[data-state="invalid-credentials"]' },
  'too-many-attempts': { opts: { noMfa: true, loginStatus: 429 }, submit: true, wait: 'main[data-state="too-many-attempts"]' },
  'upstream-error': { opts: { noMfa: true, loginStatus: 500 }, submit: true, wait: 'main[data-state="upstream-error"]' },
  'state-offline': { offline: true, submit: true, wait: 'main[data-state="offline"]' },
  'session-ended': { query: '?ended=1', wait: '.signin-content [role="status"]' },
  'focus-ring': { focus: '.demo-button' },
}

async function captureConnexionState(name, locale, scheme, width) {
  const tag = `${name}-connexion-${locale}-${scheme}-${width}`
  const def = CONNEXION_SHOTS[name]
  const ctx = await context(scheme, width, { signedIn: false })
  const pg = await newPage(ctx, tag, { ...def.opts })
  try {
    if (def.boot) await pg.route('**/_astro/**', (route) => route.abort())
    await open(pg, locale, 'connexion', def.query ?? '')
    if (def.boot) await need(pg, tag, 'form input')
    else await need(pg, tag, 'button[type="submit"]:not([disabled])')
    if (def.submit) {
      await pg.locator('#sign-in-matricule').fill(session.matricule)
      await pg.locator('#sign-in-password').fill('not-a-real-password')
      if (def.consent !== false) await pg.locator('input[name="consent"]').check()
      if (def.offline) await ctx.setOffline(true)
      await pg.locator('button[type="submit"]').click()
    }
    if (def.focus) {
      await pg.keyboard.press('Shift')
      await pg.locator(def.focus).focus()
    }
    if (def.wait) await need(pg, tag, def.wait)
    await shot(pg, tag)
  } finally {
    await ctx.close()
  }
}

async function captureNotesState(state, locale, scheme) {
  const tag = `${state}-notes-${locale}-${scheme}-390`
  const opts = {
    'state-cached': {},
    'state-loading': { hangNotes: true },
    'state-empty': { emptyNotes: true },
    'state-error': { failNotes: true },
    'state-gated': { noEnrollments: true },
  }[state]
  const ctx = await context(scheme, 390)
  const pg = await newPage(ctx, tag, opts)
  try {
    await open(pg, locale, 'notes')
    if (state === 'state-cached') {
      // Grades on screen, then the connection drops: the saved copy with its date.
      await need(pg, tag, 'main.notes[data-state="ready"] li[data-module]')
      await ctx.setOffline(true)
      await need(pg, tag, 'main.notes[data-state="cached"]')
    } else if (state === 'state-loading') {
      await need(pg, tag, 'main.notes[data-state="loading"]')
      await pg.waitForTimeout(1500)
    } else {
      const wanted = state.replace('state-', '')
      await need(pg, tag, `main.notes[data-state="${wanted}"]`)
    }
    await shot(pg, tag)
  } finally {
    await ctx.close()
  }
}

async function captureSituationClosed(locale, scheme) {
  const tag = `situation-closed-${locale}-${scheme}-390`
  const ctx = await context(scheme, 390)
  const pg = await newPage(ctx, tag, { onRecord: true })
  try {
    await open(pg, locale, 'situation-administrative')
    await need(pg, tag, 'main.situation-administrative[data-state="ready"] li > button[aria-expanded="false"]')
    await shot(pg, tag)
  } finally {
    await ctx.close()
  }
}

// Grade detail: the five states, a failing mark, then each thing the appeal sheet can show.
const DETAIL_SHOTS = {
  'state-boot': { boot: true, state: 'loading' },
  'state-loading': { opts: { hangNotes: true }, state: 'loading' },
  'state-empty': { module: 999, state: 'empty' },
  'state-error': { opts: { failNotes: true }, state: 'error' },
  'state-cached': { state: 'cached', offline: true },
  'state-gated': { opts: { noEnrollments: true }, state: 'gated' },
  'mark-fail': { module: 305 },
  'mark-absent': { module: 'cc-9' },
  'appeal-not-allowed': { module: 301 },
  'appeal-closed': { module: 303 },
  'focus-ring': { focus: true },
  'appeal-confirm': { press: 1 },
  'appeal-sent': { press: 2, appeal: 'sent' },
  'appeal-unconfirmed': { opts: { failAppeal: true }, press: 2, appeal: 'unconfirmed' },
}

async function captureDetailState(name, locale, scheme, width) {
  const tag = `${name}-notes-detail-${locale}-${scheme}-${width}`
  const def = DETAIL_SHOTS[name]
  const ctx = await context(scheme, width)
  const pg = await newPage(ctx, tag, def.opts ?? {})
  try {
    // The prerendered frame: what paints before any script arrives.
    if (def.boot) await pg.route('**/_astro/**', (route) => route.abort())
    await open(pg, locale, 'notes-detail', `?module=${def.module ?? OPEN_APPEAL_MODULE}`)
    if (def.offline) {
      await need(pg, tag, 'main.grade-detail[data-state="ready"]')
      await ctx.setOffline(true)
    }
    await need(pg, tag, `main.grade-detail[data-state="${def.state ?? 'ready'}"]`)
    if (def.state === 'loading') await pg.waitForTimeout(1500)
    if (def.focus) {
      // Arrowing through the motives picks one by keyboard, so the ring and the live button show.
      await pg.locator('input[name="appeal-motive"]').first().focus()
      await pg.keyboard.press('ArrowDown')
    }
    if (def.press) {
      await pg.locator('input[name="appeal-motive"]').last().check()
      await pg.locator('button.grade-appeal-action').click()
      await need(pg, tag, '[data-appeal-confirm]')
      if (def.press === 2) await pg.locator('button.grade-appeal-action').click()
    }
    if (def.appeal) await need(pg, tag, `[data-appeal="${def.appeal}"]`)
    await shot(pg, tag)
  } finally {
    await ctx.close()
  }
}

/** The states a year-scoped record page shares, on the page whose ready frame holds `ready`. */
const recordShots = (main, ready, focus, empty, failure, opts = {}) => ({
  'state-boot': { boot: true },
  'state-loading': { opts: { ...opts, reads: 'hang' }, wait: `${main} .screen-loading` },
  'state-empty': { opts: { ...opts, ...empty }, wait: `${main}[data-state="empty"]` },
  'state-error': { opts: { ...opts, ...failure }, wait: `${main}[data-state="error"]` },
  'state-cached': { opts, wait: `${main}[data-state="ready"] ${ready}`, offline: true },
  'focus-ring': { opts, wait: `${main}[data-state="ready"] ${ready}`, focus: `${main} ${focus}` },
})

// What each of these pages shows besides Ready.
const TERMS = { cgu: true }
const PAGE_SHOTS = {
  cgu: {
    'state-boot': { boot: true },
    'state-loading': { opts: { hangStudent: true }, wait: 'main.cgu[data-state="loading"]' },
    'state-error': { opts: { failStudent: true }, wait: 'main.cgu[data-state="error"]' },
    'state-offline': { neverOnline: true, wait: 'main.cgu[data-state="offline"]' },
    submitting: { opts: { ...TERMS, hangTerms: true }, wait: 'main.cgu form', press: 'main.cgu form button', then: 'main.cgu[data-state="submitting"]' },
    unconfirmed: { opts: { ...TERMS, failTerms: true }, wait: 'main.cgu form', press: 'main.cgu form button', then: 'main.cgu[data-state="unconfirmed"]' },
    'focus-ring': { opts: TERMS, wait: 'main.cgu form', focus: 'main.cgu form button' },
    'gate-accueil': { opts: TERMS, slug: '', wait: 'main.home-layout form' },
  },
  quitus: {
    ...recordShots('main.quitus', 'li[data-level]', '.quitus-print', { reads: 'empty' }, { reads: 'fail' }),
    'state-gated': { opts: { noEnrollments: true }, wait: 'main.quitus[data-state="gated"]' },
    cleared: { opts: { clearedAll: true }, wait: 'main.quitus[data-state="ready"] li[data-level]' },
    print: { wait: 'main.quitus[data-state="ready"] li[data-level]', print: true, paper: true },
  },
  'situation-administrative': {
    ...recordShots('main.situation-administrative', 'li > button', 'li > button', { reads: 'empty' }, { reads: 'fail' }, { onRecord: true }),
    'state-gated': { opts: { noEnrollments: true }, wait: 'main.situation-administrative[data-state="gated"]' },
  },
  inscriptions: {
    ...recordShots('main.enrollments', 'li[data-dia-id]', 'li button', { noEnrollments: true }, { failYear: true }),
    'no-current-year': { opts: { yearCode: '2027/2028' }, wait: 'main.enrollments[data-state="ready"] li' },
  },
  transport: {
    ...recordShots('main.transport', 'figure img[data-qr]', '.year-picker-trigger', { reads: 'empty' }, { reads: 'fail' }),
    'state-gated': { opts: { noEnrollments: true }, wait: 'main.transport[data-state="gated"]' },
    'not-activated': { opts: { unpaid: true }, wait: 'main.transport [data-gate="transport-not-activated"]' },
    'no-request': { opts: { noRequest: true, noSetram: true }, wait: 'main.transport[data-state="ready"] .transport-standing' },
  },
  hebergement: {
    ...recordShots('main.hebergement', 'li[data-record]', '.year-picker-trigger', { reads: 'empty' }, { reads: 'fail' }),
    'state-gated': { opts: { noEnrollments: true }, wait: 'main.hebergement[data-state="gated"]' },
    'two-records': { opts: { twoRecords: true }, wait: 'main.hebergement[data-state="ready"] li[data-record="1"]' },
  },
  cartes: {
    'state-boot': { boot: true },
    'state-loading': { opts: { hangEnrollments: true }, wait: 'main.cartes .screen-loading' },
    'state-gated-no-enrollment': { opts: { noEnrollments: true }, wait: 'main.cartes[data-gate="no-enrollment"]' },
    // With no connection the CGU gate answers first, on the Cartes frame.
    'state-offline': { neverOnline: true, wait: 'main.cartes[data-state="offline"]' },
    print: { wait: '[data-card="accommodation"] img[data-qr]', print: true },
    'student-card': { wait: '.student-card img[data-qr]', element: '.student-card' },
    'focus-ring': { opts: { noEnrollments: true }, wait: 'main.cartes[data-gate]', focus: '.cartes-gate a' },
  },
  profil: {
    'state-boot': { boot: true },
    'state-loading': { opts: { hangPhoto: true }, wait: 'main.profil .guide-skeleton-field' },
    'state-empty': { opts: { noPhoto: true }, wait: 'main.profil[data-state="empty"]' },
    'state-error': { opts: { failProfile: true }, wait: 'main.profil[data-state="error"]' },
    'state-cached': { wait: 'main.profil[data-state="ready"]', offline: true },
    'sign-out': { wait: 'main.profil[data-state="ready"]', press: 'main.profil button' },
    'focus-ring': { wait: 'main.profil[data-state="ready"]', focus: '#profil-language' },
  },
}

async function capturePageState(slug, name, locale, scheme, width) {
  const tag = `${name}-${slug}-${locale}-${scheme}-${width}`
  const def = PAGE_SHOTS[slug][name]
  const ctx = await context(scheme, width)
  const pg = await newPage(ctx, tag, { ...def.opts })
  try {
    if (def.boot) await pg.route('**/_astro/**', (route) => route.abort())
    if (def.neverOnline) {
      await pg.addInitScript(() => Object.defineProperty(navigator, 'onLine', { get: () => false }))
    }
    await open(pg, locale, def.slug ?? slug)
    if (def.boot) await need(pg, tag, 'main .screen-skeleton')
    else await need(pg, tag, def.wait)
    if (name === 'state-loading') await pg.waitForTimeout(1500)
    if (def.offline) {
      await ctx.setOffline(true)
      await need(pg, tag, 'main[data-state="cached"]')
    }
    if (def.press) {
      await pg.locator(def.press).click()
      await need(pg, tag, def.then ?? '[role="alertdialog"]')
    }
    if (def.focus) {
      // A key press first, so the browser draws the ring as it does for a keyboard.
      await pg.keyboard.press('Shift')
      await pg.locator(def.focus).first().focus()
    }
    if (def.print) await pg.emulateMedia({ media: 'print', colorScheme: scheme })
    if (def.paper) {
      for (const fault of await pg.evaluate(paintedOnPaper)) problems.push(`paper ${tag}: ${fault}`)
    }
    if (def.element) {
      const file = join(OUT, `${tag}.png`)
      await pg.evaluate(() => document.fonts.ready)
      await pg.waitForTimeout(600)
      await pg.locator(def.element).screenshot({ path: file })
      written.push(file)
    } else await shot(pg, tag)
  } finally {
    await ctx.close()
  }
}

// Relevé: the five states, a failed and a missing year, the simulator, the focus ring and paper.
const RELEVE_SHOTS = {
  'state-boot': { boot: true, state: 'loading' },
  'state-loading': { opts: { hangReport: true }, state: 'loading' },
  'state-empty': { opts: { emptyReport: true }, state: 'empty' },
  'state-error': { opts: { failReport: true }, state: 'error' },
  'state-cached': { state: 'cached', offline: true },
  'state-gated': { opts: { noEnrollments: true }, state: 'gated' },
  'year-failed': { opts: { failedYear: true } },
  'year-missing': { opts: { noAnnual: true } },
  simulator: { simulate: true },
  'focus-ring': { focus: true },
  print: { print: true },
  'print-simulator': { print: true, simulate: true },
}

/** What paper must not carry: a painted ground, a light ink, the coastline or the tab bar. */
const paintedOnPaper = () => {
  const clear = ['rgba(0, 0, 0, 0)', 'rgb(255, 255, 255)']
  const found = []
  for (const node of document.querySelectorAll('html, body, body *')) {
    if (!node.checkVisibility() || node.closest('.sr-only') !== null) continue
    const style = getComputedStyle(node)
    if (node.matches('.coast, .coast *, nav, nav *')) found.push(`${node.tagName}.${node.className} shows`)
    if (!clear.includes(style.backgroundColor)) found.push(`${node.tagName} background ${style.backgroundColor}`)
    const writes = [...node.childNodes].some((child) => child.nodeType === 3 && child.textContent.trim() !== '')
    if (writes && style.color !== 'rgb(0, 0, 0)') found.push(`${node.tagName} ink ${style.color}`)
  }
  return [...new Set(found)].slice(0, 8)
}

async function captureReleveState(name, locale, scheme, width) {
  const tag = `${name}-releve-${locale}-${scheme}-${width}`
  const def = RELEVE_SHOTS[name]
  const ctx = await context(scheme, width)
  const pg = await newPage(ctx, tag, def.opts ?? {})
  try {
    // The prerendered frame: what paints before any script arrives.
    if (def.boot) await pg.route('**/_astro/**', (route) => route.abort())
    await open(pg, locale, 'releve')
    if (def.offline) {
      await need(pg, tag, 'main.releve[data-state="ready"] [data-period]')
      await ctx.setOffline(true)
    }
    await need(pg, tag, `main.releve[data-state="${def.state ?? 'ready'}"]`)
    if (def.state === 'loading') await pg.waitForTimeout(1500)
    if (def.simulate) {
      await pg.locator('button[data-action="simulate"]').click()
      await need(pg, tag, '[data-simulator] input')
      await pg.locator('[data-simulator] input').first().fill('4')
    }
    if (def.focus) {
      await pg.locator('.releve-actions button').first().focus()
      await pg.keyboard.press('Tab')
    }
    if (def.print) {
      await pg.emulateMedia({ media: 'print', colorScheme: scheme })
      for (const fault of await pg.evaluate(paintedOnPaper)) problems.push(`paper ${tag}: ${fault}`)
    }
    await shot(pg, tag)
  } finally {
    await ctx.close()
  }
}

const tasks = []
for (const locale of LOCALES) {
  for (const scheme of SCHEMES) {
    for (const width of WIDTHS) {
      if (wanted('connexion')) tasks.push(() => captureConnexion(locale, scheme, width))
      for (const name of Object.keys(SCREENS)) {
        if (wanted(name)) tasks.push(() => captureScreen(name, locale, scheme, width))
      }
    }
    if (wanted('notes-states')) {
      for (const state of ['state-loading', 'state-empty', 'state-error', 'state-cached', 'state-gated']) {
        tasks.push(() => captureNotesState(state, locale, scheme))
      }
    }
    if (wanted('releve-states')) {
      for (const width of WIDTHS) {
        for (const name of Object.keys(RELEVE_SHOTS)) {
          tasks.push(() => captureReleveState(name, locale, scheme, width))
        }
      }
    }
    if (wanted('notes-detail-states')) {
      for (const width of WIDTHS) {
        for (const name of Object.keys(DETAIL_SHOTS)) {
          tasks.push(() => captureDetailState(name, locale, scheme, width))
        }
      }
    }
    if (wanted('connexion-states')) {
      for (const width of WIDTHS) {
        for (const name of Object.keys(CONNEXION_SHOTS)) {
          tasks.push(() => captureConnexionState(name, locale, scheme, width))
        }
      }
    }
    for (const slug of Object.keys(PAGE_SHOTS)) {
      if (!wanted(`${slug}-states`)) continue
      for (const width of WIDTHS) {
        for (const name of Object.keys(PAGE_SHOTS[slug])) {
          tasks.push(() => capturePageState(slug, name, locale, scheme, width))
        }
      }
    }
    if (wanted('situation-closed')) tasks.push(() => captureSituationClosed(locale, scheme))
  }
}

let next = 0
async function worker() {
  while (next < tasks.length) {
    const task = tasks[next++]
    // One retry: the first pages of a run sometimes miss the 30s goto while Chromium warms up.
    try {
      await task()
    } catch {
      try {
        await task()
      } catch (error) {
        problems.push(`task failed twice: ${error.message.split('\n')[0]}`)
      }
    }
  }
}
try {
  await Promise.all(Array.from({ length: CONCURRENCY }, worker))
} finally {
  await browser.close()
  server.close()
}

console.log(`${written.length} files in ${OUT}`)
for (const path of [...unhandled].sort()) console.log('UNHANDLED api path', path)
for (const problem of problems) console.log('PROBLEM', problem)
if (tasks.length === 0) {
  console.log(`no screen matched: ${[...ONLY].join(' ')}`)
  process.exitCode = 1
}
if (problems.length > 0) process.exitCode = 1
