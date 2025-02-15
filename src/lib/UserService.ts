import LoggerService from "./LoggerService";
import DB from "./useDB";
import type { UserData } from "../types";

const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000; // 3 days in milliseconds

export default class UserService {
  private static instance: UserService | null = null;
  private static readonly USER_KEY = "currentUser";
  private static debug = true;
  private db: DB;

  static getInstance(): UserService {
    if (!UserService.instance) {
      if (UserService.debug) {
        LoggerService.log("Creating new UserService instance");
      }
      UserService.instance = new UserService();
    }
    return UserService.instance;
  }

  private constructor() {
    this.db = DB.getInstance();
    if (UserService.debug) {
      LoggerService.log("UserService initialized with DB connection");
    }
  }

  async createUser(userData: UserData): Promise<void> {
    try {
      const dataToStore = {
        ...userData,
        lastUpdate: Date.now(),
      };
      await this.db.set(UserService.USER_KEY, dataToStore);
      if (UserService.debug) {
        LoggerService.log("User data stored successfully");
      }
    } catch (error) {
      LoggerService.log(`Failed to store user data: ${error}`);
      throw error;
    }
  }

  async deleteUser(): Promise<void> {
    try {
      await this.db.delete(UserService.USER_KEY);
      if (UserService.debug) {
        LoggerService.log("User data deleted successfully");
      }
    } catch (error) {
      LoggerService.log(`Failed to delete user data: ${error}`);
      throw error;
    }
  }

  async getUser(): Promise<UserData | null> {
    try {
      const userData = await this.db.get<UserData>(UserService.USER_KEY);
      if (UserService.debug && userData) {
        LoggerService.log("User data retrieved successfully");
      }
      return userData;
    } catch (error) {
      LoggerService.log(`Failed to retrieve user data: ${error}`);
      throw error;
    }
  }

  async hasUser(): Promise<boolean> {
    try {
      const userData = await this.getUser();
      return (
        userData !== null &&
        userData.auth !== null &&
        userData.individu !== null
      );
    } catch (error) {
      LoggerService.log(`Failed to check user existence: ${error}`);
      return false;
    }
  }

  async needsRefresh(): Promise<boolean> {
    try {
      const userData = await this.getUser();
      if (!userData || !userData.lastUpdate) return true;

      const now = Date.now();
      const lastUpdate = userData.lastUpdate;
      const timeSinceUpdate = now - lastUpdate;

      // Add a small buffer (5 seconds) to prevent edge cases
      return timeSinceUpdate > THREE_DAYS_MS - 5000;
    } catch (error) {
      LoggerService.log(`Error checking data freshness: ${error}`);
      return true;
    }
  }

  async validateAndRedirect(): Promise<string> {
    try {
      const hasUser = await this.hasUser();
      if (!hasUser) {
        return "en/login";
      }

      // Add debounce using localStorage instead of sessionStorage
      const now = Date.now();
      const lastRedirectTime = localStorage.getItem("lastRedirectTime");
      const lastRedirectPath = localStorage.getItem("lastRedirectPath");

      if (lastRedirectTime && lastRedirectPath) {
        const timeSinceLastRedirect = now - parseInt(lastRedirectTime);
        if (timeSinceLastRedirect < 1000) {
          // 1 second debounce
          return lastRedirectPath;
        }
      }

      const needsRefresh = await this.needsRefresh();
      if (needsRefresh) {
        localStorage.setItem("lastRedirectTime", now.toString());
        localStorage.setItem("lastRedirectPath", "en/loading");
        return "en/loading";
      }

      localStorage.setItem("lastRedirectTime", now.toString());
      localStorage.setItem("lastRedirectPath", "en");
      return "en";
    } catch (error) {
      LoggerService.log(`Error in validateAndRedirect: ${error}`);
      return "en/login";
    }
  }
}
