import { ApiError, apiClient } from "./api-client";

export interface BankDto {
  name: string;
  code: string;
}

export interface PayoutAccountDto {
  bankCode: string;
  bankName?: string;
  accountLast4: string;
  /** Name the bank returned for the account (Paystack resolve). */
  accountName: string;
  /** When the account was last set; payouts are held for 48h after a change. */
  changedAt: string;
  nameMatches?: boolean;
}

export type PayoutStatus = "PENDING" | "HELD" | "PROCESSING" | "PAID" | "FAILED" | "REVERSED";

export interface PayoutDto {
  id: string;
  amountKobo: number;
  currency?: string;
  status: PayoutStatus;
  scheduledFor?: string | null;
  paidAt?: string | null;
  failureReason?: string | null;
}

export interface PayoutListDto {
  data: PayoutDto[];
  total: number;
  /** Present when the API says whether transfers are switched on (ENABLE_PAYOUTS). */
  payoutsEnabled?: boolean;
}

export const PAYOUT_ACCOUNT_HOLD_HOURS = 48;

export const payoutApi = {
  listBanks(): Promise<BankDto[]> {
    return apiClient<BankDto[]>("/banks");
  },

  /** Null when no account has been added yet. */
  async getMyPayoutAccount(): Promise<PayoutAccountDto | null> {
    try {
      return await apiClient<PayoutAccountDto | null>("/runners/me/payout-account");
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 404) return null;
      throw caught;
    }
  },

  /** The server resolves the name with the bank and creates the transfer recipient; the full number is never stored. */
  setMyPayoutAccount(bankCode: string, accountNumber: string): Promise<PayoutAccountDto> {
    return apiClient<PayoutAccountDto>("/runners/me/payout-account", { method: "PUT", body: JSON.stringify({ bankCode, accountNumber }) });
  },

  /**
   * Name preview before saving. Returns null when the API has no preview endpoint (404);
   * the PUT still verifies the name, so saving stays safe.
   */
  async resolveAccountName(bankCode: string, accountNumber: string): Promise<string | null> {
    try {
      const result = await apiClient<{ accountName: string }>(
        `/banks/resolve?bankCode=${encodeURIComponent(bankCode)}&accountNumber=${encodeURIComponent(accountNumber)}`,
      );
      return result.accountName;
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 404 && caught.code !== "ACCOUNT_NOT_FOUND") return null;
      throw caught;
    }
  },

  async listMyPayouts(page = 1, limit = 20): Promise<PayoutListDto> {
    const result = await apiClient<PayoutDto[] | PayoutListDto>(`/payouts/me?page=${page}&limit=${limit}`);
    return Array.isArray(result) ? { data: result, total: result.length } : result;
  },
};
