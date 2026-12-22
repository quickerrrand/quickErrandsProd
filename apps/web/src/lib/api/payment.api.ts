import { apiClient } from "./api-client";

export interface PaymentInitializationResponse {
  authorizationUrl: string;
  reference: string;
  accessCode: string;
  amountKobo: number;
  currency: string;
}

export interface PaymentVerificationResponse {
  orderId: string;
  status: "PAID" | "FAILED" | "PENDING" | "REFUND_PENDING" | "REFUNDED";
  reference: string;
  amountKobo: number;
  currency: string;
  alreadySettled: boolean;
}

export const paymentApi = {
  /**
   * Initializes a Paystack transaction for an order. The server builds the callback URL from
   * its own WEB_APP_URL plus this allowlisted relative path, so the client never supplies an origin.
   */
  async initializePayment(
    orderId: string,
    callbackPath: string,
  ): Promise<PaymentInitializationResponse> {
    return apiClient<PaymentInitializationResponse>(
      `/payments/orders/${encodeURIComponent(orderId)}/initialize`,
      {
        method: "POST",
        body: JSON.stringify({ callbackPath }),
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
