import type {
  AuthData,
  UserData,
  IIndividu,
  IDia,
  Group,
  Period,
  Exam,
  TransportRequest,
  Coefficient,
  PeriodeBilan,
  AnnualBilan,
  INote,
  IAssessment,
} from "../types";
import ApiService from "./ApiService";
import LoggerService from "./LoggerService";
import DebugService from "./DebugService";

export interface FetchResult<T> {
  data: T | null;
  error?: string;
}

export class DataFetchingPipeline {
  private api: ApiService;
  private static MAX_RETRIES = 3;
  private static RETRY_DELAY = 1000; // 1 second

  constructor() {
    this.api = ApiService.getInstance();
  }

  private async retry<T>(
    operation: () => Promise<T>,
    validator: (data: T) => boolean,
    errorMessage: string
  ): Promise<FetchResult<T>> {
    let retryCount = 0;

    while (retryCount < DataFetchingPipeline.MAX_RETRIES) {
      try {
        const result = await operation();
        if (validator(result)) {
          return { data: result };
        }
        // Add detailed validation error logging
        DebugService.getInstance().log("error", "Validation failed", {
          receivedData: result,
          validator: validator.toString(),
        });
        throw new Error("Invalid data format");
      } catch (error) {
        DebugService.getInstance().log(
          "debug",
          `Retry attempt ${retryCount + 1} failed`,
          error
        );
        retryCount++;
        if (retryCount === DataFetchingPipeline.MAX_RETRIES) {
          return {
            data: null,
            error: `${errorMessage}: ${
              error instanceof Error ? error.message : "Unknown error"
            }`,
          };
        }
        await new Promise((resolve) =>
          setTimeout(resolve, DataFetchingPipeline.RETRY_DELAY * retryCount)
        );
      }
    }
    return { data: null, error: errorMessage };
  }

  async fetchUserInfo(authData: AuthData): Promise<FetchResult<IIndividu>> {
    const result = await this.retry(
      () => this.api.get(`infos/bac/${authData.uuid}/individu`, authData.token),
      (data): data is IIndividu =>
        typeof data === "object" &&
        data !== null &&
        !Array.isArray(data) &&
        "id" in data,
      "Failed to fetch user information"
    );

    return {
      data: result.data || null,
      error: result.error,
    };
  }

  async fetchUserImage(authData: AuthData): Promise<FetchResult<string>> {
    try {
      // Add a timeout of 10 seconds for image fetching
      const timeoutPromise = new Promise<FetchResult<string>>((_, reject) => {
        setTimeout(() => reject(new Error("Image fetch timeout")), 10000);
      });

      const fetchPromise = this.retry(
        () => this.api.get(`infos/image/${authData.uuid}`, authData.token),
        (data): data is string => typeof data === "string" && data.length > 0,
        "Failed to fetch user image"
      );

      // Race between timeout and fetch
      return await Promise.race([fetchPromise, timeoutPromise]);
    } catch (error) {
      LoggerService.log(
        `Image fetch failed: ${error}. Continuing without image.`
      );
      return { data: "", error: "Image fetch failed" };
    }
  }

  async fetchAcademicInfo(authData: AuthData): Promise<FetchResult<IDia[]>> {
    const result = await this.retry(
      async () => {
        const res = await this.api.get(
          `infos/bac/${authData.uuid}/dias`,
          authData.token
        );
        return res === null ? [] : res;
      },
      (data): data is IDia[] => Array.isArray(data),
      "Failed to fetch academic information"
    );

    if (result.data && result.data.length > 0) {
      const years = result.data
        .map((dia: IDia) => dia.anneeAcademiqueCode)
        .join(", ");
      LoggerService.log(`Available academic years: ${years}`);
    }

    return result;
  }

  async fetchCurrentYear(
    authData: AuthData
  ): Promise<FetchResult<{ code: string }>> {
    const result = await this.retry(
      () => this.api.get("infos/AnneeAcademiqueEncours", authData.token),
      (data): data is { code: string } => typeof data?.code === "string",
      "Failed to fetch current academic year"
    );

    if (result.data) {
      LoggerService.log(`Current academic year from API: ${result.data.code}`);
    } else {
      LoggerService.log(
        `Failed to fetch current academic year: ${result.error}`
      );
    }

    return result;
  }

  async fetchGroups(
    authData: AuthData,
    diaId: number
  ): Promise<FetchResult<Group[]>> {
    const result = await this.retry(
      async () => {
        const res = await this.api.get(
          `infos/dia/${diaId}/groups`,
          authData.token
        );
        return res === null ? [] : res;
      },
      (data): data is Group[] => Array.isArray(data),
      "Failed to fetch groups information"
    );

    return result;
  }

