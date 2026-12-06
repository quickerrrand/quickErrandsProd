import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

export interface SmsSendResult {
  recipient: string;
  success: boolean;
  messageId?: string;
  error?: string;
  simulated?: boolean;
}

@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);
  private readonly apiKey: string;
  private readonly senderId: string;
  private readonly baseUrl: string;

  constructor(private readonly configService: ConfigService) {
    this.apiKey = this.configService.get<string>("TERMII_API_KEY") || "";
    this.senderId = this.configService.get<string>("TERMII_SENDER_ID") || "QuickErrand";
    this.baseUrl = this.configService.get<string>("TERMII_BASE_URL") || "https://api.ng.termii.com";
  }

  /**
   * Normalizes Nigerian phone number to international E.164 format (e.g. 0803... -> 234803...)
   */
  normalizePhoneNumber(phone: string): string {
    const cleaned = phone.replace(/\D/g, "");
    if (cleaned.startsWith("0") && cleaned.length === 11) {
      return `234${cleaned.slice(1)}`;
    }
    if (cleaned.startsWith("234") && cleaned.length === 13) {
      return cleaned;
    }
    if (cleaned.startsWith("+234")) {
      return cleaned.slice(1);
    }
    return cleaned;
  }

  /**
   * Sends transactional SMS to student/runner mobile device.
   */
  async sendSms(phone: string, message: string): Promise<SmsSendResult> {
    const recipient = this.normalizePhoneNumber(phone);

    if (!recipient || recipient.length < 10) {
      this.logger.warn(`Cannot send SMS to invalid phone number: "${phone}"`);
      return { recipient, success: false, error: "Invalid phone number format" };
    }

    // In development or test, log message and simulate SMS delivery safely
    if (
      process.env.NODE_ENV !== "production" ||
      !this.apiKey ||
      this.apiKey === "termii_test_api_key_placeholder"
    ) {
      this.logger.log(`[SMS Dev/Simulated] Sent to ${recipient}: "${message}"`);
      return {
        recipient,
        success: true,
        messageId: `sim_sms_${Date.now()}`,
        simulated: true,
      };
    }

    try {
      const response = await fetch(`${this.baseUrl}/api/sms/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: recipient,
          from: this.senderId,
          sms: message,
          type: "plain",
          channel: "generic",
          api_key: this.apiKey,
        }),
      });

      const data = (await response.json()) as any;

      if (!response.ok || (data.code && data.code !== "ok")) {
        this.logger.error(`SMS provider error for ${recipient}: ${JSON.stringify(data)}`);
        return { recipient, success: false, error: data.message || "Failed to send SMS" };
      }

      this.logger.log(`SMS successfully delivered to ${recipient}: messageId=${data.message_id}`);
      return { recipient, success: true, messageId: data.message_id };
    } catch (err: any) {
      this.logger.error(`Network error sending SMS to ${recipient}: ${err.message}`);
      return { recipient, success: false, error: err.message };
    }
  }
}
