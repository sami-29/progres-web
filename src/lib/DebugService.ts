type LogLevel = "info" | "warn" | "error" | "debug" | "network";

interface NetworkLogData {
  id: string;
  method: string;
  url: string;
  requestHeaders?: Record<string, string>;
  requestBody?: any;
  responseStatus?: number;
  responseHeaders?: Record<string, string>;
  responseBody?: any;
  duration: number;
  error?: Error;
}

interface LogEntry {
  id: string;
  timestamp: string;
  level: LogLevel;
  message: string;
  data?: any;
  networkData?: NetworkLogData;
  tags?: string[];
}

interface DebugFilter {
  id: string;
  name: string;
  matcher: (entry: LogEntry) => boolean;
  enabled: boolean;
}

export class DebugService {
  private static instance: DebugService | null = null;
  private logs: LogEntry[] = [];
  private filters: DebugFilter[] = [];
  private maxLogs: number = 1000;
  private listeners: Set<() => void> = new Set();
  private isEnabled: boolean = false;
  private static STORAGE_KEY = "debug_logs";

  private constructor() {
    this.isEnabled = process.env.NODE_ENV === "development";
    if (typeof window !== "undefined") {
      this.isEnabled =
        this.isEnabled || localStorage.getItem("DEBUG_MODE") === "true";
      this.loadPersistedLogs();
    }
    this.initializeDefaultFilters();
  }

  static getInstance(): DebugService {
    if (!DebugService.instance) {
      DebugService.instance = new DebugService();
    }
    return DebugService.instance;
  }

  private loadPersistedLogs() {
    if (typeof window === "undefined") return;
    try {
      const savedLogs = localStorage.getItem(DebugService.STORAGE_KEY);
      if (savedLogs) {
        this.logs = JSON.parse(savedLogs);
      }
    } catch (error) {
      console.error("Failed to load persisted logs:", error);
    }
  }