  async fetchPeriods(
    authData: AuthData,
    niveauId: number
  ): Promise<FetchResult<Period[]>> {
    const result = await this.retry(
      async () => {
        const res = await this.api.get(
          `infos/niveau/${niveauId}/periodes`,
          authData.token
        );
        return res === null ? [] : res;
      },
      (data): data is Period[] => Array.isArray(data),
      "Failed to fetch periods information"
    );

    return result;
  }

  async fetchExamsForDia(
    authData: AuthData,
    dia: IDia
  ): Promise<FetchResult<Exam[]>> {
    const result = await this.retry(
      async () => {
        const res = await this.api.get(
          `infos/Examens/${dia.ouvertureOffreFormationId}/niveau/${dia.niveauId}/examens`,
          authData.token
        );
        return res === null ? [] : res;
      },
      (data): data is Exam[] => Array.isArray(data),
      `Failed to fetch exams for academic year ${dia.anneeAcademiqueCode}`
    );

    return result;
  }

  async fetchAllExams(
    authData: AuthData,
    dias: IDia[]
  ): Promise<FetchResult<Record<string, Exam[]>>> {
    try {
      const examsByYear: Record<string, Exam[]> = {};

      // Fetch exams for each academic year in parallel
      const examResults = await Promise.all(
        dias.map((dia) => this.fetchExamsForDia(authData, dia))
      );

      // Organize results by academic year
      dias.forEach((dia, index) => {
        if (examResults[index].data) {
          examsByYear[dia.anneeAcademiqueCode] = examResults[index].data!;
        }
      });

      return { data: examsByYear };
    } catch (error) {
      return {
        data: null,
        error: `Failed to fetch exams: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      };
    }
  }

  async fetchTransportRequest(
    authData: AuthData,
    diaId: number
  ): Promise<FetchResult<TransportRequest | null>> {
    return this.retry(
      () =>
        this.api.get(
          `infos/demandeTransport/${authData.uuid}/${diaId}`,
          authData.token
        ),
      (data): data is TransportRequest | null =>
        data === null ||
        (typeof data === "object" && data !== null && "id" in data),
      "Failed to fetch transport request information"
    );
  }

  async fetchDischarge(
    authData: AuthData
  ): Promise<FetchResult<import("../types").DischargeModel | null>> {
    try {
      const quittanceUrl =
        typeof window === "undefined" ? "https://quittance.mesrs.dz" : "";

      const result = await this.retry(
        () =>
          this.api.getWithCustomBase(
            quittanceUrl,
            `api/${authData.uuid}/qitus`,
            authData.token
          ),
        (data): data is any => data === null || Array.isArray(data),
        "Failed to fetch discharge information"
      );

      if (!result.data || result.data.length === 0) {
        return { data: null, error: result.error };
      }

      // Map API response to DischargeModel
      const discharge = result.data[0];
      return {
        data: {
          departmentLevel: discharge.quitusDept === true,
          facultyLevel: discharge.quitusFac === true,
          centralLibraryLevel: discharge.quitusBc === true,
          scholarshipLevel: discharge.quitusBourse === true,
          residenceLevel: discharge.quitusResidence === true,
        },
      };
    } catch (error) {
      LoggerService.log(`Discharge fetch error: ${error}`);
      return { data: null, error: "Failed to fetch discharge data" };
    }
  }

  async fetchSubjectSchedule(
    authData: AuthData,
    diaId: number
  ): Promise<FetchResult<import("../types").SubjectSchedule[]>> {
    const result = await this.retry(
      async () => {
        const res = await this.api.get(
          `infos/seanceEmploi/inscription/${diaId}`,
          authData.token
        );
        return res === null ? [] : res;
      },
      (data): data is import("../types").SubjectSchedule[] =>
        Array.isArray(data),
      "Failed to fetch subject schedule"
    );

    return result;
  }

  async fetchAccommodation(
    authData: AuthData
  ): Promise<FetchResult<import("../types").Accommodation[]>> {
    const result = await this.retry(
      async () => {
        const res = await this.api.get(
          `infos/bac/${authData.uuid}/demandesHebregement`,
          authData.token
        );
        return res === null ? [] : res;
      },
      (data): data is import("../types").Accommodation[] => Array.isArray(data),
      "Failed to fetch accommodation information"
    );

    return result;
  }

  private async fetchCoefficientsForDia(
    authData: AuthData,
    dia: IDia
  ): Promise<FetchResult<Coefficient[]>> {
    try {
      const result = await this.api.get(
        `infos/offreFormation/${dia.ouvertureOffreFormationId}/niveau/${dia.niveauId}/Coefficients`,
        authData.token
      );

      if (Array.isArray(result)) {
        // Add the academic year to each coefficient
        return {
          data: result.map((coef) => ({
            ...coef,
            anneeAcademiqueCode: dia.anneeAcademiqueCode,
          })),
        };
      }

      return { data: null, error: "Invalid coefficients data format" };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error";
      return {
        data: null,
        error: `Failed to fetch coefficients: ${errorMessage}`,
      };
    }
  }

  private async fetchAllCoefficients(
    authData: AuthData,
    dias: IDia[]
  ): Promise<FetchResult<Coefficient[]>> {
    try {
      // Fetch coefficients for all academic years in parallel
      const coefficientsPromises = dias.map((dia) =>
        this.fetchCoefficientsForDia(authData, dia)
      );
      const coefficientsResults = await Promise.all(coefficientsPromises);

      // Combine all coefficients into a single array
      const allCoefficients = coefficientsResults.reduce<Coefficient[]>(
        (acc, result) => {
          if (result.data) {
            acc.push(...result.data);
          }
          return acc;
        },
        []
      );

      return { data: allCoefficients };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error";
      return {
        data: null,
        error: `Failed to fetch all coefficients: ${errorMessage}`,
      };
    }
  }

  private async fetchBilanForDia(
    authData: AuthData,
    dia: IDia
  ): Promise<
    FetchResult<{
      periodeBilans: PeriodeBilan[];
      annualBilan: AnnualBilan | null;
    }>
  > {
    try {
      // First try to get period bilans
      const periodeBilans = await this.api.get(
        `infos/bac/${authData.uuid}/dias/${dia.id}/periode/bilans`,
        authData.token
      );

      // If we have period bilans, try to get annual bilan
      let annualBilan = null;
      if (periodeBilans && periodeBilans.length > 0) {
        try {
          const annualBilanResult = await this.api.get(
            `infos/bac/${authData.uuid}/dia/${dia.id}/annuel/bilan`,
            authData.token
          );
          annualBilan = annualBilanResult?.[0] || null;
        } catch (error) {
          // It's okay if annual bilan fails - it might not exist yet
          LoggerService.log(
            `No annual bilan available for ${dia.anneeAcademiqueCode}`
          );
        }
      }

      // Return data even if we only have period bilans
      if (periodeBilans && periodeBilans.length > 0) {
        return {
          data: {
            periodeBilans: periodeBilans,
            annualBilan,
          },
        };
      }

      return { data: null };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error";
      return {
        data: null,
        error: `Failed to fetch bilan for academic year ${dia.anneeAcademiqueCode}: ${errorMessage}`,
      };
    }
  }

  async fetchAllBilans(
    authData: AuthData,
    dias: IDia[]
  ): Promise<
    FetchResult<
      Record<
        string,
        {
          periodeBilans: PeriodeBilan[];
          annualBilan: AnnualBilan | null;
        }
      >
    >
  > {
    try {
      const bilansByYear: Record<
        string,
        {
          periodeBilans: PeriodeBilan[];
          annualBilan: AnnualBilan | null;
        }
      > = {};

      // Fetch bilans for each academic year in parallel
      const bilanResults = await Promise.all(
        dias.map((dia) => this.fetchBilanForDia(authData, dia))
      );

      // Organize results by academic year
      dias.forEach((dia, index) => {
        if (bilanResults[index].data) {
          bilansByYear[dia.anneeAcademiqueCode] = bilanResults[index].data!;
        }
      });

      return { data: bilansByYear };
    } catch (error) {
      return {
        data: null,
        error: `Failed to fetch bilans: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      };
    }
  }

