import {
  SESSION_STORAGE_KEY,
  cookieAuth,
  createProgresClient,
  type FetchLike,
  type ProgresClient,
  type SessionIdentity,
  type StorageLike,
  type StudentUuid,
} from '@progres/client'
import { createStudentKeys } from '@progres/hooks'
import { ALGIERS_OFFSET_MS } from '@progres/hooks/schedule'
import type { Locale } from '@progres/i18n'
import { browserStorage } from '../session/browserStorage'
import { setDemoMode } from '../session/demoFlag'
import { DEMO_LATEST_PERIOD } from './demoFacts'
import { LAST_ACTIVITY_KEY, recordActivity } from '../session/idle'
import { webQueryCache } from '../session/queryCache'

/** Fictional student identity for Demo mode (`GLOSSARY.md`, ADR 0009). Zero Credential. */
export const DEMO_UUID = '3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a' as StudentUuid
export const DEMO_DIA_CURRENT = 12
export const DEMO_DIA_PREVIOUS = 11

export const DEMO_SESSION_IDENTITY: SessionIdentity = {
  uuid: DEMO_UUID,
  individualId: 7,
  establishmentId: 2,
  userId: 3,
  userName: '202540000017',
  matricule: '202540000017',
  expiresAt: null,
}

const PHOTO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9d3df"/><stop offset="1" stop-color="#9fb0c4"/></linearGradient></defs><rect width="300" height="400" fill="url(#g)"/><circle cx="150" cy="150" r="62" fill="#5b6b80"/><path d="M40 400c0-96 48-148 110-148s110 52 110 148z" fill="#5b6b80"/></svg>`

