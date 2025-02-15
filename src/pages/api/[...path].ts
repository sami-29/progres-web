import type { APIRoute } from "astro";
import LoggerService from "../../lib/LoggerService";

export const ALL: APIRoute = async ({ params, request }) => {
  try {
    // Get the full path from the request URL
    const url = new URL(request.url);
    const pathSegments = url.pathname.split("/").filter(Boolean);
    // Remove 'api' from the path segments
    const apiIndex = pathSegments.indexOf("api");
    if (apiIndex !== -1) {
      pathSegments.splice(apiIndex, 1);
    }
    const path = pathSegments.join("/");

    // Special handling for authentication endpoint
    const isAuthEndpoint = path.includes("authentication/v1");
    const isImageEndpoint = path.includes("image/") && !path.endsWith("/image");
    const targetUrl = isAuthEndpoint
      ? "https://progres.mesrs.dz/api/authentication/v1/"
      : `https://progres.mesrs.dz/api/${path}`;

    LoggerService.log(`Proxying request to: ${targetUrl}`);
    LoggerService.log(`Request method: ${request.method}`);

    // Create headers for the API request
    const headers = new Headers();

    // Set different headers for image endpoint
    if (isImageEndpoint) {
      headers.set("Accept", "*/*");
      headers.set("Accept-Language", "en-US,en;q=0.9");
      headers.set("Cache-Control", "no-cache");
      headers.set("Pragma", "no-cache");
    } else {
      headers.set("Content-Type", "application/json");
      headers.set("Accept", "application/json");
    }

    // Forward authorization header if present
    const authHeader = request.headers.get("Authorization");
    if (authHeader) {
      headers.set("Authorization", authHeader);
      LoggerService.log("Authorization header present");
    }

    // Get the request body if it's not a GET request
    let body;
    if (
      request.method !== "GET" &&
      request.method !== "HEAD" &&
      request.method !== "OPTIONS"
    ) {
      const contentType = request.headers.get("Content-Type");
      if (contentType?.includes("application/json")) {
        const bodyText = await request.text();
        LoggerService.log(`Request body: ${bodyText}`);
        body = bodyText;
      }
    }

    // Forward the request to the target API
    const response = await fetch(targetUrl, {
      method: request.method,
      headers,
      body,
    });

    // Log the response status
    LoggerService.log(`API Response status: ${response.status}`);

    // Get the response data
    const responseText = await response.text();
    LoggerService.log(`Raw response: ${responseText}`);

    // For image endpoint, return the raw response text
    if (isImageEndpoint) {
      // Return the raw response text regardless of status
      // This ensures we get the actual error message or image data
      return new Response(responseText, {
        status: 200, // Always return 200 to prevent error handling in ApiService
        headers: {
          "Content-Type": "text/plain",
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
        },
      });
    }

    // For other endpoints, try to parse as JSON
    let responseData;
    try {
      responseData = JSON.parse(responseText);
      LoggerService.log("Successfully parsed response as JSON");
    } catch (e) {
      LoggerService.log("Response is not JSON, using raw text");
      responseData = responseText;
    }

    // Special handling for authentication response
    if (isAuthEndpoint && response.ok) {
      LoggerService.log("Processing authentication response");
      // Validate authentication response
      if (typeof responseData === "object" && responseData !== null) {
        const { token, uuid, userId, userName } = responseData;
        if (!token || !uuid || !userId || !userName) {
          LoggerService.log("Invalid authentication response structure");
          return new Response(
            JSON.stringify({
              error: "Invalid authentication response from server",
            }),
            {
              status: 500,
              headers: {
                "Content-Type": "application/json",
                "Access-Control-Allow-Origin": "*",
              },
            }
          );
        }
      }
    }

    // Return the response
    return new Response(
      typeof responseData === "string"
        ? responseData
        : JSON.stringify(responseData),
      {
        status: response.status,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
        },
      }
    );
  } catch (error) {
    LoggerService.log(`API Error: ${error}`);
    return new Response(
      JSON.stringify({
        error: "Failed to fetch data",
        details: error instanceof Error ? error.message : "Unknown error",
        path: request.url,
      }),
      {
        status: 500,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
      }
    );
  }
};

// Handle OPTIONS requests for CORS
export const OPTIONS: APIRoute = async ({ request }) => {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Access-Control-Max-Age": "86400",
    },
  });
};
