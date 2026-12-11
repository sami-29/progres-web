<!--
  GENERATED FILE — DO NOT EDIT.
  Source: openapi/mesrs.openapi.yaml
  Regenerate: pnpm --filter @progres/client generate
-->

# MESRS operations and their evidence

34 operations: 30 verified, 4 inferred, 0 unverified.
Generated from `openapi/mesrs.openapi.yaml`; do not edit by hand.

| Method | Path | Operation | Summary | Evidence |
|---|---|---|---|---|
| `POST` | `/api/authentication/v1/` | `login` | Sign in and receive the Credential | verified |
| `POST` | `/api/authentication/v1/mfa/isMfaEnabled` | `getMfaStatus` | Check whether an account uses TOTP two-factor | verified |
| `POST` | `/api/authentication/v1/mfa/generate` | `generateMfaSecret` | Create a TOTP secret to enrol an authenticator app | verified |
| `POST` | `/api/authentication/v1/mfa/verifyToEnable` | `enableMfa` | Confirm a TOTP code and turn MFA on | verified |
| `POST` | `/api/authentication/v1/mfa/verifyToDisable` | `disableMfa` | Turn MFA off with a TOTP code | verified |
| `GET` | `/api/infos/configuration` | `getConfiguration` | Pre-authentication feature flags | verified |
| `GET` | `/api/infos/AnneeAcademiqueEncours` | `getCurrentAcademicYear` | The current academic year | verified |
| `GET` | `/api/infos/bac/{uuid}/individu` | `getStudent` | The student record | verified |
| `GET` | `/api/infos/image/{uuid}` | `getStudentPhoto` | Profile photo | verified |
| `GET` | `/api/infos/logoEtablissement/{etablissementId}` | `getEstablishmentLogo` | Logo of a university or school | inferred |
| `POST` | `/api/infos/acceptecgu/{uuid}` | `acceptTerms` | Accept the terms of use (CGU) | verified |
| `GET` | `/api/infos/bac/{uuid}/dias` | `listEnrollments` | Every enrollment the student has | verified |
| `GET` | `/api/infos/bac/{uuid}/anneeAcademique/{yearId}/dia` | `getEnrollmentForYear` | The enrollment for one academic year | verified |
| `GET` | `/api/infos/niveau/{niveauId}/periodes` | `listPeriods` | Periods of a level | verified |
| `GET` | `/api/infos/dia/{diaId}/groups` | `listGroups` | Pedagogical groups of an enrollment | verified |
| `GET` | `/api/infos/seanceEmploi/inscription/{diaId}` | `listSchedule` | Weekly timetable | verified |
| `GET` | `/api/infos/Examens/{ouvertureOffreFormationId}/niveau/{niveauId}/examens` | `listExams` | Exam schedule for an offer and level | verified |
| `GET` | `/api/infos/offreFormation/{ouvertureOffreFormationId}/niveau/{niveauId}/Coefficients` | `listCoefficients` | Module coefficients for an offer and level | verified |
| `GET` | `/api/infos/planningSession/dia/{diaId}/noteExamens` | `listExamGrades` | Exam grades for an enrollment | verified |
| `GET` | `/api/infos/controleContinue/dia/{diaId}/notesCC` | `listAssessmentGrades` | Continuous-assessment grades for an enrollment | verified |
| `GET` | `/api/infos/bac/{uuid}/dias/{diaId}/periode/bilans` | `listPeriodReports` | Per-period grade reports for an enrollment | verified |
| `GET` | `/api/infos/bac/{uuid}/dia/{diaId}/annuel/bilan` | `getAnnualReport` | Annual grade report | verified |
| `POST` | `/api/infos/noteExamens/dia/{diaId}/{moduleId}/recours/{motif}` | `appealExamGrade` | Appeal an exam grade | inferred |
| `POST` | `/api/infos/noteCC/dia/{diaId}/{moduleId}/recours/{motif}` | `appealAssessmentGrade` | Appeal a continuous-assessment grade | inferred |
| `GET` | `/api/infos/bac/{uuid}/quitus` | `getDischarge` | Discharge (quitus) status for the five university levels | verified |
| `GET` | `/api/infos/bac/{uuid}/absences` | `listAbsences` | Recorded absences | verified |
| `GET` | `/api/infos/bac/{uuid}/exclusions` | `listExclusions` | Exclusions (forfeited modules or exams) | verified |
| `GET` | `/api/infos/bac/{uuid}/conges` | `getAcademicLeave` | Academic leave (conge academique) status | verified |
| `GET` | `/api/infos/dettes/{uuid}` | `listDebts` | Outstanding fees | verified |
| `GET` | `/api/infos/demandeTransport/{uuid}/{diaId}` | `getTransportRequest` | Bus transport request for an enrollment | verified |
| `GET` | `/api/infos/getCardeTransportSetram/{uuid}/{diaId}` | `getSetramCard` | SETRAM transport card for an enrollment | inferred |
| `GET` | `/api/infos/wilayaInscription/{diaId}` | `getRegistrationWilaya` | Wilaya of registration for an enrollment | verified |
| `GET` | `/api/infos/bac/{uuid}/demandesHebregement` | `listAccommodationRequests` | University residence history | verified |
| `GET` | `/api/infos/bannerInformations` | `listBanners` | Home-screen announcements | verified |
