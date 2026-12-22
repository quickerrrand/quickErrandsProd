import {
  Injectable,
  Logger,
  BadGatewayException,
  BadRequestException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as crypto from "node:crypto";

export interface InitializePaystackOptions {
  email: string;
  amountKobo: number;
  reference: string;
  callbackUrl?: string;
  metadata?: Record<string, any>;
}

export interface PaystackInitResponse {
  authorizationUrl: string;
  accessCode: string;
  reference: string;
}

export interface PaystackVerifyResponse {
  status: "success" | "failed" | "abandoned";
  amountKobo: number;
  currency: string;
  reference: string;
  channel?: string;
  paidAt?: string;
  metadata?: Record<string, any>;
}

export type PaystackRefundStatus = "pending" | "processing" | "processed" | "failed" | "needs-attention";

export interface PaystackRefund {
  id: string;
  status: PaystackRefundStatus;
  amountKobo: number;
  currency: string;
  transactionReference?: string;
}

export interface PaystackTransactionSummary {
  reference: string;
  status: string;
  amountKobo: number;
  currency: string;
}

export interface PaystackDispute {
  id: string;
  status: string;
  resolution: string | null;
  refundAmountKobo: number;
  currency: string;
  transactionReference?: string;
  transactionAmountKobo?: number;
  dueAt?: string | null;
}

export type PaystackTransferStatus =
  | "pending" | "otp" | "received" | "success" | "failed" | "reversed" | "abandoned" | "blocked" | "rejected";

export interface PaystackTransfer {
  reference: string;
  status: PaystackTransferStatus;
  amountKobo: number;
  transferCode?: string;
  failureReason?: string;
}

export interface PaystackBank {
  name: string;
  code: string;
}

/** Thrown when a lookup returns 404 so callers can tell "not there" from "gateway down". */
export class PaystackNotFoundError extends Error {}

@Injectable()
export class PaystackService {
  private readonly logger = new Logger(PaystackService.name);
  // No demo fallbacks: a missing key must fail closed, never sign or call with a guessable secret.
  private readonly secretKey?: string;
  private readonly webhookSecret?: string;
  private readonly baseUrl: string;

  constructor(private readonly configService: ConfigService) {
    this.secretKey = this.configService.get<string>("PAYSTACK_SECRET_KEY") || undefined;
    this.webhookSecret = this.configService.get<string>("PAYSTACK_WEBHOOK_SECRET") || undefined;
    this.baseUrl =
      this.configService.get<string>("PAYSTACK_BASE_URL") || "https://api.paystack.co";
  }

  /**
   * Initializes a transaction with Paystack.
   * Returns authorization_url and reference.
   */
  async initializeTransaction(options: InitializePaystackOptions): Promise<PaystackInitResponse> {
    const { email, amountKobo, reference, callbackUrl, metadata } = options;

    if (!amountKobo || amountKobo <= 0) {
      throw new BadRequestException("Payment amount must be a positive integer in minor units (kobo)");
    }

    const payload = {
      email,
      amount: amountKobo, // Paystack requires integer kobo
      currency: "NGN",
      reference,
      callback_url: callbackUrl,
      metadata: {
        ...metadata,
        platform: "QuickErrand",
      },
    };

    try {
      const response = await fetch(`${this.baseUrl}/transaction/initialize`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.requireSecretKey()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const body = (await response.json()) as any;

      if (!response.ok || !body.status) {
        this.logger.error(
          `Paystack transaction initialization failed for reference ${reference}: ${body?.message ?? response.status}`,
        );
        throw new BadGatewayException(
          body.message || "Failed to initialize payment transaction with gateway",
        );
      }

      return {
        authorizationUrl: body.data.authorization_url,
        accessCode: body.data.access_code,
        reference: body.data.reference || reference,
      };
    } catch (err: any) {
      if (err instanceof BadGatewayException || err instanceof BadRequestException || err instanceof ServiceUnavailableException) {
        throw err;
      }
      this.logger.error(`Network error calling Paystack initialization: ${err.message}`, err.stack);
      throw new BadGatewayException("Payment gateway is temporarily unavailable. Please retry.");
    }
  }

  /**
   * Independent server verification of a Paystack transaction by reference.
   */
  async verifyTransaction(reference: string): Promise<PaystackVerifyResponse> {
    if (!reference) {
      throw new BadRequestException("Payment reference is required for verification");
    }

    try {
      const response = await fetch(
        `${this.baseUrl}/transaction/verify/${encodeURIComponent(reference)}`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${this.requireSecretKey()}`,
          },
        },
      );

      const body = (await response.json()) as any;

      if (!response.ok || !body.status) {
        this.logger.error(
          `Paystack transaction verification failed for reference ${reference}: ${body?.message ?? response.status}`,
        );
        throw new BadGatewayException(
          body.message || "Failed to verify transaction with payment gateway",
        );
      }

      const data = body.data;
      return {
        status: data.status,
        amountKobo: data.amount,
        currency: data.currency,
        reference: data.reference,
        channel: data.channel,
        paidAt: data.paid_at,
        metadata: data.metadata,
      };
    } catch (err: any) {
      if (err instanceof BadGatewayException || err instanceof BadRequestException || err instanceof ServiceUnavailableException) {
        throw err;
      }
      this.logger.error(`Network error verifying Paystack transaction: ${err.message}`, err.stack);
      throw new BadGatewayException("Failed to verify transaction with gateway. Please retry.");
    }
  }

  /** Requests an original-method refund (Paystack Refund API). Accepted != processed. */
  async createRefund(transactionReference: string, amountKobo: number, merchantNote: string): Promise<PaystackRefund> {
    const body = await this.call("/refund", {
      method: "POST",
      body: JSON.stringify({ transaction: transactionReference, amount: amountKobo, merchant_note: merchantNote.slice(0, 200) }),
    });
    return this.toRefund(body.data);
  }

  /** Authoritative refund status lookup, used before trusting a refund webhook. */
  async fetchRefund(refundId: string): Promise<PaystackRefund> {
    const body = await this.call(`/refund/${encodeURIComponent(refundId)}`, { method: "GET" });
    return this.toRefund(body.data);
  }

  /** Refunds already recorded at Paystack for a transaction (crash recovery before creating another). */
  async listRefundsForTransaction(transactionReference: string): Promise<PaystackRefund[]> {
    const body = await this.call(`/refund?reference=${encodeURIComponent(transactionReference)}&perPage=50`, { method: "GET" });
    return (body.data ?? []).map((d: any) => this.toRefund(d));
  }

  /** One page of refunds created in [from, to]. */
  async listRefunds(from: Date, to: Date, page: number, perPage = 100): Promise<PaystackRefund[]> {
    const q = `from=${from.toISOString()}&to=${to.toISOString()}&perPage=${perPage}&page=${page}`;
    const body = await this.call(`/refund?${q}`, { method: "GET" });
    return (body.data ?? []).map((d: any) => this.toRefund(d));
  }

  /** One page of successful transactions created in [from, to]. */
  async listTransactions(from: Date, to: Date, page: number, perPage = 100): Promise<PaystackTransactionSummary[]> {
    const q = `status=success&from=${from.toISOString()}&to=${to.toISOString()}&perPage=${perPage}&page=${page}`;
    const body = await this.call(`/transaction?${q}`, { method: "GET" });
    return (body.data ?? []).map((d: any) => ({
      reference: String(d.reference),
      status: d.status,
      amountKobo: Number(d.amount),
      currency: String(d.currency ?? "NGN").toUpperCase(),
    }));
  }

  /** Authoritative dispute (chargeback) record; webhook bodies are never trusted. */
  async fetchDispute(disputeId: string): Promise<PaystackDispute> {
    const body = await this.call(`/dispute/${encodeURIComponent(disputeId)}`, { method: "GET" });
    const d = body.data;
    return {
      id: String(d.id),
      status: d.status,
      resolution: d.resolution ?? null,
      refundAmountKobo: Number(d.refund_amount) || Number(d.transaction?.amount) || 0,
      currency: String(d.currency ?? d.transaction?.currency ?? "NGN").toUpperCase(),
      transactionReference: d.transaction?.reference ?? d.transaction_reference,
      transactionAmountKobo: d.transaction?.amount != null ? Number(d.transaction.amount) : undefined,
      dueAt: d.due_at ?? null,
    };
  }

  async listBanks(): Promise<PaystackBank[]> {
    const banks: PaystackBank[] = [];
    let next: string | null = null;
    for (let i = 0; i < 10; i++) {
      const cursor = next ? `&next=${encodeURIComponent(next)}` : "";
      const body = await this.call(`/bank?country=nigeria&currency=NGN&perPage=100&use_cursor=true${cursor}`, { method: "GET" });
      for (const b of body.data ?? []) if (b.active !== false && !b.is_deleted) banks.push({ name: b.name, code: String(b.code) });
      next = body.meta?.next ?? null;
      if (!next) break;
    }
    return banks;
  }

  /** Bank-verified account holder name for a NUBAN. */
  async resolveAccount(accountNumber: string, bankCode: string): Promise<{ accountName: string }> {
    const q = `account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`;
    const body = await this.call(`/bank/resolve?${q}`, { method: "GET" });
    return { accountName: String(body.data.account_name) };
  }

  async createTransferRecipient(name: string, accountNumber: string, bankCode: string): Promise<{ recipientCode: string }> {
    const body = await this.call("/transferrecipient", {
      method: "POST",
      body: JSON.stringify({ type: "nuban", name, account_number: accountNumber, bank_code: bankCode, currency: "NGN" }),
    });
    return { recipientCode: String(body.data.recipient_code) };
  }

  /**
   * Moves money out of the Paystack balance. Fails closed unless ENABLE_PAYOUTS is true (ADR-0007 is
   * still Proposed). Initiation is not success: only the transfer webhook or verifyTransfer is.
   */
  async initiateTransfer(input: { amountKobo: number; recipientCode: string; reference: string; reason: string }): Promise<PaystackTransfer> {
    if (String(this.configService.get("ENABLE_PAYOUTS") ?? "false").toLowerCase() !== "true") {
      throw new ServiceUnavailableException("Payouts are disabled (ENABLE_PAYOUTS=false)");
    }
    if (!Number.isSafeInteger(input.amountKobo) || input.amountKobo <= 0) {
      throw new BadRequestException("Transfer amount must be a positive integer in kobo");
    }
    const body = await this.call("/transfer", {
      method: "POST",
      body: JSON.stringify({
        source: "balance",
        amount: input.amountKobo,
        currency: "NGN",
        recipient: input.recipientCode,
        reference: input.reference,
        reason: input.reason.slice(0, 100),
      }),
    });
    return this.toTransfer(body.data, input.reference);
  }

  /** Authoritative transfer status; throws PaystackNotFoundError if Paystack has no such reference. */
  async verifyTransfer(reference: string): Promise<PaystackTransfer> {
    const body = await this.call(`/transfer/verify/${encodeURIComponent(reference)}`, { method: "GET" });
    return this.toTransfer(body.data, reference);
  }

  private toTransfer(data: any, reference: string): PaystackTransfer {
    return {
      reference: String(data?.reference ?? reference),
      status: data?.status,
      amountKobo: Number(data?.amount),
      transferCode: data?.transfer_code,
      failureReason: typeof data?.reason_for_failure === "string" ? data.reason_for_failure : undefined,
    };
  }

  private toRefund(data: any): PaystackRefund {
    return {
      id: String(data.id),
      status: data.status,
      amountKobo: Number(data.amount),
      currency: data.currency,
      transactionReference: data.transaction_reference ?? data.transaction?.reference,
    };
  }

  private async call(path: string, init: { method: string; body?: string }): Promise<any> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${this.requireSecretKey()}`, "Content-Type": "application/json" },
      });
    } catch (err: any) {
      if (err instanceof ServiceUnavailableException) throw err;
      this.logger.error(`Network error calling Paystack ${path}: ${err.message}`);
      throw new BadGatewayException("Payment gateway is temporarily unavailable. Please retry.");
    }
    const body = (await response.json().catch(() => ({}))) as any;
    if (response.status === 404) throw new PaystackNotFoundError(body.message || `Paystack ${path} not found`);
    if (!response.ok || !body.status) {
      this.logger.error(`Paystack ${init.method} ${path.split("?")[0]} failed: ${body.message ?? response.status}`);
      throw new BadGatewayException(body.message || "Payment gateway request failed");
    }
    return body;
  }

  private requireSecretKey(): string {
    if (!this.secretKey) throw new ServiceUnavailableException("Payment gateway is not configured");
    return this.secretKey;
  }

  /**
   * Verifies incoming webhook HMAC-SHA512 signature against the raw request body.
   * Uses crypto.timingSafeEqual to prevent timing attacks.
   */
  verifyWebhookSignature(rawBody: Buffer | string, signature: string): boolean {
    if (!rawBody || !signature || !this.webhookSecret) {
      return false;
    }

    try {
      const computedHash = crypto
        .createHmac("sha512", this.webhookSecret)
        .update(rawBody)
        .digest("hex");

      const signatureBuffer = Buffer.from(signature, "hex");
      const computedBuffer = Buffer.from(computedHash, "hex");

      if (signatureBuffer.length !== computedBuffer.length) {
        return false;
      }

      return crypto.timingSafeEqual(signatureBuffer, computedBuffer);
    } catch (err: any) {
      this.logger.warn(`Error during webhook signature verification: ${err.message}`);
      return false;
    }
  }
}
