/**
 * QuickErrand Centralized Typed API Client
 * Connects apps/web to the NestJS modular-monolith backend (apps/api)
 * Features:
 * - Short-lived JWT access tokens with 7-day rolling refresh sessions
 * - HttpOnly cookie-based refresh token transport (never in localStorage)
 * - Single-flight refresh manager (prevents concurrent race conditions)
 * - Cross-tab token synchronization via BroadcastChannel
 * - Proactive background refresh before token expiry
 * - Safe automatic 401 retry interceptor
 */

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  (typeof window !== "undefined" && window.location?.origin && process.env.NODE_ENV !== "test"
    ? `${window.location.origin}/api/v1`
    : "http://localhost:4000/api/v1");

const TOKEN_KEY = "quickerrand_access_token";
const USER_KEY = "quickerrand_user_session";
const SEVEN_DAYS_SECONDS = 7 * 24 * 60 * 60; // 604800s
export const SESSION_CHANGE_EVENT = "quickerrand:session-change";

function notifySessionChange(kind: "updated" | "cleared"): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(SESSION_CHANGE_EVENT, { detail: kind }),
    );
  }
}

export interface ApiUser {
  id: string;
  email: string;
  phone: string;
  fullName: string;
  roles: string[];
  activeRole: string;
}

export interface AuthTokensResult {
  accessToken: string;
  refreshToken?: string;
  expiresInSeconds: number;
  refreshTokenExpiresInSeconds?: number;
  user: ApiUser;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

// In-memory cache for fast access
let inMemoryAccessToken: string | null = null;
let proactiveRefreshTimer: ReturnType<typeof setTimeout> | null = null;
let singleFlightRefreshPromise: Promise<string | null> | null = null;

// Multi-tab BroadcastChannel
let authChannel: BroadcastChannel | null = null;
if (typeof window !== "undefined" && typeof BroadcastChannel !== "undefined") {
  try {
    authChannel = new BroadcastChannel("quickerrand_auth_channel");
    authChannel.onmessage = (event) => {
      const data = event.data;
      if (data?.type === "TOKEN_REFRESHED" && data.accessToken) {
        inMemoryAccessToken = data.accessToken;
        localStorage.setItem(TOKEN_KEY, data.accessToken);
        document.cookie = `quickerrand_token=${data.accessToken}; path=/; max-age=${data.expiresInSeconds || 900}; SameSite=Lax`;
        if (data.expiresInSeconds) {
          scheduleProactiveRefresh(data.expiresInSeconds);
        }
      } else if (data?.type === "LOGGED_OUT") {
        clearStoredSessionLocal();
      }
    };
  } catch {
    // BroadcastChannel unsupported or blocked
  }
}

export function getStoredToken(): string | null {
  if (inMemoryAccessToken) return inMemoryAccessToken;
  if (typeof window === "undefined") return null;
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) inMemoryAccessToken = token;
  return token;
}

export function getStoredUser(): ApiUser | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function scheduleProactiveRefresh(expiresInSeconds: number): void {
  if (typeof window === "undefined") return;
  if (proactiveRefreshTimer) {
    clearTimeout(proactiveRefreshTimer);
    proactiveRefreshTimer = null;
  }

  // Refresh 2 minutes (120s) before expiry, or at least 15s in the future
  const refreshDelaySeconds = Math.max(expiresInSeconds - 120, 15);
  proactiveRefreshTimer = setTimeout(async () => {
    try {
      await refreshAccessToken();
    } catch {
      // Background proactive refresh error; will retry on next user request via 401 interceptor
    }
  }, refreshDelaySeconds * 1000);
}

export function setStoredSession(auth: AuthTokensResult): void {
  if (typeof window === "undefined") return;
  inMemoryAccessToken = auth.accessToken;
  localStorage.setItem(TOKEN_KEY, auth.accessToken);
  localStorage.setItem(USER_KEY, JSON.stringify(auth.user));

  // Access token cookie for Next.js middleware (short-lived)
  document.cookie = `quickerrand_token=${auth.accessToken}; path=/; max-age=${auth.expiresInSeconds}; SameSite=Lax`;

  // User details cookie for role checks (aligned with 7-day session lifetime)
  const sessionTtl = auth.refreshTokenExpiresInSeconds || SEVEN_DAYS_SECONDS;
  document.cookie = `quickerrand_user=${encodeURIComponent(JSON.stringify(auth.user))}; path=/; max-age=${sessionTtl}; SameSite=Lax`;

  // Start proactive renewal timer
  scheduleProactiveRefresh(auth.expiresInSeconds);
  notifySessionChange("updated");
}

