import { apiClient } from "./api-client";

export interface InitializePaymentInput {
  callbackUrl?: string;
}

export interface PaymentInitializationResponse {
  authorizationUrl: string;
  reference: string;
  accessCode: string;
  amountKobo: number;
  currency: string;
}

export interface PaymentVerificationResponse {
  orderId: string;
  status: "PAID" | "FAILED" | "PENDING";
  reference: string;
  amountKobo: number;
  currency: string;
  alreadySettled: boolean;
}

export const paymentApi = {
  /**
   * Initializes a live Paystack transaction for an order.
   * Returns authorization URL for redirect or popup.
   */
  async initializePayment(
    orderId: string,
    callbackUrl?: string,
  ): Promise<PaymentInitializationResponse> {
    return apiClient<PaymentInitializationResponse>(
      `/payments/initialize/${encodeURIComponent(orderId)}`,
      {
        method: "POST",
        body: JSON.stringify({ callbackUrl }),
      },
    );
  },

  /**
   * Verifies an order's payment with Paystack by transaction reference.
   * Authoritatively updates order state to CONFIRMED and commits ledger postings.
   */
  async verifyPayment(reference: string): Promise<PaymentVerificationResponse> {
    return apiClient<PaymentVerificationResponse>(
      `/payments/verify/${encodeURIComponent(reference)}`,
    );
  },
};
