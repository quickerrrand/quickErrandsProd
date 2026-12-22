import { apiClient, setStoredSession, clearStoredSession, type AuthTokensResult, type ApiUser } from "./api-client";

export const TERMS_VERSION = "2026-12-draft";

export interface RegisterPayload {
  email: string;
  phone: string;
  password: string;
  fullName: string;
  dateOfBirth: string; // YYYY-MM-DD
  acceptedTermsVersion: string;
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

  /** Name only: phone changes go through requestPhoneOtp/verifyPhone. */
  updateProfile(fullName: string): Promise<ApiUser> {
    return apiClient<ApiUser>("/auth/me", { method: "PATCH", body: JSON.stringify({ fullName }) });
  },

  requestPhoneOtp(phone: string): Promise<void> {
    return apiClient<void>("/auth/phone/otp", { method: "POST", body: JSON.stringify({ phone }) });
  },

  verifyPhone(phone: string, code: string): Promise<void> {
    return apiClient<void>("/auth/phone/verify", { method: "POST", body: JSON.stringify({ phone, code }) });
  },

  forgotPassword(phone: string): Promise<void> {
    return apiClient<void>("/auth/password/forgot", { method: "POST", body: JSON.stringify({ phone }) });
  },

  resetPassword(phone: string, code: string, newPassword: string): Promise<void> {
    return apiClient<void>("/auth/password/reset", {
      method: "POST",
      body: JSON.stringify({ phone, code, newPassword }),
    });
  },

  exportMyData(): Promise<unknown> {
    return apiClient<unknown>("/auth/me/export");
  },

  async deleteAccount(password: string): Promise<void> {
    await apiClient<void>("/auth/me", { method: "DELETE", body: JSON.stringify({ password }) });
    clearStoredSession();
  },

  async logout(): Promise<void> {
    try {
      await apiClient("/auth/logout", { method: "POST", body: "{}" });
    } catch {
      // Server unreachable: still purge the local session.
    } finally {
      clearStoredSession();
    }
  },
};
