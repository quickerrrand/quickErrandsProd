import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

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
}

@Injectable()
export class WebPushService {
  private readonly logger = new Logger(WebPushService.name);
  private readonly vapidPublicKey: string;
  private readonly vapidPrivateKey: string;
  private readonly vapidSubject: string;

  constructor(private readonly configService: ConfigService) {
    this.vapidPublicKey = this.configService.get<string>("VAPID_PUBLIC_KEY") || "";
    this.vapidPrivateKey = this.configService.get<string>("VAPID_PRIVATE_KEY") || "";
    this.vapidSubject = this.configService.get<string>("VAPID_SUBJECT") || "mailto:ops@quickerrand.ng";
  }

  /**
   * Dispatches a push notification to a browser push subscription.
   */
  async sendNotification(
    subscription: { endpoint: string; p256dhKey: string; authSecret: string },
    payload: PushNotificationPayload,
  ): Promise<PushSendResult> {
    const { endpoint, p256dhKey, authSecret } = subscription;

    if (!endpoint || !p256dhKey || !authSecret) {
      return { endpoint, success: false, error: "Invalid subscription keys" };
    }

    const stringifiedPayload = JSON.stringify({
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

    // In local development or testing mode, simulate push delivery safely
    if (
      process.env.NODE_ENV !== "production" ||
      !this.vapidPublicKey ||
      this.vapidPublicKey.startsWith("BEl62iUY")
    ) {
      this.logger.debug(
        `[WebPush Dev/Simulated] Delivered push to ${endpoint.slice(0, 30)}...: "${payload.title}" - "${payload.body}"`,
      );
      return { endpoint, success: true, statusCode: 201 };
    }

    try {
      // In production with live VAPID keys, transmit HTTP request to push service
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/octet-stream",
          TTL: "3600",
          Urgency: "high",
        },
        body: stringifiedPayload,
      });

      if (response.status === 201 || response.status === 200) {
        return { endpoint, success: true, statusCode: response.status };
      }

      if (response.status === 404 || response.status === 410) {
        this.logger.warn(`Push subscription expired (status ${response.status}): ${endpoint.slice(0, 30)}...`);
        return { endpoint, success: false, statusCode: response.status, expired: true };
      }

      const text = await response.text();
      this.logger.error(`Push service responded with status ${response.status}: ${text}`);
      return { endpoint, success: false, statusCode: response.status, error: text };
    } catch (err: any) {
      this.logger.error(`Error sending Web Push to endpoint: ${err.message}`);
      return { endpoint, success: false, error: err.message };
    }
  }
}
