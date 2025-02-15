import LoggerService from "./LoggerService";
import DebugService from './DebugService';

export default class ApiService {
  private static instance: ApiService | null = null;
  private baseUrl: string;
  private static debugService = DebugService.getInstance();

  private constructor() {
    // Use absolute URL for server-side requests
    this.baseUrl = typeof window === "undefined"
      ? "https://progres.mesrs.dz/api/"
      : "/api/";
  }

  public static getInstance(): ApiService {
    if (!ApiService.instance) {
      ApiService.debugService.log('info', "ApiService instance created.");
      ApiService.instance = new ApiService();
    }
    return ApiService.instance;
  }

  private formatPath(path: string): string {
    // Remove leading slash if present
    return path.startsWith("/") ? path.slice(1) : path;
  }

  private isImageEndpoint(path: string): boolean {
    return path.includes("image/") && !path.endsWith("/image");
  }

  async getWithCustomBase(baseUrl: string, path: string, token?: string): Promise<any> {
    const startTime = performance.now();
    const requestId = crypto.randomUUID();
    const headers: Record<string, string> = this.getHeaders(token);

    try {
      const formattedPath = this.formatPath(path);
      const url = baseUrl + (baseUrl.endsWith('/') ? '' : '/') + formattedPath;

      // Log request start
      ApiService.debugService.logNetwork({
        id: requestId,
        method: 'GET',
        url,
        requestHeaders: headers,
        duration: 0,
      });

      const response = await fetch(url, {
        method: "GET",
        headers,
        credentials: "same-origin",
      });

      const responseText = await response.text();
      const duration = performance.now() - startTime;

      // Try to parse response as JSON
      let responseData: any;
      try {
        responseData = JSON.parse(responseText);
      } catch (e) {
        responseData = responseText;
      }

      // Log complete request
      ApiService.debugService.logNetwork({
        id: requestId,
        method: 'GET',
        url,
        requestHeaders: headers,
        responseStatus: response.status,
        responseHeaders: Object.fromEntries(response.headers.entries()),
        responseBody: responseData,
        duration,
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}, response: ${responseText}`);
      }

      return responseData;
    } catch (error) {
      const duration = performance.now() - startTime;

      // Log failed request
      ApiService.debugService.logNetwork({
        id: requestId,
        method: 'GET',
        url: baseUrl + (baseUrl.endsWith('/') ? '' : '/') + this.formatPath(path),
        requestHeaders: headers,
        duration,
        error: error as Error,
      });

      throw error;
    }
  }

  async get(path: string, token?: string): Promise<any> {
    const startTime = performance.now();
    const requestId = crypto.randomUUID();
    const headers: Record<string, string> = this.getHeaders(token);

    try {
      const formattedPath = this.formatPath(path);
      const url = this.baseUrl + formattedPath;
      const isImage = this.isImageEndpoint(formattedPath);

      if (isImage) {
        headers.Accept = "*/*";
        headers["Accept-Language"] = "en-US,en;q=0.9";
        headers["Cache-Control"] = "no-cache";
        headers.Pragma = "no-cache";
        delete headers["Content-Type"];
      }

      // Log request start
      ApiService.debugService.logNetwork({
        id: requestId,
        method: 'GET',
        url,
        requestHeaders: headers,
        duration: 0,
      });

      const response = await fetch(url, {
        method: "GET",
        headers,
        credentials: "same-origin",
      });

      const responseText = await response.text();
      const duration = performance.now() - startTime;

      // Try to parse response as JSON
      let responseData: any;
      try {
        responseData = JSON.parse(responseText);
      } catch (e) {
        responseData = responseText;
      }

      // Log complete request
      ApiService.debugService.logNetwork({
        id: requestId,
        method: 'GET',
        url,
        requestHeaders: headers,
        responseStatus: response.status,
        responseHeaders: Object.fromEntries(response.headers.entries()),
        responseBody: responseData,
        duration,
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}, response: ${responseText}`);
      }

      return responseData;
    } catch (error) {
      const duration = performance.now() - startTime;

      // Log failed request
      ApiService.debugService.logNetwork({
        id: requestId,
        method: 'GET',
        url: this.baseUrl + this.formatPath(path),
        requestHeaders: headers,
        duration,
        error: error as Error,
      });

      throw error;
    }
  }

  async post(path: string, data: any, token?: string): Promise<any> {
    try {
      const formattedPath = this.formatPath(path);
      const url = this.baseUrl + formattedPath;
      ApiService.debugService.log('info', `Making POST request to: ${url}`);
      ApiService.debugService.log('debug', `Request data:`, data);

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Accept: "application/json",
      };

      if (token) {
        headers["Authorization"] = token;
        ApiService.debugService.log('debug', 'Token included in request');
      }

      const response = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(data),
        credentials: "same-origin",
      });

      ApiService.debugService.log('info', `Response status: ${response.status}`);

      const responseText = await response.text();
      ApiService.debugService.log('debug', 'Raw response:', responseText);

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}, response: ${responseText}`);
      }

      // Try to parse JSON response
      try {
        const data = JSON.parse(responseText);
        ApiService.debugService.log('debug', `Parsed response data:`, data);
        return data;
      } catch (parseError) {
        ApiService.debugService.log('error', 'Failed to parse JSON response', {
          responseText,
          error: parseError
        });
        throw new Error('Invalid JSON response from server');
      }
    } catch (error) {
      ApiService.debugService.log('error', `API Error (${path}):`, error);
      throw error;
    }
  }

  // Helper method to check if we're in development
  private isDevelopment(): boolean {
    return (
      typeof window !== "undefined" && window.location.hostname === "localhost"
    );
  }

  // Helper method to get environment-specific headers
  private getHeaders(token?: string): Record<string, string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };

    if (token) {
      headers["Authorization"] = token;
    }

    return headers;
  }
}