  private async fetchExamGradesForDia(
    authData: AuthData,
    dia: IDia
  ): Promise<FetchResult<INote[]>> {
    try {
      const result = await this.api.get(
        `infos/planningSession/dia/${dia.id}/noteExamens`,
        authData.token
      );

      if (Array.isArray(result)) {
        return { data: result };
      }

      return { data: null, error: "Invalid exam grades data format" };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error";
      return {
        data: null,
        error: `Failed to fetch exam grades: ${errorMessage}`,
      };
    }
  }

  private async fetchAssessmentsForDia(
    authData: AuthData,
    dia: IDia
  ): Promise<FetchResult<IAssessment[]>> {
    try {
      const result = await this.api.get(
        `infos/controleContinue/dia/${dia.id}/notesCC`,
        authData.token
      );

      if (Array.isArray(result)) {
        return { data: result };
      }

      return { data: null, error: "Invalid assessments data format" };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error";
      return {
        data: null,
        error: `Failed to fetch assessments: ${errorMessage}`,
      };
    }
  }

  async fetchAllExamGrades(
    authData: AuthData,
    dias: IDia[]
  ): Promise<FetchResult<Record<string, INote[]>>> {
    try {
      const gradesByYear: Record<string, INote[]> = {};

      // Fetch grades for each academic year in parallel
      const gradeResults = await Promise.all(
        dias.map((dia) => this.fetchExamGradesForDia(authData, dia))
      );

      // Organize results by academic year
      dias.forEach((dia, index) => {
        if (gradeResults[index].data) {
          gradesByYear[dia.anneeAcademiqueCode] = gradeResults[index].data!;
        }
      });

      return { data: gradesByYear };
    } catch (error) {
      return {
        data: null,
        error: `Failed to fetch exam grades: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      };
    }
  }

  async fetchAllAssessments(
    authData: AuthData,
    dias: IDia[]
  ): Promise<FetchResult<Record<string, IAssessment[]>>> {
    try {
      const assessmentsByYear: Record<string, IAssessment[]> = {};

      // Fetch assessments for each academic year in parallel
      const assessmentResults = await Promise.all(
        dias.map((dia) => this.fetchAssessmentsForDia(authData, dia))
      );

      // Organize results by academic year
      dias.forEach((dia, index) => {
        if (assessmentResults[index].data) {
          assessmentsByYear[dia.anneeAcademiqueCode] =
            assessmentResults[index].data!;
        }
      });

      return { data: assessmentsByYear };
    } catch (error) {
      return {
        data: null,
        error: `Failed to fetch assessments: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      };
    }
  }