  private persistLogs() {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(DebugService.STORAGE_KEY, JSON.stringify(this.logs));
    } catch (error) {
      console.error("Failed to persist logs:", error);
    }
  }

  private initializeDefaultFilters() {
    this.filters = [
      {
        id: "errors",
        name: "Errors",
        matcher: (entry) => entry.level === "error",
        enabled: true,
      },
      {
        id: "warnings",
        name: "Warnings",
        matcher: (entry) => entry.level === "warn",
        enabled: true,
      },
      {
        id: "info",
        name: "Info",
        matcher: (entry) => entry.level === "info",
        enabled: true,
      },
      {
        id: "debug",
        name: "Debug",
        matcher: (entry) => entry.level === "debug",
        enabled: false, // Debug disabled by default
      },
      {
        id: "network",
        name: "Network",
        matcher: (entry) => entry.level === "network",
        enabled: true,
      },
      {
        id: "slow-requests",
        name: "Slow Requests (>1s)",
        matcher: (entry) =>
          entry.networkData?.duration
            ? entry.networkData.duration > 1000
            : false,
        enabled: false,
      },
      {
        id: "failed-requests",
        name: "Failed Requests",
        matcher: (entry) =>
          entry.level === "network" &&
          (entry.networkData?.error !== undefined ||
            (entry.networkData?.responseStatus !== undefined &&
              entry.networkData.responseStatus >= 400)),
        enabled: false,
      },
    ];
  }

  enable() {
    this.isEnabled = true;
    if (typeof window !== "undefined") {
      localStorage.setItem("DEBUG_MODE", "true");
    }
    this.notifyListeners();
  }

  disable() {
    this.isEnabled = false;
    if (typeof window !== "undefined") {
      localStorage.removeItem("DEBUG_MODE");
    }
    this.notifyListeners();
  }

  isDebugMode(): boolean {
    return this.isEnabled;
  }

  addFilter(filter: Omit<DebugFilter, "enabled">) {
    this.filters.push({ ...filter, enabled: false });
    this.notifyListeners();
  }

  toggleFilter(filterId: string) {
    const filter = this.filters.find((f) => f.id === filterId);
    if (filter) {
      filter.enabled = !filter.enabled;
      this.notifyListeners();
    }
  }

  getFilters(): DebugFilter[] {
    return [...this.filters];
  }

  log(level: LogLevel, message: string, data?: any, tags?: string[]) {
    if (!this.isEnabled) return;

    const entry: LogEntry = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      level,
      message,
      data,
      tags,
    };

    this.logs.unshift(entry);
    if (this.logs.length > this.maxLogs) {
      this.logs = this.logs.slice(0, this.maxLogs);
    }

    this.persistLogs();
    this.notifyListeners();
  }

  logNetwork(data: NetworkLogData) {
    if (!this.isEnabled) return;

    const entry: LogEntry = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      level: "network",
      message: `${data.method} ${data.url}`,
      networkData: data,
      tags: ["network"],
    };

    this.logs.unshift(entry);
    if (this.logs.length > this.maxLogs) {
      this.logs = this.logs.slice(0, this.maxLogs);
    }

    this.persistLogs();
    this.notifyListeners();
  }

  getLogs(activeFilters?: string[]): LogEntry[] {
    let filteredLogs = [...this.logs];

    // If no active filters provided, use all enabled filters
    const filtersToUse =
      activeFilters && activeFilters.length > 0
        ? this.filters.filter((f) => activeFilters.includes(f.id))
        : this.filters.filter((f) => f.enabled);

    // If we have filters to apply, use OR logic between them
    if (filtersToUse.length > 0) {
      filteredLogs = filteredLogs.filter((log) =>
        filtersToUse.some((filter) => filter.matcher(log))
      );
    } else {
      // If no filters are enabled, show no logs
      filteredLogs = [];
    }

    return filteredLogs;
  }

  clearLogs() {
    this.logs = [];
    if (typeof window !== "undefined") {
      localStorage.removeItem(DebugService.STORAGE_KEY);
    }
    this.notifyListeners();
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notifyListeners() {
    this.listeners.forEach((listener) => listener());
  }

  private getConsoleStyle(level: LogLevel): string {
    switch (level) {
      case "error":
        return "color: #ef4444; font-weight: bold";
      case "warn":
        return "color: #f59e0b; font-weight: bold";
      case "info":
        return "color: #3b82f6";
      case "network":
        return "color: #10b981";
      case "debug":
        return "color: #6b7280";
      default:
        return "";
    }
  }

  // Performance monitoring
  private performanceMarks: Map<string, number> = new Map();

  markStart(markerId: string) {
    this.performanceMarks.set(markerId, performance.now());
  }

  markEnd(markerId: string, description: string) {
    const startTime = this.performanceMarks.get(markerId);
    if (startTime) {
      const duration = performance.now() - startTime;
      this.log(
        "debug",
        `${description} took ${duration.toFixed(2)}ms`,
        {
          markerId,
          duration,
        },
        ["performance"]
      );
      this.performanceMarks.delete(markerId);
    }
  }

  getFilteredLogsText(activeFilters?: string[]): string {
    const logs = this.getLogs(activeFilters);
    return logs
      .map((log) => {
        let text = `${new Date(
          log.timestamp
        ).toLocaleTimeString()} [${log.level.toUpperCase()}] ${log.message}`;

        if (log.networkData) {
          text += `\nStatus: ${log.networkData.responseStatus || "pending"}`;
          text += `\nDuration: ${log.networkData.duration.toFixed(2)}ms`;
          if (log.networkData.responseBody) {
            text += `\nResponse: ${JSON.stringify(
              log.networkData.responseBody,
              null,
              2
            )}`;
          }
        }

        if (log.data) {
          text += `\nData: ${JSON.stringify(log.data, null, 2)}`;
        }

        return text;
      })
      .join("\n\n");
  }

  forceUpdate() {
    this.notifyListeners();
  }
}

export default DebugService;
