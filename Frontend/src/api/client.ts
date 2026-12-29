import { workspaceStorageKey } from "@/context/WorkspaceContext";

const TOKEN_KEY = "yatzar_auth_token";

function getApiBase(): string {
  // Use Vite's same-origin proxy in development so the browser never makes
  // cross-origin API requests to the local backend.
  if (import.meta.env.DEV) return "/api/v1";

  const directUrl = import.meta.env.VITE_API_URL;
  if (directUrl) {
    const normalized = directUrl.replace(/\/+$/, "");
    if (typeof window !== "undefined" && window.location) {
      if (window.location.hostname === "localhost" && normalized.includes("127.0.0.1")) {
        return normalized.replace("127.0.0.1", "localhost");
      }
      if (window.location.hostname === "127.0.0.1" && normalized.includes("localhost")) {
        return normalized.replace("localhost", "127.0.0.1");
      }
    }
    return normalized;
  }

  const baseUrl = import.meta.env.VITE_API_BASE_URL;
  if (baseUrl) {
    return `${baseUrl.replace(/\/+$/, "")}/api/v1`;
  }

  return `http://${window.location.hostname}:8000/api/v1`;
}

export const API_BASE = getApiBase();

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors in private browsing/sandboxed contexts.
  }
}

type ApiEnvelope<T> = {
  success: boolean;
  message: string;
  data: T;
};

type ApiError = {
  detail?: string | { loc?: (string | number)[]; msg: string }[];
  message?: string;
};

export class ApiValidationError extends Error {
  readonly fields: Record<string, string>;

  constructor(fields: Record<string, string>, message: string) {
    super(message);
    this.fields = fields;
  }
}

export class ApiRequestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function requestResponse(
  path: string,
  init?: RequestInit,
  sessionMode: "normal" | "check" | "cookie" = "normal",
): Promise<Response> {
  const token = getAuthToken();
  const headers = new Headers(init?.headers);
  let requestPath = path;
  let requestBody = init?.body;

  const workspaceId = getStoredWorkspaceId();
  if (workspaceId) {
    const url = new URL(`${API_BASE}${path}`, window.location.origin);
    const apiPathPrefix = new URL(API_BASE, window.location.origin).pathname.replace(/\/+$/, "");
    const pathname = apiPathPrefix && url.pathname.startsWith(apiPathPrefix)
      ? url.pathname.slice(apiPathPrefix.length) || "/"
      : url.pathname;
    const roots = [
      "/contacts",
      "/tags",
      "/calls",
      "/meetings",
      "/tasks",
      "/campaigns",
      "/event-webinars",
      "/email-marketing",
      "/calendar-events",
    ];
    const root = roots.find(
      (candidate) => pathname === candidate || pathname.startsWith(`${candidate}/`),
    );
    const method = (init?.method ?? "GET").toUpperCase();
    const isEmailTracking = pathname === "/email-marketing/track/open";

    if (root && !isEmailTracking) {
      if (root !== "/contacts" || (pathname === root && method === "GET")) {
        url.searchParams.set("workspace_id", workspaceId);
      } else if (root === "/contacts" && pathname !== root) {
        // Contact detail mutations are authorized against the selected
        // workspace by the backend, even when workspace_id is also in body.
        url.searchParams.set("workspace_id", workspaceId);
      }

      const createRoots = [
        "/contacts",
        "/tags",
        "/calls",
        "/meetings",
        "/tasks",
        "/campaigns",
        "/event-webinars",
        "/email-marketing",
        "/calendar-events",
      ];
      if (
        createRoots.includes(root) &&
        pathname === root &&
        method === "POST" &&
        typeof requestBody === "string"
      ) {
        try {
          const payload: unknown = JSON.parse(requestBody);
          if (payload && typeof payload === "object" && !Array.isArray(payload)) {
            const data = payload as Record<string, unknown>;
            if (data.workspace_id == null) {
              data.workspace_id = workspaceId;
              requestBody = JSON.stringify(data);
            }
          }
        } catch {
          // Leave non-JSON request bodies unchanged.
        }
      }
      const apiPath = apiPathPrefix && url.pathname.startsWith(apiPathPrefix)
        ? url.pathname.slice(apiPathPrefix.length) || "/"
        : url.pathname;
      requestPath = `${apiPath}${url.search}`;
    }
  }

  if (requestBody && !(requestBody instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (sessionMode === "cookie") {
    headers.delete("Authorization");
    headers.delete("X-Session-Token");
  } else if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE}${requestPath}`, {
    ...init,
    body: requestBody,
    credentials: "include",
    headers,
  });
  const renewedToken = response.headers.get("X-Session-Token");
  if (response.ok && renewedToken && token && sessionMode === "normal" && getAuthToken() === token) {
    setAuthToken(renewedToken);
  }
  if (response.status === 401 && token && sessionMode === "normal" &&
    !path.startsWith("/auth/") && getAuthToken() === token) {
    window.dispatchEvent(new Event("auth:check-session"));
  }

  return response;
}

async function parseApiResponse<T>(response: Response): Promise<T> {
  const responseText = await response.text();
  let body: ApiEnvelope<T> | ApiError;
  try {
    body = JSON.parse(responseText) as ApiEnvelope<T> | ApiError;
  } catch {
    const responseDetail = responseText.trim().slice(0, 500);
    throw new ApiRequestError(
      responseDetail
        ? `Request failed (${response.status} ${response.statusText}): ${responseDetail}`
        : `Request failed (${response.status} ${response.statusText})`,
      response.status,
    );
  }

  if (!response.ok) {
    const detail = "detail" in body ? body.detail : undefined;
    if (Array.isArray(detail)) {
      const fields = Object.fromEntries(detail.map((item) => {
        const name = item.loc?.at(-1);
        return [String(name ?? "form"), item.msg.replace(/^Value error, /, "")];
      }));
      throw new ApiValidationError(fields, "Please correct the highlighted fields and try again.");
    }
    const message =
      typeof detail === "string"
        ? detail
        : "message" in body && body.message
            ? body.message
            : `Request failed (${response.status})`;

    throw new ApiRequestError(message, response.status);
  }

  if (!("success" in body) || !body.success) {
    throw new Error(
      "message" in body && body.message
        ? body.message
        : "The server returned an invalid response.",
    );
  }

  return body.data;
}

function getStoredWorkspaceId(): string | null {
  try {
    const stored = localStorage.getItem(workspaceStorageKey);
    if (!stored) return null;
    const value: unknown = JSON.parse(stored);
    if (
      typeof value === "object" &&
      value !== null &&
      "id" in value &&
      typeof value.id === "string"
    ) {
      return value.id;
    }
  } catch {
    // Ignore unavailable or invalid workspace storage.
  }
  return null;
}


export async function request<T>(
  path: string,
  init?: RequestInit,
  sessionMode: "normal" | "check" | "cookie" = "normal",
): Promise<T> {
  return parseApiResponse<T>(await requestResponse(path, init, sessionMode));
}

export async function requestBlob(path: string, signal?: AbortSignal): Promise<Blob> {
  const response = await requestResponse(path, { signal });
  if (!response.ok) return parseApiResponse<never>(response);
  return response.blob();
}
