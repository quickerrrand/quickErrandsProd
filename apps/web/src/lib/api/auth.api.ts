import { apiClient, setStoredSession, clearStoredSession, type AuthTokensResult, type ApiUser } from "./api-client";

export interface RegisterPayload {
  email: string;
  phone: string;
  password: string;
  fullName: string;
}

export interface LoginPayload {
  identifier: string;
  password: string;
}

export const authApi = {
  async register(payload: RegisterPayload): Promise<AuthTokensResult> {
    const result = await apiClient<AuthTokensResult>("/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    setStoredSession(result);
    return result;
  },

  async login(payload: LoginPayload): Promise<AuthTokensResult> {
    const result = await apiClient<AuthTokensResult>("/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    setStoredSession(result);
    return result;
  },

  async getMe(): Promise<ApiUser> {
    return apiClient<ApiUser>("/auth/me");
  },

  async logout(): Promise<void> {
    try {
      const legacyToken = typeof window !== "undefined" ? localStorage.getItem("quickerrand_refresh_token") : null;
      await apiClient("/auth/logout", {
        method: "POST",
        body: JSON.stringify(legacyToken ? { refreshToken: legacyToken } : {}),
      });
    } catch {
      // In case server unreachable, still purge local session
    } finally {
      clearStoredSession();
    }
  },
};
