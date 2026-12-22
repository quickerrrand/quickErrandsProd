import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

/** Masks an address for logs: ada@example.com -> a***@example.com. */
export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  return domain ? `${local.slice(0, 1)}***@${domain}` : "***";
}

/**
 * Transactional email. Providers: "none" (logs a redacted line, sends nothing) and "resend" (HTTPS API).
 * Message bodies are never logged; they can contain codes.
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly provider: string;
  private readonly apiKey: string;
  private readonly from: string;

  constructor(config: ConfigService) {
    this.provider = config.get<string>("EMAIL_PROVIDER") || "none";
    this.apiKey = config.get<string>("RESEND_API_KEY") || "";
    this.from = config.get<string>("EMAIL_FROM") || "";
    if (this.provider === "resend" && (!this.apiKey || !this.from)) {
      throw new Error("EMAIL_PROVIDER=resend requires RESEND_API_KEY and EMAIL_FROM");
    }
  }

  /** Throws on provider failure so outbox delivery retries. */
  async send(message: EmailMessage): Promise<void> {
    if (this.provider !== "resend") {
      this.logger.log(`[email not sent: provider none] to ${maskEmail(message.to)} subject="${message.subject}"`);
      return;
    }
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: this.from, to: [message.to], subject: message.subject, text: message.text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      this.logger.error(`Email provider rejected message to ${maskEmail(message.to)} (status ${res.status})`);
      throw new Error(`Email provider returned ${res.status}`);
    }
  }
}