const ENROLLMENTS = [
  {
    id: DEMO_DIA_CURRENT,
    uuid: '00000000-0000-4000-8000-000000000012',
    anneeAcademiqueCode: '2026/2027',
    anneeAcademiqueId: 4,
    etablissementId: 2,
    numeroInscription: '2026240001734',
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
    id: DEMO_DIA_PREVIOUS,
    uuid: '00000000-0000-4000-8000-000000000011',
    anneeAcademiqueCode: '2025/2026',
    anneeAcademiqueId: 3,
    etablissementId: 2,
    numeroInscription: '2025240001734',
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

const STUDENT = {
  id: 7,
  nomLatin: 'Mansouri',
  nomArabe: 'منصوري',
  prenomLatin: 'Inès',
  prenomArabe: 'إيناس',
  dateNaissance: '12/03/2006',
  lieuNaissance: 'Oran',
  lieuNaissanceArabe: 'وهران',
  nss: '060312310045123',
  accepter_cgu: true,
}

const PERIODS_L2 = [
  { id: 21, code: 'S3', rang: 1, libelleLongLt: 'Semestre 3', libelleLongAr: 'السداسي الثالث' },
  { id: 22, code: 'S4', rang: 2, libelleLongLt: 'Semestre 4', libelleLongAr: 'السداسي الرابع' },
]

const PERIODS_L1 = [
  { id: 11, code: 'S1', rang: 1, libelleLongLt: 'Semestre 1', libelleLongAr: 'السداسي الأول' },
  { id: 12, code: 'S2', rang: 2, libelleLongLt: 'Semestre 2', libelleLongAr: 'السداسي الثاني' },
]

type ModuleSpec = readonly [
  id: number,
  fr: string,
  ar: string,
  coefficient: number,
  periodId: number,
  exam: number | null,
  cc: number | null,
  ccAbsent: boolean,
]

const MODULES_L2: readonly ModuleSpec[] = [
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

const MODULES_L1: readonly ModuleSpec[] = [
  [101, 'Analyse 1', 'التحليل 1', 4, 11, 12.5, 13, false],
  [102, 'Algèbre 1', 'الجبر 1', 3, 11, 11, 12.5, false],
  [103, 'Algorithmique et programmation 1', 'الخوارزميات والبرمجة 1', 4, 11, 15, 16, false],
  [104, 'Structure machine 1', 'بنية الآلة 1', 3, 11, 10.5, 11.5, false],
  [201, 'Analyse 2', 'التحليل 2', 4, 12, 11.5, 12, false],
  [202, 'Algorithmique et programmation 2', 'الخوارزميات والبرمجة 2', 4, 12, 14.5, 15.5, false],
]

const buildExamGrades = (diaId: number, rows: readonly ModuleSpec[]) =>
  rows.map(([id, fr, ar, coefficient, idPeriode, exam]) => {
    const open = diaId === DEMO_DIA_CURRENT && id === 302
    const closed = diaId === DEMO_DIA_CURRENT && id === 303
    const label =
      idPeriode === 21
        ? 'Session normale S3'
        : idPeriode === 22
          ? 'Session normale S4'
          : idPeriode === 11
            ? 'Session normale S1'
            : 'Session normale S2'
    return {
      id: id * 10,
      id_dia: diaId,
      idPeriode,
      planningSessionId: 500 + idPeriode,
      planningSessionIntitule: label,
      rattachementMcId: id,
      rattachementMcCoefficient: coefficient,
      mcLibelleFr: fr,
      mcLibelleAr: ar,
      noteExamen: exam,
      autorisationDemandeRecours: open || closed,
      recoursDemande: false,
      recoursAccorde: false,
      dateDebutDepotRecours: open ? '2026-11-30' : closed ? '2026-11-12' : null,
      dateLimiteDepotRecours: open ? '2027-06-30' : closed ? '2026-11-20' : null,
    }
  })

const periodLabel = (idPeriode: number): readonly [string, string] => {
  switch (idPeriode) {
    case 21:
      return ['Semestre 3', 'السداسي الثالث']
    case 22:
      return ['Semestre 4', 'السداسي الرابع']
    case 11:
      return ['Semestre 1', 'السداسي الأول']
    default:
      return ['Semestre 2', 'السداسي الثاني']
  }
}

const buildCcGrades = (diaId: number, rows: readonly ModuleSpec[]) =>
  rows.map(([id, fr, ar, , idPeriode, , cc, absent]) => {
    const [llPeriode, llPeriodeAr] = periodLabel(idPeriode)
    return {
      id: id * 10 + 1,
      id_dia: diaId,
      apCode: `AP${id}`,
      llPeriode,
      llPeriodeAr,
      rattachementMcMcLibelleFr: fr,
      rattachementMcMcLibelleAr: ar,
      note: cc,
      absent,
      observation: absent ? 'Absence justifiée' : null,
      autorisationDemandeRecours: diaId === DEMO_DIA_CURRENT && id === 302,
      recoursDemande: false,
      recoursAccorde: false,
    }
  })

const makeSession = (
  id: number,
  day: number,
  from: string,
  to: string,
  room: string,
  fr: string,
  ar: string,
  apCode: string,
  kindFr: string,
  kindAr: string,
) => ({
  id,
  apCode,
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

const CM = ['CM', 'Cours magistral', 'محاضرة'] as const
const TD = ['TD', 'Travaux dirigés', 'أعمال موجهة'] as const
const TP = ['TP', 'Travaux pratiques', 'أعمال تطبيقية'] as const
const ALGO = ['Algorithmique et structures de données', 'الخوارزميات وهياكل البيانات'] as const
const BDD = ['Bases de données', 'قواعد البيانات'] as const
const ARCHI = ['Architecture des ordinateurs', 'هندسة الحواسيب'] as const
const SE = ['Systèmes d’exploitation 1', 'أنظمة التشغيل 1'] as const
const PROBA = ['Probabilités et statistiques', 'الاحتمالات والإحصاء'] as const
const ANGLAIS = ['Anglais technique', 'الإنجليزية التقنية'] as const

const TIMETABLE_L2 = [
  makeSession(1, 0, '08:30', '10:00', 'A3', ...ALGO, ...CM),
  makeSession(2, 0, '10:15', '11:45', 'B07', ...ALGO, ...TD),
  makeSession(3, 0, '13:00', '14:30', 'S12', ...ANGLAIS, ...TD),
  makeSession(4, 1, '08:30', '10:00', 'A3', ...BDD, ...CM),
  makeSession(5, 1, '10:15', '11:45', 'S14', ...ARCHI, ...TD),
  makeSession(6, 2, '08:30', '10:00', 'A1', ...SE, ...CM),
  makeSession(7, 2, '10:15', '11:45', 'L2', ...SE, ...TP),
  makeSession(8, 2, '14:00', '15:30', 'A1', ...PROBA, ...CM),
  makeSession(9, 3, '08:30', '10:00', 'B12', ...ALGO, ...CM),
  makeSession(10, 3, '10:15', '11:45', 'A04', ...BDD, ...TD),
  makeSession(11, 3, '13:00', '14:30', 'S14', ...PROBA, ...TD),
  makeSession(12, 4, '08:30', '10:00', 'A2', ...ARCHI, ...CM),
  makeSession(13, 4, '10:15', '11:45', 'L1', ...BDD, ...TP),
]

const DAY_MS = 24 * 60 * 60 * 1000
const WEDNESDAY = 3
/** More than the 24 h a cached answer is served for, so a demo opened again still looks ahead. */
const EXAM_LEAD_DAYS = 3
/** Days from the first exam to the announcement's deadline: the Sunday after the last one. */
const DEADLINE_DAY = 11

/**
 * The first day of the demo's exam session, as midnight UTC of the Algiers date: the first
 * Wednesday at least `EXAM_LEAD_DAYS` away. The demo has no season of its own, so its dates are
 * worked out when it answers.
 */
const examSessionStart = (now: number): number => {
  const today = Math.floor((now + ALGIERS_OFFSET_MS) / DAY_MS) * DAY_MS
  const earliest = today + EXAM_LEAD_DAYS * DAY_MS
  return earliest + ((WEDNESDAY - new Date(earliest).getUTCDay() + 7) % 7) * DAY_MS
}

const examDate = (now: number, dayOfSession: number): string =>
  new Date(examSessionStart(now) + dayOfSession * DAY_MS).toISOString().slice(0, 10)

/** Wednesday, Thursday, then Sunday and Monday, past the Algerian weekend. */
const examsL2 = (now: number) => [
  { dateExamen: examDate(now, 0), heureDebut: '09:00', duree: 120, libelleSalle: 'A3', mcLibelleFr: ALGO[0], mcLibelleAr: ALGO[1], libellePeriode: 'Semestre 3', libellePeriodeAr: 'السداسي الثالث', typeSession: 'Normale' },
  { dateExamen: examDate(now, 1), heureDebut: '09:00', duree: 120, libelleSalle: 'A3', mcLibelleFr: BDD[0], mcLibelleAr: BDD[1], libellePeriode: 'Semestre 3', libellePeriodeAr: 'السداسي الثالث', typeSession: 'Normale' },
  { dateExamen: examDate(now, 4), heureDebut: '10:00', duree: 90, libelleSalle: 'A2', mcLibelleFr: ARCHI[0], mcLibelleAr: ARCHI[1], libellePeriode: 'Semestre 3', libellePeriodeAr: 'السداسي الثالث', typeSession: 'Normale' },
  { dateExamen: examDate(now, 5), heureDebut: '14:00', duree: 60, libelleSalle: 'S12', mcLibelleFr: ANGLAIS[0], mcLibelleAr: ANGLAIS[1], libellePeriode: 'Semestre 3', libellePeriodeAr: 'السداسي الثالث', typeSession: 'Normale' },
]

const reportModule = (
  [fr, ar]: readonly [string, string],
  coefficient: number,
  moyenneGenerale: number,
  creditObtenu: number,
) => ({
  id_bilan_ue: 1,
  mcLibelleFr: fr,
  mcLibelleAr: ar,
  coefficient,
  moyenneGenerale,
  creditObtenu,
})

const PERIOD_REPORTS_L2 = [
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
    periodeLibelleFr: DEMO_LATEST_PERIOD.fr,
    periodeLibelleAr: DEMO_LATEST_PERIOD.ar,
    niveauLibelleLongLt: 'Licence 2',
    niveauLibelleLongAr: 'السنة الثانية ليسانس',
    moyenneSemestre: DEMO_LATEST_PERIOD.average,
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

const PERIOD_REPORTS_L1 = [
  {
    id: 21,
    periodeLibelleFr: 'Semestre 1',
    periodeLibelleAr: 'السداسي الأول',
    niveauLibelleLongLt: 'Licence 1',
    niveauLibelleLongAr: 'السنة الأولى ليسانس',
    moyenneSemestre: 12.95,
    creditAcquis: 30,
    bilanUes: [
      {
        id_bilan_session: 11,
        ueLibelleFr: 'UE fondamentale 1',
        ueLibelleAr: 'وحدة أساسية 1',
        ueNatureLcFr: 'Fondamentale',
        ueNatureLcAr: 'أساسية',
        moyenne: 12.95,
        credit: 30,
        creditAcquis: 30,
        bilanMcs: [
          reportModule(['Analyse 1', 'التحليل 1'], 4, 12.7, 8),
          reportModule(['Algèbre 1', 'الجبر 1'], 3, 11.6, 7),
          reportModule(['Algorithmique et programmation 1', 'الخوارزميات والبرمجة 1'], 4, 15.4, 8),
          reportModule(['Structure machine 1', 'بنية الآلة 1'], 3, 10.9, 7),
        ],
      },
    ],
  },
]

const ANNUAL_REPORT_L2 = [
  { moyenne: 12.31, creditAcquis: 60, typeDecisionLibelleFr: 'Admis', typeDecisionLibelleAr: 'ناجح' },
]

const ANNUAL_REPORT_L1 = [
  { moyenne: 12.95, creditAcquis: 60, typeDecisionLibelleFr: 'Admis', typeDecisionLibelleAr: 'ناجح' },
]

const DISCHARGE = [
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

const TRANSPORT_REQUEST = {
  id: 5501,
  dateDemandeTransport: '2026-09-20',
  dateExpirationCardSetram: '2027-06-30',
  qrCodeCardSetram: 'SETRAM-DEMO-2026-0045123',
  transportPayed: true,
}

const SETRAM_CARD = {
  qrCodeCardSetram: 'SETRAM-DEMO-2026-0045123',
  dateExpirationCardSetram: '2027-06-30',
}

const ACCOMMODATIONS = [
  {
    anneeAcademiqueLibelleFr: '2026/2027',
    llPrestataire: 'ONOU, Office national des œuvres universitaires',
    llResidence: 'Résidence universitaire Es Sénia 2',
    pavillonAffecte: 'Pavillon 7, chambre 214',
  },
  {
    anneeAcademiqueLibelleFr: '2025/2026',
    llPrestataire: 'ONOU, Office national des œuvres universitaires',
    llResidence: 'Résidence universitaire Es Sénia 2',
    pavillonAffecte: 'Pavillon 3, chambre 108',
  },
]

/** The text carries a date worked out now, so its English is here and not in `EN`. */
const banners = (now: number) => {
  const deadline = (locale: Locale): string =>
    new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
      examSessionStart(now) + DEADLINE_DAY * DAY_MS,
    )
  return [
    {
      id: 1,
      titleFr: 'Dépôt des demandes d’hébergement',
      titleAr: 'إيداع طلبات الإيواء',
      descriptionFr:
        demoLanguage() === 'en'
          ? `Requests for the second semester are open until ${deadline('en')}.`
          : `Les demandes pour le second semestre sont ouvertes jusqu’au ${deadline('fr')}.`,
      descriptionAr: `طلبات السداسي الثاني مفتوحة إلى غاية ${deadline('ar')}.`,
      url: null,
      image: null,
    },
  ]
}

/**
 * The demo speaks the language of the page. MESRS sends each label in French and Arabic, so
 * Arabic needs no help; the Latin field is where English goes, and these tables put it there, by
 * the exact value, so `/en/` shows the demo in English while real data keeps showing the French.
 * `AR` covers the few values MESRS sends in one language only.
 */
const EN: Readonly<Record<string, string>> = {
  'Mathématiques et informatique': 'Mathematics and computer science',
  'Licence 1': 'Bachelor year 1',
  'Licence 2': 'Bachelor year 2',
  'Université Oran 1 Ahmed Ben Bella': 'Ahmed Ben Bella University, Oran 1',
  Informatique: 'Computer science',
  'Semestre 1': 'Semester 1',
  'Semestre 2': 'Semester 2',
  'Semestre 3': 'Semester 3',
  'Semestre 4': 'Semester 4',
  'Session normale S1': 'Regular session S1',
  'Session normale S2': 'Regular session S2',
  'Session normale S3': 'Regular session S3',
  'Session normale S4': 'Regular session S4',
  'Absence justifiée': 'Excused absence',
  'Cours magistral': 'Lecture',
  'Travaux dirigés': 'Tutorial',
  'Travaux pratiques': 'Lab session',
  Normale: 'Regular',
  'Algorithmique et structures de données': 'Algorithms and data structures',
  'Bases de données': 'Databases',
  'Architecture des ordinateurs': 'Computer architecture',
  'Systèmes d’exploitation 1': 'Operating systems 1',
  'Probabilités et statistiques': 'Probability and statistics',
  'Anglais technique': 'Technical English',
  'Théorie des langages': 'Language theory',
  'Programmation orientée objet': 'Object-oriented programming',
  'Réseaux informatiques': 'Computer networks',
  'Génie logiciel': 'Software engineering',
  'Analyse 1': 'Analysis 1',
  'Analyse 2': 'Analysis 2',
  'Algèbre 1': 'Algebra 1',
  'Algorithmique et programmation 1': 'Algorithms and programming 1',
  'Algorithmique et programmation 2': 'Algorithms and programming 2',
  'Structure machine 1': 'Machine structure 1',
  'UE fondamentale 1': 'Fundamental unit 1',
  'UE fondamentale 2': 'Fundamental unit 2',
  'UE fondamentale 3': 'Fundamental unit 3',
  'UE transversale': 'Transversal unit',
  'UE méthodologique': 'Methodological unit',
  Fondamentale: 'Fundamental',
  Transversale: 'Transversal',
  Méthodologique: 'Methodological',
  Admis: 'Passed',
  'Ouvrage non restitué à la bibliothèque centrale': 'Book not returned to the central library',
  'ONOU, Office national des œuvres universitaires': 'ONOU, National Office of University Services',
  'Résidence universitaire Es Sénia 2': 'Es Sénia 2 university residence',
  'Pavillon 7, chambre 214': 'Block 7, room 214',
  'Pavillon 3, chambre 108': 'Block 3, room 108',
  'Groupe 2': 'Group 2',
  'Groupe 4': 'Group 4',
  'Dépôt des demandes d’hébergement': 'Accommodation requests are open',
}

const AR: Readonly<Record<string, string>> = {
  'Ouvrage non restitué à la bibliothèque centrale': 'كتاب لم يُرجَع إلى المكتبة المركزية',
  'ONOU, Office national des œuvres universitaires': 'الديوان الوطني للخدمات الجامعية',
  'Résidence universitaire Es Sénia 2': 'الإقامة الجامعية السانية 2',
  'Pavillon 7, chambre 214': 'الجناح 7، الغرفة 214',
  'Pavillon 3, chambre 108': 'الجناح 3، الغرفة 108',
  'Groupe 2': 'الفوج 2',
  'Groupe 4': 'الفوج 4',
  'Section A': 'القسم أ',
}

/** The language of the page the demo is answering for; the language switch reloads the page. */
export const demoLanguage = (): string =>
  typeof document === 'undefined' ? '' : document.documentElement.lang

/** The language the demo's cached answers were fetched in. */
export const DEMO_LANGUAGE_KEY = 'progres.demo.language'

/**
 * The demo answers in the language of the page, so a copy cached on the French page must not be
 * read on the English one. When the language differs from the one the cache was filled in, the
 * demo's cached answers go and the next read asks the fixtures again. A first visit only notes
 * the language.
 */
export async function alignDemoLanguage(
  store: StorageLike | null = browserStorage(),
): Promise<void> {
  if (store === null || typeof document === 'undefined') return
  const language = document.documentElement.lang
  try {
    const previous = store.getItem(DEMO_LANGUAGE_KEY)
    if (previous === language) return
    store.setItem(DEMO_LANGUAGE_KEY, language)
    if (previous === null) return
    await webQueryCache().clear()
  } catch {
    // Blocked storage or IndexedDB: the demo still answers, from whatever it can read.
  }
}

const localise = (text: string): string => {
  const language = demoLanguage()
  const table = language === 'en' ? EN : language === 'ar' ? AR : null
  if (table === null) return text
  let out = text
  for (const [from, to] of Object.entries(table)) {
    out = out.split(JSON.stringify(from)).join(JSON.stringify(to))
  }
  return out
}

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(localise(JSON.stringify(body)), {
    status,
    headers: { 'content-type': 'application/json' },
  })

const urlPathname = (input: RequestInfo | URL): string => {
  const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  return new URL(raw, 'https://demo.local').pathname
}

const extractDiaId = (path: string, pattern: RegExp): number => {
  const match = path.match(pattern)
  return match === null ? DEMO_DIA_CURRENT : Number(match[1])
}

/**
 * 100% client-side `FetchLike` fixture transport for Demo mode (ADR 0009).
 * Answers every read route with realistic fictional data across 2 Enrollments and rejects writes.
 */
export const demoFetch: FetchLike = async (input, init) => {
  const method = (init?.method ?? 'GET').toUpperCase()
  const path = urlPathname(input)

  // The one POST that is only a question: whether the account has two-factor on. A demo has none.
  if (method === 'POST' && path === '/api/authentication/v1/mfa/isMfaEnabled') {
    return jsonResponse({ mfaEnable: false })
  }

  // Writes are strictly disabled in Demo mode (GLOSSARY.md, ADR 0009).
  if (method !== 'GET' && method !== 'HEAD') {
    return jsonResponse({ error: 'demo_writes_disabled' }, 403)
  }

  const p = path.replace(/^\/api\/infos/, '')
  if (p === '/configuration') return jsonResponse({})
  if (p === '/AnneeAcademiqueEncours') return jsonResponse({ id: 4, code: '2026/2027' })
  if (/\/individu$/.test(p)) return jsonResponse(STUDENT)
  if (/\/bac\/[^/]+\/dias$/.test(p)) return jsonResponse(ENROLLMENTS)
  if (p.startsWith('/image/')) {
    return new Response(PHOTO_SVG, { status: 200, headers: { 'content-type': 'image/svg+xml' } })
  }
  // Demo shows the ministry crest: the logo route answers an empty string, which the client reads as none.
  if (p.startsWith('/logoEtablissement/')) return jsonResponse('')
  if (p === '/bannerInformations') return jsonResponse(banners(Date.now()))
  if (/^\/dia\/(\d+)\/groups$/.test(p)) {
    const diaId = extractDiaId(p, /^\/dia\/(\d+)\/groups$/)
    return jsonResponse([
      {
        id: diaId === DEMO_DIA_CURRENT ? 91 : 81,
        nomGroupePedagogique: diaId === DEMO_DIA_CURRENT ? 'Groupe 2' : 'Groupe 4',
        nomSection: 'Section A',
        periodeId: diaId === DEMO_DIA_CURRENT ? 21 : 11,
        periodeLibelleLongLt: diaId === DEMO_DIA_CURRENT ? 'Semestre 3' : 'Semestre 1',
      },
    ])
  }
  if (/^\/niveau\/(\d+)\/periodes$/.test(p)) {
    const niveauId = extractDiaId(p, /^\/niveau\/(\d+)\/periodes$/)
    return jsonResponse(niveauId === 2 ? PERIODS_L1 : PERIODS_L2)
  }
  if (/^\/planningSession\/dia\/(\d+)\/noteExamens$/.test(p)) {
    const diaId = extractDiaId(p, /^\/planningSession\/dia\/(\d+)\/noteExamens$/)
    return jsonResponse(
      buildExamGrades(diaId, diaId === DEMO_DIA_PREVIOUS ? MODULES_L1 : MODULES_L2),
    )
  }
  if (/^\/controleContinue\/dia\/(\d+)\/notesCC$/.test(p)) {
    const diaId = extractDiaId(p, /^\/controleContinue\/dia\/(\d+)\/notesCC$/)
    return jsonResponse(
      buildCcGrades(diaId, diaId === DEMO_DIA_PREVIOUS ? MODULES_L1 : MODULES_L2),
    )
  }
  if (/^\/seanceEmploi\/inscription\/(\d+)$/.test(p)) {
    const diaId = extractDiaId(p, /^\/seanceEmploi\/inscription\/(\d+)$/)
    return jsonResponse(diaId === DEMO_DIA_PREVIOUS ? [] : TIMETABLE_L2)
  }
  if (/^\/Examens\/\d+\/niveau\/(\d+)\/examens$/.test(p)) {
    const niveauId = extractDiaId(p, /^\/Examens\/\d+\/niveau\/(\d+)\/examens$/)
    return jsonResponse(niveauId === 2 ? [] : examsL2(Date.now()))
  }
  if (/\/dias\/(\d+)\/periode\/bilans$/.test(p)) {
    const diaId = extractDiaId(p, /\/dias\/(\d+)\/periode\/bilans$/)
    return jsonResponse(diaId === DEMO_DIA_PREVIOUS ? PERIOD_REPORTS_L1 : PERIOD_REPORTS_L2)
  }
  if (/\/dia\/(\d+)\/annuel\/bilan$/.test(p)) {
    const diaId = extractDiaId(p, /\/dia\/(\d+)\/annuel\/bilan$/)
    return jsonResponse(diaId === DEMO_DIA_PREVIOUS ? ANNUAL_REPORT_L1 : ANNUAL_REPORT_L2)
  }
  if (/\/quitus$/.test(p)) return jsonResponse(DISCHARGE)
  if (/\/(absences|exclusions|conges)$/.test(p)) return jsonResponse([])
  if (p.startsWith('/dettes/')) return jsonResponse({})
  if (p.startsWith('/demandeTransport/')) return jsonResponse(TRANSPORT_REQUEST)
  if (p.startsWith('/getCardeTransportSetram/')) return jsonResponse(SETRAM_CARD)
  if (p.startsWith('/wilayaInscription/')) return jsonResponse('31')
  if (/\/demandesHebregement$/.test(p)) return jsonResponse(ACCOMMODATIONS)

  return jsonResponse([], 200)
}

/**
 * Seeds the IndexedDB query cache with normalized Demo data so `Cartes` (which issues zero live
 * queries) renders immediately even on a direct visit (ADR 0009).
 */
export async function seedDemoCache(): Promise<void> {
  const client = createProgresClient({
    baseUrls: { progres: '' },
    auth: cookieAuth(),
    fetch: demoFetch,
    store: {
      load: async () => DEMO_SESSION_IDENTITY,
      save: async () => undefined,
      clear: async () => undefined,
    },
  })
  await client.restore()
  const keys = createStudentKeys(DEMO_UUID)
  const [enrollments, currentYear, profile, photo, accommodation, transport] = await Promise.all([
    client.getEnrollments(DEMO_UUID),
    client.getCurrentYear(),
    client.getStudent(DEMO_UUID),
    client.getStudentPhoto(DEMO_UUID),
    client.listAccommodationRequests(DEMO_UUID),
    demoTransportData(client),
  ])
  const cache = webQueryCache()
  await cache.start(client)
  cache.queryClient.setQueryData(keys.enrollments(), enrollments)
  cache.queryClient.setQueryData(keys.currentYear(), currentYear)
  cache.queryClient.setQueryData(keys.profile(), profile)
  cache.queryClient.setQueryData(keys.photo(), photo)
  // Hébergement keeps the selected year's rows under the enrollment's key, so seed the same.
  cache.queryClient.setQueryData(
    keys.accommodation(DEMO_DIA_CURRENT),
    accommodation.filter((row) => row.year === currentYear?.code),
  )
  cache.queryClient.setQueryData(keys.transportFacts(DEMO_DIA_CURRENT), transport)
  await cache.flush()
}

/**
 * The Transport screen's whole entry for the current enrollment. Transport reads this key back
 * as its data, so the seed carries every field it reads, not only the card Cartes needs.
 */
export async function demoTransportData(
  client: Pick<ProgresClient, 'getTransportRequest' | 'getSetramCard' | 'getRegistrationWilaya'>,
) {
  const [request, card, wilaya] = await Promise.all([
    client.getTransportRequest(DEMO_UUID, DEMO_DIA_CURRENT),
    client.getSetramCard(DEMO_UUID, DEMO_DIA_CURRENT),
    client.getRegistrationWilaya(DEMO_DIA_CURRENT),
  ])
  return { request, card, wilaya }
}

/**
 * Enters Demo mode: records the demo flag, fictional Session identity and activity timestamp,
 * and pre-seeds IndexedDB for `Cartes`. Zero network calls, zero Credential.
 */
export async function enterDemoMode(
  storage: StorageLike | null = browserStorage(),
): Promise<SessionIdentity> {
  setDemoMode(storage)
  await alignDemoLanguage(storage)
  try {
    storage?.setItem(SESSION_STORAGE_KEY, JSON.stringify(DEMO_SESSION_IDENTITY))
    // A kept session's record must not carry over: the demo keeps the thirty-minute idle end.
    storage?.removeItem(LAST_ACTIVITY_KEY)
  } catch {
    // Blocked storage: caller still gets the identity in memory.
  }
  recordActivity(storage, Date.now())
  try {
    await seedDemoCache()
  } catch {
    // IndexedDB may be unavailable in restricted/private contexts; live demo queries still work.
  }
  return DEMO_SESSION_IDENTITY
}
