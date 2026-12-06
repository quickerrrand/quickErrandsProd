import { apiClient } from "./api-client";

export interface PushSubscriptionDto {
  endpoint: string;
  p256dhKey: string;
  authSecret: string;
  platform?: string;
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
};
