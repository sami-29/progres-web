import LoggerService from "./LoggerService";

export default class DB {
  static DB_NAME = "progres";
  static DB_VERSION = 1;
  static DB_STORE_NAME = "userData";
  private static debug = true;
  private static instance: DB | null = null;
  private db: IDBDatabase | null = null;
  private dbInitPromise: Promise<void> | null = null;
  private maxRetries = 3;
  private retryDelay = 100; // ms

  static getInstance(): DB {
    if (!DB.instance) {
      DB.instance = new DB();
    }
    return DB.instance;
  }

  private constructor() {
    if (typeof window === "undefined") {
      LoggerService.log("DB initialized in server context");
      return;
    }

    this.dbInitPromise = this.initDB();
  }

  private async initDB(): Promise<void> {
    return new Promise((resolve, reject) => {
      const request = window.indexedDB.open(DB.DB_NAME, DB.DB_VERSION);

      request.onerror = (err) => {
        LoggerService.log(`Database error: ${err}`);
        reject(err);
      };

      request.onupgradeneeded = (event) => {
        const target = event.target as IDBOpenDBRequest;
        if (!target) {
          const error = new Error(
            "Failed to initialize database: target is null"
          );
          LoggerService.log(error.message);
          reject(error);
          return;
        }

        const db = target.result;
        if (db.objectStoreNames.contains(DB.DB_STORE_NAME)) {
          db.deleteObjectStore(DB.DB_STORE_NAME);
        }

        db.createObjectStore(DB.DB_STORE_NAME);
        if (DB.debug) {
          LoggerService.log(
            `Database initialized with store: ${DB.DB_STORE_NAME}`
          );
        }
      };

      request.onsuccess = (event) => {
        const target = event.target as IDBOpenDBRequest;
        if (!target) {
          const error = new Error(
            "Failed to initialize database: target is null"
          );
          LoggerService.log(error.message);
          reject(error);
          return;
        }
        this.db = target.result;

        // Add handlers for connection issues
        this.db.onclose = () => {
          LoggerService.log("Database connection closed unexpectedly");
          this.db = null;
          this.dbInitPromise = null;
        };

        this.db.onversionchange = () => {
          LoggerService.log("Database version changed, closing connection");
          this.db?.close();
          this.db = null;
          this.dbInitPromise = null;
        };

        LoggerService.log("Database connection established");
        resolve();
      };
    });
  }

  private async ensureDBConnection(): Promise<void> {
    // If db exists but is closed, reinitialize
    if (this.db && this.db.objectStoreNames.length === 0) {
      LoggerService.log("Database connection was closed, reinitializing...");
      this.db = null;
      this.dbInitPromise = null;
    }

    if (!this.db) {
      if (!this.dbInitPromise) {
        this.dbInitPromise = this.initDB();
      }
      await this.dbInitPromise;
    }

    if (!this.db) {
      throw new Error("Database not initialized");
    }
  }

  async get<T>(key: string): Promise<T | null> {
    if (typeof window === "undefined") {
      LoggerService.log("Get operation attempted in server context");
      return null;
    }

    try {
      await this.ensureDBConnection();
      return new Promise((resolve, reject) => {
        if (!this.db) {
          reject(new Error("Database not initialized"));
          return;
        }

        const transaction = this.db.transaction(DB.DB_STORE_NAME, "readonly");
        const store = transaction.objectStore(DB.DB_STORE_NAME);
        const request = store.get(key);

        request.onerror = () => {
          LoggerService.log(`Error retrieving data for key: ${key}`);
          reject(new Error("Failed to retrieve data"));
        };

        request.onsuccess = () => {
          if (DB.debug) {
            LoggerService.log(`Retrieved data for key: ${key}`);
          }
          resolve(request.result as T);
        };
      });
    } catch (error) {
      LoggerService.log(`Error in get operation: ${error}`);
      return null;
    }
  }

  private async setWithRetry(
    key: string,
    data: unknown,
    attempt: number = 1
  ): Promise<void> {
    try {
      await this.ensureDBConnection();
      return new Promise((resolve, reject) => {
        if (!this.db) {
          reject(new Error("Database not initialized"));
          return;
        }

        const transaction = this.db.transaction(DB.DB_STORE_NAME, "readwrite");

        transaction.onerror = () => {
          LoggerService.log(`Transaction error for key: ${key}`);
          reject(new Error("Transaction failed"));
        };

        transaction.onabort = () => {
          LoggerService.log(`Transaction aborted for key: ${key}`);
          reject(new Error("Transaction aborted"));
        };

        const store = transaction.objectStore(DB.DB_STORE_NAME);
        const request = store.put(data, key);

        request.onerror = () => {
          LoggerService.log(`Error storing data for key: ${key}`);
          reject(new Error("Failed to store data"));
        };

        request.onsuccess = () => {
          if (DB.debug) {
            LoggerService.log(`Stored data for key: ${key}`);
          }
          resolve();
        };
      });
    } catch (error) {
      if (attempt < this.maxRetries) {
        LoggerService.log(`Retry attempt ${attempt} for key: ${key}`);
        await new Promise((resolve) =>
          setTimeout(resolve, this.retryDelay * attempt)
        );
        return this.setWithRetry(key, data, attempt + 1);
      }
      throw error;
    }
  }

  async set(key: string, data: unknown): Promise<void> {
    if (typeof window === "undefined") {
      LoggerService.log("Set operation attempted in server context");
      return;
    }

    try {
      return await this.setWithRetry(key, data);
    } catch (error) {
      LoggerService.log(`Error in set operation after retries: ${error}`);
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    if (typeof window === "undefined") {
      LoggerService.log("Delete operation attempted in server context");
      return;
    }

    try {
      await this.ensureDBConnection();
      return new Promise((resolve, reject) => {
        if (!this.db) {
          reject(new Error("Database not initialized"));
          return;
        }

        const transaction = this.db.transaction(DB.DB_STORE_NAME, "readwrite");
        const store = transaction.objectStore(DB.DB_STORE_NAME);
        const request = store.delete(key);

        request.onerror = () => {
          LoggerService.log(`Error deleting data for key: ${key}`);
          reject(new Error("Failed to delete data"));
        };

        request.onsuccess = () => {
          if (DB.debug) {
            LoggerService.log(`Deleted data for key: ${key}`);
          }
          resolve();
        };
      });
    } catch (error) {
      LoggerService.log(`Error in delete operation: ${error}`);
      throw error;
    }
  }
}
