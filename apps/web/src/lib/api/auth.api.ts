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

  /** Sends a code to the NEW number (409 if it belongs to another account). */
  requestPhoneChangeOtp(newPhone: string): Promise<void> {
    return apiClient<void>("/auth/phone/change/otp", { method: "POST", body: JSON.stringify({ newPhone }) });
  },

  /** Changes the number after code + current password; the server signs out other sessions. */
  verifyPhoneChange(newPhone: string, code: string, password: string): Promise<void> {
    return apiClient<void>("/auth/phone/change/verify", { method: "POST", body: JSON.stringify({ newPhone, code, password }) });
  },

  /** Emails a code to the new address; the account email changes only after verifyEmail. */
  requestEmailChange(email: string): Promise<ApiUser> {
    return apiClient<ApiUser>("/auth/me", { method: "PATCH", body: JSON.stringify({ email }) });
  },

  verifyEmail(code: string): Promise<ApiUser> {
    return apiClient<ApiUser>("/auth/email/verify", { method: "POST", body: JSON.stringify({ code }) });
  },

  /** Sets the profile photo from an AVATAR upload key. */
  setAvatar(key: string): Promise<{ avatarUrl: string | null }> {
    return apiClient<{ avatarUrl: string | null }>("/auth/me/avatar", { method: "PATCH", body: JSON.stringify({ key }) });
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
