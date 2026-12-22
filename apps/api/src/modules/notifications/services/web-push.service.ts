import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as webpush from "web-push";

export interface PushNotificationPayload {
  title: string;
  body: string;
  icon?: string;
  badge?: string;
  sound?: string;
  vibrate?: number[];
  tag?: string;
  data?: Record<string, any>;
  actions?: Array<{ action: string; title: string }>;
}

export interface PushSendResult {
  endpoint: string;
  success: boolean;
  statusCode?: number;
  error?: string;
  expired?: boolean;
  simulated?: boolean;
}

const PUSH_HOST_SUFFIXES = ["fcm.googleapis.com", "updates.push.services.mozilla.com", ".notify.windows.com", "web.push.apple.com"];

/** Only real browser push services may be stored or called (prevents SSRF through subscription endpoints). */
export function isAllowedPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  return PUSH_HOST_SUFFIXES.some((allowed) =>
    allowed.startsWith(".") ? host.endsWith(allowed) && host.length > allowed.length : host === allowed,
  );
}

@Injectable()
export class WebPushService {
  private readonly logger = new Logger(WebPushService.name);
  private readonly vapid?: { subject: string; publicKey: string; privateKey: string };

  constructor(private readonly configService: ConfigService) {
    const publicKey = this.configService.get<string>("VAPID_PUBLIC_KEY");
    const privateKey = this.configService.get<string>("VAPID_PRIVATE_KEY");
    const subject = this.configService.get<string>("VAPID_SUBJECT") || "mailto:ops@quickerrand.ng";
    // validateConfig makes the keys mandatory in production; elsewhere sends are simulated without them.
    if (publicKey && privateKey) this.vapid = { subject, publicKey, privateKey };
  }

  /** Encrypts (aes128gcm) and sends a VAPID-signed push message. */
  async sendNotification(
    subscription: { endpoint: string; p256dhKey: string; authSecret: string },
    payload: PushNotificationPayload,
  ): Promise<PushSendResult> {
    const { endpoint, p256dhKey, authSecret } = subscription;

    if (!endpoint || !p256dhKey || !authSecret) {
      return { endpoint, success: false, error: "Invalid subscription keys" };
    }
    if (!isAllowedPushEndpoint(endpoint)) {
      return { endpoint, success: false, error: "Push endpoint host is not allowed", expired: true };
    }

    const body = JSON.stringify({
      notification: {
        title: payload.title,
        body: payload.body,
        icon: payload.icon || "/icons/icon-192.png",
        badge: payload.badge || "/icons/badge-72.png",
        vibrate: payload.vibrate || [200, 100, 200],
        tag: payload.tag || `notification-${Date.now()}`,
        sound: payload.sound || "default",
        data: payload.data || {},
        actions: payload.actions || [],
      },
    });

    if (!this.vapid || process.env.NODE_ENV === "test") {
      // Never log the body: it can carry PINs or personal details.
      this.logger.debug(`[WebPush simulated] tag=${payload.tag ?? "-"}`);
      return { endpoint, success: true, statusCode: 201, simulated: true };
    }

    try {
      const res = await webpush.sendNotification({ endpoint, keys: { p256dh: p256dhKey, auth: authSecret } }, body, {
        vapidDetails: this.vapid,
        TTL: 3600,
        urgency: "high",
        timeout: 10_000,
      });
      return { endpoint, success: true, statusCode: res.statusCode };
    } catch (err) {
      const statusCode = (err as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) {
        return { endpoint, success: false, statusCode, expired: true };
      }
      this.logger.error(`Web Push send failed (status ${statusCode ?? "network"})`);
      return { endpoint, success: false, statusCode, error: "Push delivery failed" };
    }
  }
}
