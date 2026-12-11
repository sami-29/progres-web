/**
 * GENERATED FILE — DO NOT EDIT.
 *
 * Source: openapi/mesrs.openapi.yaml
 * Regenerate: pnpm --filter @progres/client generate
 */

export interface paths {
    "/api/authentication/v1/": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Sign in and receive the Credential
         * @description JSON body, not form-encoded. With MFA enabled the password is sent only together with `mfaKey`. Success requires `token` and `uuid`; `expirationDate` is ignored by the official app, which relies on the JWT `exp` instead.
         */
        post: operations["login"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/authentication/v1/mfa/isMfaEnabled": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Check whether an account uses TOTP two-factor
         * @description Pre-login; the client renames `mfaEnable` to `mfaActive`.
         */
        post: operations["getMfaStatus"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/authentication/v1/mfa/generate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Create a TOTP secret to enrol an authenticator app */
        post: operations["generateMfaSecret"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/authentication/v1/mfa/verifyToEnable": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Confirm a TOTP code and turn MFA on
         * @description A returned `token` replaces the stored one.
         */
        post: operations["enableMfa"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/authentication/v1/mfa/verifyToDisable": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Turn MFA off with a TOTP code */
        post: operations["disableMfa"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/configuration": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Pre-authentication feature flags
         * @description The official app stores the body in redux and reads only `etuBac.config.urlApiProgres`, `urlApiResto` and `urlApiOnou`, which can redirect the client to a different origin at runtime. The rest of the shape is not captured.
         */
        get: operations["getConfiguration"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/AnneeAcademiqueEncours": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The current academic year
         * @description `AnneeAcademiqueEncours` is the correct spelling; `AnneeAcademicqueEncours` 404s.
         */
        get: operations["getCurrentAcademicYear"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/bac/{uuid}/individu": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The student record */
        get: operations["getStudent"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/image/{uuid}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Profile photo */
        get: operations["getStudentPhoto"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/logoEtablissement/{etablissementId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Logo of a university or school
         * @description A base64 string in a JSON body ("Gets the logo of the current university/school encoded as
         *     a Base64 String" in the community client's generated schema). Read-only. The image type is
         *     not stated upstream and the id field is unverified: our capture of `dias` names it
         *     `etablissementId`, community clients read `refEtablissementId` (ADR 0010).
         *
         */
        get: operations["getEstablishmentLogo"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/acceptecgu/{uuid}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Accept the terms of use (CGU)
         * @description Client-enforced only; server enforcement is unverified.
         */
        post: operations["acceptTerms"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/bac/{uuid}/dias": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Every enrollment the student has */
        get: operations["listEnrollments"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/bac/{uuid}/anneeAcademique/{yearId}/dia": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The enrollment for one academic year */
        get: operations["getEnrollmentForYear"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/niveau/{niveauId}/periodes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Periods of a level */
        get: operations["listPeriods"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/dia/{diaId}/groups": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Pedagogical groups of an enrollment */
        get: operations["listGroups"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/seanceEmploi/inscription/{diaId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Weekly timetable */
        get: operations["listSchedule"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/Examens/{ouvertureOffreFormationId}/niveau/{niveauId}/examens": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Exam schedule for an offer and level */
        get: operations["listExams"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/offreFormation/{ouvertureOffreFormationId}/niveau/{niveauId}/Coefficients": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Module coefficients for an offer and level */
        get: operations["listCoefficients"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/planningSession/dia/{diaId}/noteExamens": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Exam grades for an enrollment */
        get: operations["listExamGrades"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/controleContinue/dia/{diaId}/notesCC": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Continuous-assessment grades for an enrollment */
        get: operations["listAssessmentGrades"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/bac/{uuid}/dias/{diaId}/periode/bilans": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Per-period grade reports for an enrollment
         * @description Note the plural `dias` in this path and the singular `dia` in the annual one.
         */
        get: operations["listPeriodReports"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/bac/{uuid}/dia/{diaId}/annuel/bilan": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Annual grade report
         * @description Answers an array; the official app takes `[0]` and treats an empty array as missing.
         */
        get: operations["getAnnualReport"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/noteExamens/dia/{diaId}/{moduleId}/recours/{motif}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Appeal an exam grade
         * @description The `motif` segment is one of the two fixed French labels in the parameter enum, sent URL-encoded once whatever the student's language (ADR 0005). The path is confirmed against the shipped bundle; what MESRS stores and returns is inferred.
         */
        post: operations["appealExamGrade"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/noteCC/dia/{diaId}/{moduleId}/recours/{motif}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Appeal a continuous-assessment grade
         * @description Same `motif` caveat as the exam appeal.
         */
        post: operations["appealAssessmentGrade"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/bac/{uuid}/quitus": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Discharge (quitus) status for the five university levels
         * @description Answers an array of at most one row; the client reads its first element. Replaced the legacy `quittance.mesrs.dz` call (ADR 0007). The `sit_*` spelling was confirmed in the 2.5.0 bundle; the legacy web's `quitusDept`/`quitusBac` fields do not exist.
         */
        get: operations["getDischarge"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/bac/{uuid}/absences": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Recorded absences
         * @description The only capture is `[]`; the non-empty row shape is unknown.
         */
        get: operations["listAbsences"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/bac/{uuid}/exclusions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Exclusions (forfeited modules or exams)
         * @description The only capture is `[]`; the non-empty row shape is unknown.
         */
        get: operations["listExclusions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/bac/{uuid}/conges": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Academic leave (conge academique) status
         * @description The only capture is `[]`; the non-empty row shape is unknown.
         */
        get: operations["getAcademicLeave"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/dettes/{uuid}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Outstanding fees */
        get: operations["listDebts"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/demandeTransport/{uuid}/{diaId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Bus transport request for an enrollment
         * @description Returns no object at all when the student has no request; the only field the official app reads is `transportPayed`, its gate for the bus feature.
         */
        get: operations["getTransportRequest"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/getCardeTransportSetram/{uuid}/{diaId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * SETRAM transport card for an enrollment
         * @description Path keeps the upstream typo `Carde`. Shape inferred from the transport request.
         */
        get: operations["getSetramCard"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/wilayaInscription/{diaId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Wilaya of registration for an enrollment
         * @description A bare JSON string (the wilaya code), not an object; the only capture is a 4-byte JSON string.
         */
        get: operations["getRegistrationWilaya"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/bac/{uuid}/demandesHebregement": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** University residence history */
        get: operations["listAccommodationRequests"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/infos/bannerInformations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Home-screen announcements
         * @description Captured as an array of at most one row with nine keys.
         */
        get: operations["listBanners"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        LoginRequest: {
            /** @description Matricule */
            username: string;
            password: string;
            /** @description TOTP code; required only when the account has MFA enabled. */
            mfaKey?: string;
        };
        LoginResponse: {
            /** @description HS256 JWT; 24 h lifetime; no refresh */
            token: string;
            /** Format: uuid */
            uuid: string;
            userId?: number;
            idIndividu?: number;
            etablissementId?: number;
            userName?: string;
            /**
             * Format: date-time
             * @description Never read by the official app
             */
            expirationDate?: string;
        } & {
            [key: string]: unknown;
        };
        MfaStatusRequest: {
            username: string;
        };
        MfaStatusResponse: {
            mfaEnable: boolean;
        };
        MfaGenerateResponse: {
            /** @description TOTP secret, shown as a QR code */
            secret: string;
        } & {
            [key: string]: unknown;
        };
        MfaEnableRequest: {
            mfaKey: string;
            secret: string;
        };
        MfaEnableResponse: {
            valid: boolean;
            /** @description Replacement Credential when present */
            token?: string;
        } & {
            [key: string]: unknown;
        };
        MfaDisableRequest: {
            mfaKey: string;
        };
        MfaDisableResponse: {
            valid: boolean;
        };
        /** @description Pre-auth flags. The captured body is flat: fourteen `option*` booleans plus `newsPageUrl`,
         *     `ttl` and four `urlApi*` strings. The official app reads `urlApiProgres`, `urlApiResto` and
         *     `urlApiOnou` as runtime origin overrides; Progres ignores them and keeps its fixed upstream
         *     host (ADR 0007). Property types and the remaining names are not captured, so this schema
         *     stays permissive.
         *      */
        Configuration: {
            [key: string]: unknown;
        };
        AcademicYear: {
            id: number;
            /** @example 2025-2026 */
            code: string;
        } & {
            [key: string]: unknown;
        };
        Individu: {
            id?: number;
            dateNaissance?: string;
            lieuNaissance?: string;
            lieuNaissanceArabe?: string;
            nomArabe?: string;
            nomLatin?: string;
            nss?: string;
            prenomArabe?: string;
            prenomLatin?: string;
            accepter_cgu?: boolean;
        } & {
            [key: string]: unknown;
        };
        /** @description One enrollment. Latin labels use the `Lt` suffix, Arabic `Ar`, French `Fr`. */
        Dia: {
            id?: number;
            /**
             * Format: uuid
             * @description Used by the QR payload; never swapped with `id`
             */
            uuid?: string;
            anneeAcademiqueCode?: string;
            etablissementId?: number;
            /** @description The registration number printed on the student card */
            numeroInscription?: string;
            situationId?: number;
            niveauId?: number;
            niveauLibelleLongAr?: string;
            niveauLibelleLongLt?: string;
            ouvertureOffreFormationId?: number;
            refLibelleCycle?: string;
            refLibelleCycleAr?: string;
            llEtablissementArabe?: string;
            llEtablissementLatin?: string;
            ofLlDomaine?: string;
            ofLlDomaineArabe?: string;
            ofLlFiliere?: string;
            ofLlFiliereArabe?: string;
            ofLlSpecialite?: string | null;
            ofLlSpecialiteArabe?: string | null;
        } & {
            [key: string]: unknown;
        };
        Period: {
            id?: number;
            code?: string;
            rang?: number;
            libelleLongAr?: string;
            libelleLongLt?: string;
            libelleLongArCycle?: string;
            libelleLongArNiveau?: string;
            libelleLongFrCycle?: string;
            libelleLongFrNiveau?: string;
        } & {
            [key: string]: unknown;
        };
        Group: {
            id?: number;
            nomGroupePedagogique?: string;
            nomSection?: string;
            periodeId?: number;
            periodeLibelleLongLt?: string;
        } & {
            [key: string]: unknown;
        };
        SubjectSchedule: {
            id?: number;
            apCode?: string;
            /** @description 0 = Sunday */
            day?: number;
            hourlyRangeStart?: string;
            hourlyRangeEnd?: string;
            locationDesignation?: string | null;
            mcLibelleAr?: string;
            mcLibelleFr?: string;
            periodeLibelleAr?: string;
            periodeLibelleFr?: string;
            anneeAcademiqueCode?: string;
        } & {
            [key: string]: unknown;
        };
        Exam: {
            dateExamen?: string;
            duree?: number;
            heureDebut?: string;
            libellePeriode?: string;
            libellePeriodeAr?: string;
            libelleSalle?: string | null;
            mcLibelleAr?: string;
            mcLibelleFr?: string;
            typeSession?: string;
        } & {
            [key: string]: unknown;
        };
        Coefficient: {
            coefficientControleContinu?: number;
            coefficientControleIntermediaire?: number;
            coefficientExamen?: number;
            mcLibelleAr?: string;
            mcLibelleFr?: string;
            periodeLibelleAr?: string;
            periodeLibelleFr?: string;
            anneeAcademiqueCode?: string;
        } & {
            [key: string]: unknown;
        };
        /** @description Exam-grade row. `libellePeriode` is absent from every captured row, so the period label is
         *     resolved from `idPeriode` through the level's `periodes` list. Both `recoursDemande` and
         *     `recoursAccorde` were present on all captured rows (ADR 0005).
         *      */
        NoteExamen: {
            id?: number;
            id_dia?: number;
            idPeriode?: number;
            planningSessionId?: number;
            planningSessionIntitule?: string;
            rattachementMcId?: number;
            rattachementMcCoefficient?: number;
            mcLibelleAr?: string;
            mcLibelleFr?: string;
            noteExamen?: number | null;
            autorisationDemandeRecours?: boolean;
            recoursDemande?: boolean | null;
            recoursAccorde?: boolean | null;
            dateDebutDepotRecours?: string | null;
            dateLimiteDepotRecours?: string | null;
        } & {
            [key: string]: unknown;
        };
        /** @description Continuous-assessment row. `llPeriode`/`llPeriodeAr` carry the period label; there is no
         *     `idPeriode`. Both `recoursDemande` and `recoursAccorde` were present on all captured rows.
         *      */
        NoteCc: {
            id?: number;
            id_dia?: number;
            apCode?: string;
            llPeriode?: string;
            llPeriodeAr?: string;
            rattachementMcMcLibelleAr?: string;
            rattachementMcMcLibelleFr?: string;
            note?: number | null;
            absent?: boolean | null;
            observation?: string | null;
            autorisationDemandeRecours?: boolean;
            recoursDemande?: boolean | null;
            recoursAccorde?: boolean | null;
        } & {
            [key: string]: unknown;
        };
        PeriodReport: {
            id?: number;
            periodeLibelleFr?: string;
            periodeLibelleAr?: string;
            niveauLibelleLongLt?: string;
            niveauLibelleLongAr?: string;
            moyenneSemestre?: number;
            creditAcquis?: number;
            bilanUes?: components["schemas"]["ReportUnit"][];
        } & {
            [key: string]: unknown;
        };
        ReportUnit: {
            id_bilan_session?: number;
            ueLibelleFr?: string;
            ueLibelleAr?: string;
            ueNatureLcFr?: string;
            ueNatureLcAr?: string;
            moyenne?: number;
            credit?: number;
            creditAcquis?: number;
            bilanMcs?: components["schemas"]["ReportModule"][];
        } & {
            [key: string]: unknown;
        };
        ReportModule: {
            id_bilan_ue?: number;
            mcLibelleFr?: string;
            mcLibelleAr?: string;
            coefficient?: number;
            moyenneGenerale?: number;
            creditObtenu?: number;
        } & {
            [key: string]: unknown;
        };
        AnnualReport: {
            moyenne?: number;
            creditAcquis?: number;
            typeDecisionLibelleFr?: string;
            typeDecisionLibelleAr?: string;
        } & {
            [key: string]: unknown;
        };
        /** @description One status per level plus a rejection reason per level. The official app reads exactly these
         *     keys. Field types are unconfirmed (strings rendered as text in the app; the legacy web model
         *     used booleans for the same five levels).
         *      */
        Discharge: {
            /** @description Department level */
            sit_dep?: string | boolean | null;
            /** @description Faculty level */
            sit_bf?: string | boolean | null;
            /** @description Central library level */
            sit_bc?: string | boolean | null;
            /** @description Residence level */
            sit_ru?: string | boolean | null;
            /** @description Scholarship level */
            sit_brs?: string | boolean | null;
            sit_dep_motif_rejet?: string | null;
            sit_bf_motif_rejet?: string | null;
            sit_bc_motif_rejet?: string | null;
            sit_ru_motif_rejet?: string | null;
            sit_brs_motif_rejet?: string | null;
        } & {
            [key: string]: unknown;
        };
        Accommodation: {
            anneeAcademiqueLibelleFr?: string;
            llPrestataire?: string;
            llResidence?: string;
            pavillonAffecte?: string | null;
        } & {
            [key: string]: unknown;
        };
        /** @description One home-screen announcement; the nine keys below were captured. */
        BannerInformation: {
            id?: number;
            titleFr?: string;
            titleEn?: string;
            titleAr?: string;
            descriptionFr?: string;
            descriptionEn?: string;
            descriptionAr?: string;
            url?: string | null;
            image?: string | null;
        } & {
            [key: string]: unknown;
        };
        /** @description The endpoint exists (route and verb verified) and a capture showed an empty array, but the
         *     non-empty row shape is not captured. Kept permissive so the contract never invents fields.
         *      */
        UnverifiedRows: {
            [key: string]: unknown;
        }[] | null;
        /** @description The endpoint exists (route and verb verified) but its response fields are not captured.
         *     Kept permissive so the contract never invents property names; `null` is a captured empty
         *     response. Narrow it once a captured payload exists.
         *      */
        UnverifiedPayload: {
            [key: string]: unknown;
        } | null;
    };
    responses: {
        /** @description No `authorization` header at all. A malformed token does not land here: it gets `401`
         *     (verified 2026-10-28). `text/plain`, publicly cacheable upstream for an hour. Never
         *     treated as a session end.
         *      */
        MissingToken: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "text/plain": string;
            };
        };
        /** @description The session ended: the token is malformed, unsigned or expired, and the server does not
         *     say which. The only status that signs a student out.
         *      */
        Unauthorized: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "text/plain": string;
            };
        };
        /** @description Wrong credentials at login, or "forbidden / no data" on a data endpoint. Never a session end.
         *      */
        Forbidden: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "text/plain": string;
            };
        };
    };
    parameters: {
        /** @description The student's login uuid, not the enrollment uuid. */
        studentUuid: string;
        /** @description `dia.id` — the numeric enrollment id. The enrollment also has a `uuid`, which is what the QR payload uses, so the two must not be interchangeable. */
        diaId: number;
        /** @description `dia.etablissementId` — the establishment of an enrollment. */
        etablissementId: number;
        /** @description Academic year id (`AnneeAcademiqueEncours.id`). */
        yearId: number;
        niveauId: number;
        /** @description Program-offer opening id, on the enrollment. */
        offerId: number;
        /** @description Module (`rattachementMcId` on a grade row). */
        moduleId: number;
        /** @description One of the two fixed French labels the official app ships, sent with the trailing space removed and URL-encoded once (ADR 0005). The label never changes with the student's language. */
        motif: "Absence de la note de l'examen" | "erreur de notation";
    };
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    login: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LoginRequest"];
            };
        };
        responses: {
            /** @description Signed in */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LoginResponse"];
                };
            };
            403: components["responses"]["Forbidden"];
            /** @description Rate limited by the proxy, not by MESRS */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getMfaStatus: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MfaStatusRequest"];
            };
        };
        responses: {
            /** @description MFA flag */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MfaStatusResponse"];
                };
            };
        };
    };
    generateMfaSecret: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Secret for QR or manual entry; only `secret` is read */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MfaGenerateResponse"];
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    enableMfa: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MfaEnableRequest"];
            };
        };
        responses: {
            /** @description Code checked */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MfaEnableResponse"];
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    disableMfa: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MfaDisableRequest"];
            };
        };
        responses: {
            /** @description Code checked */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MfaDisableResponse"];
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    getConfiguration: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Flags */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Configuration"];
                };
            };
        };
    };
    getCurrentAcademicYear: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Current year, read for `code` and `id` */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AcademicYear"];
                };
            };
            400: components["responses"]["MissingToken"];
            401: components["responses"]["Unauthorized"];
        };
    };
    getStudent: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The student's login uuid, not the enrollment uuid. */
                uuid: components["parameters"]["studentUuid"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Student record */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Individu"];
                };
            };
            400: components["responses"]["MissingToken"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
        };
    };
    getStudentPhoto: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The student's login uuid, not the enrollment uuid. */
                uuid: components["parameters"]["studentUuid"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Image bytes */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "image/*": string;
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    getEstablishmentLogo: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description `dia.etablissementId` — the establishment of an enrollment. */
                etablissementId: components["parameters"]["etablissementId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The logo as a base64 string, with or without a `data:` prefix */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": string;
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
        };
    };
    acceptTerms: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The student's login uuid, not the enrollment uuid. */
                uuid: components["parameters"]["studentUuid"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Accepted; the client then sets `individu.accepter_cgu` locally */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    listEnrollments: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The student's login uuid, not the enrollment uuid. */
                uuid: components["parameters"]["studentUuid"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Enrollments */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Dia"][];
                };
            };
            400: components["responses"]["MissingToken"];
            401: components["responses"]["Unauthorized"];
        };
    };
    getEnrollmentForYear: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The student's login uuid, not the enrollment uuid. */
                uuid: components["parameters"]["studentUuid"];
                /** @description Academic year id (`AnneeAcademiqueEncours.id`). */
                yearId: components["parameters"]["yearId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Enrollment */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Dia"];
                };
            };
            400: components["responses"]["MissingToken"];
            401: components["responses"]["Unauthorized"];
        };
    };
    listPeriods: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                niveauId: components["parameters"]["niveauId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Periods */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Period"][];
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    listGroups: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description `dia.id` — the numeric enrollment id. The enrollment also has a `uuid`, which is what the QR payload uses, so the two must not be interchangeable. */
                diaId: components["parameters"]["diaId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Groups */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Group"][];
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    listSchedule: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description `dia.id` — the numeric enrollment id. The enrollment also has a `uuid`, which is what the QR payload uses, so the two must not be interchangeable. */
                diaId: components["parameters"]["diaId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Class sessions */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SubjectSchedule"][];
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    listExams: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Program-offer opening id, on the enrollment. */
                ouvertureOffreFormationId: components["parameters"]["offerId"];
                niveauId: components["parameters"]["niveauId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Exams */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Exam"][];
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    listCoefficients: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Program-offer opening id, on the enrollment. */
                ouvertureOffreFormationId: components["parameters"]["offerId"];
                niveauId: components["parameters"]["niveauId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Coefficients */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Coefficient"][];
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    listExamGrades: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description `dia.id` — the numeric enrollment id. The enrollment also has a `uuid`, which is what the QR payload uses, so the two must not be interchangeable. */
                diaId: components["parameters"]["diaId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Exam grades, per period */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NoteExamen"][];
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    listAssessmentGrades: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description `dia.id` — the numeric enrollment id. The enrollment also has a `uuid`, which is what the QR payload uses, so the two must not be interchangeable. */
                diaId: components["parameters"]["diaId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Assessment grades */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NoteCc"][];
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    listPeriodReports: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The student's login uuid, not the enrollment uuid. */
                uuid: components["parameters"]["studentUuid"];
                /** @description `dia.id` — the numeric enrollment id. The enrollment also has a `uuid`, which is what the QR payload uses, so the two must not be interchangeable. */
                diaId: components["parameters"]["diaId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Period reports */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PeriodReport"][];
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    getAnnualReport: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The student's login uuid, not the enrollment uuid. */
                uuid: components["parameters"]["studentUuid"];
                /** @description `dia.id` — the numeric enrollment id. The enrollment also has a `uuid`, which is what the QR payload uses, so the two must not be interchangeable. */
                diaId: components["parameters"]["diaId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Annual report, at most one element */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AnnualReport"][];
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    appealExamGrade: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description `dia.id` — the numeric enrollment id. The enrollment also has a `uuid`, which is what the QR payload uses, so the two must not be interchangeable. */
                diaId: components["parameters"]["diaId"];
                /** @description Module (`rattachementMcId` on a grade row). */
                moduleId: components["parameters"]["moduleId"];
                /** @description One of the two fixed French labels the official app ships, sent with the trailing space removed and URL-encoded once (ADR 0005). The label never changes with the student's language. */
                motif: components["parameters"]["motif"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Appeal recorded */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UnverifiedPayload"];
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    appealAssessmentGrade: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description `dia.id` — the numeric enrollment id. The enrollment also has a `uuid`, which is what the QR payload uses, so the two must not be interchangeable. */
                diaId: components["parameters"]["diaId"];
                /** @description Module (`rattachementMcId` on a grade row). */
                moduleId: components["parameters"]["moduleId"];
                /** @description One of the two fixed French labels the official app ships, sent with the trailing space removed and URL-encoded once (ADR 0005). The label never changes with the student's language. */
                motif: components["parameters"]["motif"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Appeal recorded */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UnverifiedPayload"];
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    getDischarge: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The student's login uuid, not the enrollment uuid. */
                uuid: components["parameters"]["studentUuid"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Discharge statuses, at most one row */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Discharge"][];
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    listAbsences: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The student's login uuid, not the enrollment uuid. */
                uuid: components["parameters"]["studentUuid"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Absences; empty array observed, row shape not captured */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UnverifiedRows"];
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    listExclusions: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The student's login uuid, not the enrollment uuid. */
                uuid: components["parameters"]["studentUuid"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Exclusions; empty array observed, row shape not captured */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UnverifiedRows"];
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    getAcademicLeave: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The student's login uuid, not the enrollment uuid. */
                uuid: components["parameters"]["studentUuid"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Leave; empty array observed, row shape not captured */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UnverifiedRows"];
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    listDebts: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The student's login uuid, not the enrollment uuid. */
                uuid: components["parameters"]["studentUuid"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Debts; shape not captured */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UnverifiedPayload"];
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    getTransportRequest: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The student's login uuid, not the enrollment uuid. */
                uuid: components["parameters"]["studentUuid"];
                /** @description `dia.id` — the numeric enrollment id. The enrollment also has a `uuid`, which is what the QR payload uses, so the two must not be interchangeable. */
                diaId: components["parameters"]["diaId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Transport request, absent when none */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": ({
                        dateDemandeTransport?: string;
                        dateExpirationCardSetram?: string | null;
                        id?: number;
                        qrCodeCardSetram?: string | null;
                        transportPayed?: boolean | null;
                    } & {
                        [key: string]: unknown;
                    }) | null;
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    getSetramCard: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The student's login uuid, not the enrollment uuid. */
                uuid: components["parameters"]["studentUuid"];
                /** @description `dia.id` — the numeric enrollment id. The enrollment also has a `uuid`, which is what the QR payload uses, so the two must not be interchangeable. */
                diaId: components["parameters"]["diaId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Card */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UnverifiedPayload"];
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    getRegistrationWilaya: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description `dia.id` — the numeric enrollment id. The enrollment also has a `uuid`, which is what the QR payload uses, so the two must not be interchangeable. */
                diaId: components["parameters"]["diaId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Wilaya code as a JSON string */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": string | null;
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    listAccommodationRequests: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The student's login uuid, not the enrollment uuid. */
                uuid: components["parameters"]["studentUuid"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Residences; a null response means none */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Accommodation"][] | null;
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    listBanners: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Announcements */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BannerInformation"][] | null;
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
}
