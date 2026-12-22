import { apiClient } from "./api-client";

export type LedgerActivityStatus = "paid" | "pending" | "failed";

export interface LedgerActivityDto {
  orderId: string;
  orderNumber: string;
  amountKobo: number;
  status: LedgerActivityStatus;
  occurredAt: string;
}

export interface BuyerActivityResponseDto {
  currency: "NGN";
  activities: LedgerActivityDto[];
}

export interface PayableLedgerEntryDto {
  transactionId: string;
  referenceId: string;
  amountKobo: number;
  occurredAt: string;
  description: string;
}

export interface PayableLedgerResponseDto {
  currency: string;
  balanceKobo: number;
  entries: PayableLedgerEntryDto[];
}

export const financeApi = {
  getBuyerActivity(): Promise<BuyerActivityResponseDto> {
    return apiClient<BuyerActivityResponseDto>("/ledger/me/buyer-activity");
  },

  getVendorLedger(vendorId: string): Promise<PayableLedgerResponseDto> {
    return apiClient<PayableLedgerResponseDto>(`/ledger/me/vendor/${vendorId}`);
  },

  getRunnerLedger(): Promise<PayableLedgerResponseDto> {
    return apiClient<PayableLedgerResponseDto>("/ledger/me/runner");
  },
};