  public async fetchAllUserData(
    authData: AuthData
  ): Promise<FetchResult<UserData>> {
    try {
      // Fetch basic user info first
      const userInfo = await this.fetchUserInfo(authData);
      if (!userInfo.data) {
        return { data: null, error: userInfo.error };
      }

      // Fetch academic info
      const academicInfo = await this.fetchAcademicInfo(authData);
      if (!academicInfo.data) {
        return { data: null, error: academicInfo.error };
      }

      // Get current year
      const currentYear = await this.fetchCurrentYear(authData);
      let currentDia = currentYear.data
        ? academicInfo.data.find(
            (dia) => dia.anneeAcademiqueCode === currentYear.data!.code
          )
        : undefined;

      // If no DIA found for current academic year, fall back to the most recent one
      if (!currentDia) {
        LoggerService.log(
          `No enrollment found for current academic year ${
            currentYear.data?.code || "unknown"
          }. ` +
            `Using most recent academic year: ${academicInfo.data[0]?.anneeAcademiqueCode}`
        );
        currentDia = academicInfo.data[0];
      }

      if (!currentDia) {
        return { data: null, error: "No academic enrollment records found" };
      }

      // Fetch additional data in parallel
      const [
        groups,
        periods,
        allExams,
        transportRequest,
        userImage,
        allCoefficients,
        allBilans,
        allExamGrades,
        allAssessments,
        discharge,
        subjectSchedule,
        accommodation,
      ] = await Promise.all([
        this.fetchGroups(authData, currentDia.id),
        this.fetchPeriods(authData, currentDia.niveauId),
        this.fetchAllExams(authData, academicInfo.data),
        this.fetchTransportRequest(authData, currentDia.id),
        this.fetchUserImage(authData),
        this.fetchAllCoefficients(authData, academicInfo.data),
        this.fetchAllBilans(authData, academicInfo.data),
        this.fetchAllExamGrades(authData, academicInfo.data),
        this.fetchAllAssessments(authData, academicInfo.data),
        this.fetchDischarge(authData),
        this.fetchSubjectSchedule(authData, currentDia.id),
        this.fetchAccommodation(authData),
      ]);

      // Combine all data
      const userData: UserData = {
        individu: userInfo.data,
        image: userImage.data || "",
        auth: authData,
        dias: academicInfo.data,
        currentDia,
        groups: groups.data || undefined,
        periods: periods.data || undefined,
        examsByYear: allExams.data || {},
        examGradesByYear: allExamGrades.data || {},
        transportRequest: transportRequest.data || undefined,
        coefficients: allCoefficients.data || [],
        bilansByYear: allBilans.data || {},
        assessmentsByYear: allAssessments.data || {},
        discharge: discharge.data || undefined,
        subjectSchedule: subjectSchedule.data || undefined,
        accommodation: accommodation.data || undefined,
        lastUpdate: Date.now(),
      };

      return { data: userData };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error";
      LoggerService.log(`Error fetching all user data: ${errorMessage}`);
      return {
        data: null,
        error: `Failed to fetch complete user data: ${errorMessage}`,
      };
    }
  }
}
