import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { normalizeNigerianPhone } from "../../../common/phone";

export interface SmsSendResult {
  recipient: string;
  success: boolean;
  messageId?: string;
  error?: string;
  simulated?: boolean;
}

/** Masks a phone for logs: 2348012345678 -> 234801****678. */
function maskPhone(phone: string): string {
  return phone.length > 7 ? `${phone.slice(0, 6)}****${phone.slice(-3)}` : "****";
}

@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);
  private readonly apiKey: string;
  private readonly senderId: string;
  private readonly baseUrl: string;

  constructor(private readonly configService: ConfigService) {
    // validateConfig requires TERMII_API_KEY in production, so production never falls back to simulation.
    this.apiKey = this.configService.get<string>("TERMII_API_KEY") || "";
    this.senderId = this.configService.get<string>("TERMII_SENDER_ID") || "QuickErrand";
    this.baseUrl = this.configService.get<string>("TERMII_BASE_URL") || "https://api.ng.termii.com";
  }

  /** Termii expects international format without "+": 0803... -> 234803... ; returns digits as-is when not a NG mobile. */
  normalizePhoneNumber(phone: string): string {
    return normalizeNigerianPhone(phone)?.slice(1) ?? phone.replace(/\D/g, "");
  }

  /** Sends a transactional SMS. Message content (codes/PINs) and full numbers are never logged. */
  async sendSms(phone: string, message: string): Promise<SmsSendResult> {
    const recipient = this.normalizePhoneNumber(phone);

    if (!recipient || recipient.length < 10) {
      this.logger.warn("Cannot send SMS: invalid phone number format");
      return { recipient, success: false, error: "Invalid phone number format" };
    }

    if (process.env.NODE_ENV !== "production") {
      this.logger.log(`[SMS simulated] to ${maskPhone(recipient)} (${message.length} chars)`);
      return { recipient, success: true, messageId: `sim_sms_${Date.now()}`, simulated: true };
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
        signal: AbortSignal.timeout(10_000),
      });

      const data = (await response.json().catch(() => ({}))) as { code?: string; message?: string; message_id?: string };

      if (!response.ok || (data.code && data.code !== "ok")) {
        this.logger.error(`SMS provider rejected message to ${maskPhone(recipient)} (status ${response.status})`);
        return { recipient, success: false, error: data.message || "Failed to send SMS" };
      }

      this.logger.log(`SMS sent to ${maskPhone(recipient)}: messageId=${data.message_id}`);
      return { recipient, success: true, messageId: data.message_id };
    } catch (err) {
      this.logger.error(`Network error sending SMS to ${maskPhone(recipient)}: ${(err as Error).message}`);
      return { recipient, success: false, error: "SMS provider unreachable" };
    }
  }
}
