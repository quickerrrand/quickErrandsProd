import { apiClient } from "./api-client";

export interface PushSubscriptionDto {
  endpoint: string;
  p256dhKey: string;
  authSecret: string;
  platform?: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  href?: string;
  read: boolean;
  createdAt: string;
}

export interface NotificationListResponse {
  data: NotificationItem[];
  unreadCount: number;
}

interface BackendNotification {
  id: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  readAt?: string | null;
  createdAt: string;
}

function toNotificationItem(notification: BackendNotification): NotificationItem {
  const candidateHref = notification.data?.href;
  return {
    id: notification.id,
    title: notification.title,
    body: notification.body,
    href: typeof candidateHref === "string" && candidateHref.startsWith("/") ? candidateHref : undefined,
    read: Boolean(notification.readAt),
    createdAt: notification.createdAt,
  };
}

export const notificationApi = {
  /**
   * Registers a browser PushSubscription with the backend
   */
  async subscribePush(dto: PushSubscriptionDto): Promise<{ success: boolean }> {
    return apiClient<{ success: boolean }>("/notifications/subscribe", {
      method: "POST",
      body: JSON.stringify(dto),
    });
  },

  /**
   * Deactivates a browser PushSubscription
   */
  async unsubscribePush(endpoint: string): Promise<{ success: boolean }> {
    return apiClient<{ success: boolean }>("/notifications/unsubscribe", {
      method: "DELETE",
      body: JSON.stringify({ endpoint }),
    });
  },

  /**
   * Triggers a test alert for verification
   */
  async sendTestAlert(title: string, body: string): Promise<{ success: boolean }> {
    return apiClient<{ success: boolean }>("/notifications/test-alert", {
      method: "POST",
      body: JSON.stringify({ title, body }),
    });
  },

  async list(): Promise<NotificationListResponse> {
    const response = await apiClient<{ data: BackendNotification[]; unreadCount: number }>("/notifications");
    return { data: response.data.map(toNotificationItem), unreadCount: response.unreadCount };
  },

  async markRead(id: string): Promise<NotificationItem> {
    const response = await apiClient<BackendNotification>(`/notifications/${id}/read`, {
      method: "PATCH",
    });
    return toNotificationItem(response);
  },

  async markAllRead(): Promise<void> {
    await apiClient<void>("/notifications/read-all", {
      method: "PATCH",
    });
  },
};
