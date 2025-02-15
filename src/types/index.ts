export interface AuthData {
  expirationDate: string;
  token: string;
  userId: number;
  uuid: string;
  idIndividu: number;
  etablissementId: number;
  userName: string;
}

export interface IIndividu {
  id: number;
  dateNaissance: string;
  lieuNaissance: string;
  lieuNaissanceArabe: string;
  nomArabe: string;
  nomLatin: string;
  nss: string;
  prenomArabe: string;
  prenomLatin: string;
}

export interface IDia {
  anneeAcademiqueCode: string;
  id: number;
  llEtablissementArabe: string;
  llEtablissementLatin: string;
  niveauId: number;
  niveauLibelleLongAr: string;
  niveauLibelleLongLt: string;
  ofLlDomaine: string;
  ofLlDomaineArabe: string;
  ofLlFiliere: string;
  ofLlFiliereArabe: string;
  ofLlSpecialite: string | null;
  ofLlSpecialiteArabe: string | null;
  ouvertureOffreFormationId: number;
  refLibelleCycle: string;
  refLibelleCycleAr: string;
  situationId: number;
}

export interface INote {
  autorisationDemandeRecours: boolean;
  dateDebutDepotRecours: string;
  dateLimiteDepotRecours: string;
  id: number;
  idPeriode: number;
  libellePeriode: string;
  id_dia: number;
  mcLibelleAr: string;
  mcLibelleFr: string;
  noteExamen: number | null;
  planningSessionId: number;
  planningSessionIntitule: string;
  rattachementMcCoefficient: number;
  rattachementMcId: number;
}

export interface Group {
  id: number;
  nomGroupePedagogique: string;
  nomSection: string;
  periodeId: number;
  periodeLibelleLongLt: string;
}

export interface Period {
  code: string;
  id: number;
  libelleLongAr: string;
  libelleLongArCycle: string;
  libelleLongArNiveau: string;
  libelleLongFrCycle: string;
  libelleLongFrNiveau: string;
  libelleLongLt: string;
  rang: number;
}

export interface Exam {
  dateExamen: string;
  duree: number;
  heureDebut: string;
  libellePeriode: string;
  libellePeriodeAr: string;
  libelleSalle: string | null;
  mcLibelleAr: string;
  mcLibelleFr: string;
  typeSession: string;
}

export interface TransportRequest {
  dateDemandeTransport: string;
  dateExpirationCardSetram: string | null;
  id: number;
  qrCodeCardSetram: string | null;
  transportPayed: boolean | null;
}

export interface Coefficient {
  coefficientControleContinu: number;
  coefficientControleIntermediaire: number;
  coefficientExamen: number;
  mcLibelleAr: string;
  mcLibelleFr: string;
  periodeLibelleAr: string;
  periodeLibelleFr: string;
  anneeAcademiqueCode?: string;
}

export interface UserData {
  individu: IIndividu;
  image: string;
  auth: AuthData;
  dias: IDia[];
  currentDia?: IDia;
  groups?: Group[];
  periods?: Period[];
  examsByYear: Record<string, Exam[]>;
  exams?: Exam[];
  transportRequest?: TransportRequest;
  lastUpdate: number;
  coefficients?: Coefficient[];
  bilansByYear: Record<
    string,
    {
      periodeBilans: PeriodeBilan[];
      annualBilan: AnnualBilan | null;
    }
  >;
  examGradesByYear: Record<string, INote[]>;
  assessmentsByYear: Record<string, IAssessment[]>;
  discharge?: DischargeModel;
  subjectSchedule?: SubjectSchedule[];
  accommodation?: Accommodation[];
  isTestAccount?: boolean;
}

export interface BilanMc {
  coefficient: number;
  creditObtenu: number;
  id_bilan_ue: number;
  mcLibelleAr: string;
  mcLibelleFr: string;
  moyenneGenerale: number;
}

export interface BilanUe {
  bilanMcs: BilanMc[];
  credit: number;
  creditAcquis: number;
  id_bilan_session: number;
  moyenne: number;
  ueLibelleAr: string;
  ueLibelleFr: string;
  ueNatureLcAr: string;
  ueNatureLcFr: string;
}

export interface PeriodeBilan {
  bilanUes: BilanUe[];
  creditAcquis: number;
  id: number;
  moyenneSemestre: number;
  niveauLibelleLongAr: string;
  niveauLibelleLongLt: string;
  periodeLibelleAr: string;
  periodeLibelleFr: string;
}

export interface AnnualBilan {
  creditAcquis: number;
  moyenne: number;
  typeDecisionLibelleAr: string;
  typeDecisionLibelleFr: string;
}

export interface IAssessment {
  absent: boolean;
  apCode: string;
  autorisationDemandeRecours: boolean;
  id: number;
  id_dia: number;
  llPeriode: string;
  llPeriodeAr: string;
  note: number | null;
  observation: string | null;
  rattachementMcMcLibelleAr: string;
  rattachementMcMcLibelleFr: string;
}

export interface DischargeModel {
  departmentLevel: boolean;
  facultyLevel: boolean;
  centralLibraryLevel: boolean;
  scholarshipLevel: boolean;
  residenceLevel: boolean;
}

export interface SubjectSchedule {
  id: number;
  apCode: string;
  day: number;
  hourlyRangeStart: string;
  hourlyRangeEnd: string;
  locationDesignation: string | null;
  mcLibelleAr: string;
  mcLibelleFr: string;
  periodeLibelleAr: string;
  periodeLibelleFr: string;
  anneeAcademiqueCode: string;
}

export interface Accommodation {
  anneeAcademiqueLibelleFr: string;
  llPrestataire: string;
  llResidence: string;
  pavillonAffecte: string | null;
}
