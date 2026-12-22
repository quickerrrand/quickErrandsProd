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
    if (!response.ok || !body.status) {
      this.logger.error(`Paystack ${init.method} ${path} failed: ${body.message ?? response.status}`);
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
