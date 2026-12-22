/**
 * QuickErrand Centralized Typed API Client
 * Connects apps/web to the NestJS modular-monolith backend (apps/api)
 * Features:
 * - Short-lived JWT access tokens with 7-day rolling refresh sessions
 * - Access token kept in memory only; refresh token is an HttpOnly cookie set by the API
 * - Single-flight refresh manager (prevents concurrent race conditions)
 * - Cross-tab token synchronization via BroadcastChannel
 * - Proactive background refresh before token expiry
 * - Safe automatic 401 retry interceptor
 */

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  (typeof window !== "undefined" && window.location?.origin && process.env.NODE_ENV !== "test"
    ? `${window.location.origin}/api/v1`
    : `${process.env.API_INTERNAL_URL || "http://localhost:4000"}/api/v1`); // server-side renders (e.g. /store/[slug])

export const SESSION_CHANGE_EVENT = "quickerrand:session-change";
/**
 * Non-sensitive routing hint read by proxy.ts for redirect UX only. It holds role names,
 * never a token; the API authorises every request independently.
 */
export const ROLE_HINT_COOKIE = "quickerrand_role";
const SEVEN_DAYS_SECONDS = 7 * 24 * 60 * 60;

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
  phoneVerifiedAt?: string | null;
  /** What GET /auth/me returns; phoneVerifiedAt is the older field. */
  phoneVerified?: boolean;
  avatarUrl?: string;
}

export interface AuthTokensResult {
  accessToken: string;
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

// Access token and user live in memory only; a reload restores them via the HttpOnly refresh cookie.
let inMemoryAccessToken: string | null = null;
let inMemoryUser: ApiUser | null = null;
let proactiveRefreshTimer: ReturnType<typeof setTimeout> | null = null;
let singleFlightRefreshPromise: Promise<string | null> | null = null;

function writeRoleHint(roles: string[] | null, maxAgeSeconds = 0): void {
  if (typeof document === "undefined") return;
  const secure = window.location?.protocol === "https:" ? "; Secure" : "";
  const value = roles ? encodeURIComponent(roles.join(",")) : "";
  document.cookie = `${ROLE_HINT_COOKIE}=${value}; path=/; max-age=${roles ? maxAgeSeconds : 0}; SameSite=Lax${secure}`;
}

let authChannel: BroadcastChannel | null = null;
if (typeof window !== "undefined" && typeof BroadcastChannel !== "undefined") {
  try {
    authChannel = new BroadcastChannel("quickerrand_auth_channel");
    authChannel.onmessage = (event: MessageEvent<{ type?: string; accessToken?: string; expiresInSeconds?: number; user?: ApiUser }>) => {
      const data = event.data;
      if (data?.type === "TOKEN_REFRESHED" && data.accessToken) {
        inMemoryAccessToken = data.accessToken;
        if (data.user) inMemoryUser = data.user;
        if (data.expiresInSeconds) scheduleProactiveRefresh(data.expiresInSeconds);
      } else if (data?.type === "LOGGED_OUT") {
        clearStoredSessionLocal();
      }
    };
  } catch {
    // BroadcastChannel unsupported or blocked
  }
}

export function getStoredToken(): string | null {
  return inMemoryAccessToken;
}

export function getStoredUser(): ApiUser | null {
  return inMemoryUser;
}

function scheduleProactiveRefresh(expiresInSeconds: number): void {
  if (typeof window === "undefined") return;
  if (proactiveRefreshTimer) clearTimeout(proactiveRefreshTimer);
  const refreshDelaySeconds = Math.max(expiresInSeconds - 120, 15);
  proactiveRefreshTimer = setTimeout(() => {
    void refreshAccessToken();
  }, refreshDelaySeconds * 1000);
}

export function setStoredSession(auth: AuthTokensResult): void {
  if (typeof window === "undefined") return;
  inMemoryAccessToken = auth.accessToken;
  inMemoryUser = auth.user;
  writeRoleHint(auth.user.roles, auth.refreshTokenExpiresInSeconds || SEVEN_DAYS_SECONDS);
  scheduleProactiveRefresh(auth.expiresInSeconds);
  notifySessionChange("updated");
}

function clearStoredSessionLocal(): void {
  inMemoryAccessToken = null;
  inMemoryUser = null;
  if (proactiveRefreshTimer) {
    clearTimeout(proactiveRefreshTimer);
    proactiveRefreshTimer = null;
  }
  if (typeof window !== "undefined") {
    // Purge tokens left by older builds that kept them in readable storage.
    for (const key of ["quickerrand_access_token", "quickerrand_refresh_token", "quickerrand_user_session"]) {
      window.localStorage.removeItem(key);
    }
    document.cookie = "quickerrand_token=; path=/; max-age=0";
    document.cookie = "quickerrand_user=; path=/; max-age=0";
    writeRoleHint(null);
    notifySessionChange("cleared");
  }
}

export function clearStoredSession(): void {
  clearStoredSessionLocal();
  try {
    authChannel?.postMessage({ type: "LOGGED_OUT" });
  } catch {
    // Ignored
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
            user: result.user,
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
  const token = getStoredToken();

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
  const isAuthEndpoint = /\/auth\/(login|register|refresh|password|phone)/.test(endpoint);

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