function clearStoredSessionLocal(): void {
  inMemoryAccessToken = null;
  if (proactiveRefreshTimer) {
    clearTimeout(proactiveRefreshTimer);
    proactiveRefreshTimer = null;
  }
  if (typeof window !== "undefined") {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem("quickerrand_refresh_token"); // Clean legacy storage if present
    localStorage.removeItem(USER_KEY);
    document.cookie = `quickerrand_token=; path=/; max-age=0`;
    document.cookie = `quickerrand_user=; path=/; max-age=0`;
    notifySessionChange("cleared");
  }
}

export function clearStoredSession(): void {
  clearStoredSessionLocal();
  if (authChannel) {
    try {
      authChannel.postMessage({ type: "LOGGED_OUT" });
    } catch {
      // Ignored
    }
  }
}

/**
 * Single-Flight Refresh Manager:
 * Merges concurrent refresh calls across components and tabs into one single HTTP request.
 */
export async function refreshAccessToken(): Promise<string | null> {
  if (singleFlightRefreshPromise) {
    return singleFlightRefreshPromise;
  }

  singleFlightRefreshPromise = (async () => {
    try {
      const url = `${API_BASE_URL}/auth/refresh`;
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include", // Transports the HttpOnly quickerrand_refresh_token cookie
        body: JSON.stringify({}),
      });

      if (!response.ok) {
        // Refresh token is revoked or expired
        clearStoredSession();
        return null;
      }

      const result: AuthTokensResult = await response.json();
      setStoredSession(result);

      // Broadcast new token to other tabs
      if (authChannel) {
        try {
          authChannel.postMessage({
            type: "TOKEN_REFRESHED",
            accessToken: result.accessToken,
            expiresInSeconds: result.expiresInSeconds,
          });
        } catch {
          // Ignored
        }
      }

      return result.accessToken;
    } catch {
      return null;
    } finally {
      singleFlightRefreshPromise = null;
    }
  })();

  return singleFlightRefreshPromise;
}

export interface ApiClientOptions extends RequestInit {
  _isRetry?: boolean;
}

export async function apiClient<T>(
  endpoint: string,
  options: ApiClientOptions = {},
): Promise<T> {
  const url = endpoint.startsWith("http") ? endpoint : `${API_BASE_URL}${endpoint}`;
  let token = getStoredToken();

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };

  if (token && !headers["Authorization"]) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    credentials: "include", // Ensure cookies are sent for all API requests
    ...options,
    headers,
  });

  // Safe 401 Auto-Retry Interceptor
  // Don't intercept auth-flow endpoints (login, register, refresh) to allow proper credential error handling
  const isAuthEndpoint =
    endpoint.includes("/auth/login") ||
    endpoint.includes("/auth/register") ||
    endpoint.includes("/auth/refresh");

  if (response.status === 401 && !options._isRetry && !isAuthEndpoint) {
    const refreshedToken = await refreshAccessToken();
    if (refreshedToken) {
      // Retry the exact request once with the new access token
      return apiClient<T>(endpoint, {
        ...options,
        _isRetry: true,
        headers: {
          ...headers,
          Authorization: `Bearer ${refreshedToken}`,
        },
      });
    }
  }

  if (!response.ok) {
    let errorCode = "HTTP_ERROR";
    let errorMessage = `Request failed with status ${response.status}`;
    let errorDetails: unknown = undefined;

    try {
      const errJson = await response.json();
      if (errJson?.error) {
        errorCode = errJson.error.code || errorCode;
        errorMessage = errJson.error.message || errorMessage;
        errorDetails = errJson.error.details;
      }
    } catch {
      // Body not JSON
    }

    throw new ApiError(response.status, errorCode, errorMessage, errorDetails);
  }

  // Handle 204 No Content
  if (response.status === 204) {
    return {} as T;
  }

  return response.json() as Promise<T>;
}
