import { describe, it, expect, vi, beforeEach } from "vitest";
import { notificationApi } from "./notification.api";
import { apiClient } from "./api-client";

vi.mock("./api-client", () => ({
  apiClient: vi.fn(),
}));

describe("notificationApi Client", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("subscribePush", () => {
    it("calls POST /notifications/subscribe with PushSubscriptionDto", async () => {
      vi.mocked(apiClient).mockResolvedValue({ success: true });

      const dto = {
        endpoint: "https://fcm.googleapis.com/fcm/send/token-123",
        p256dhKey: "p256dh-sample-key",
        authSecret: "auth-sample-secret",
        platform: "android",
      };

      const res = await notificationApi.subscribePush(dto);

      expect(apiClient).toHaveBeenCalledWith("/notifications/subscribe", {
        method: "POST",
        body: JSON.stringify(dto),
      });
      expect(res.success).toBe(true);
    });
  });

  describe("unsubscribePush", () => {
    it("calls DELETE /notifications/unsubscribe with endpoint payload", async () => {
      vi.mocked(apiClient).mockResolvedValue({ success: true });

      const endpoint = "https://fcm.googleapis.com/fcm/send/token-123";
      const res = await notificationApi.unsubscribePush(endpoint);

      expect(apiClient).toHaveBeenCalledWith("/notifications/unsubscribe", {
        method: "DELETE",
        body: JSON.stringify({ endpoint }),
      });
      expect(res.success).toBe(true);
    });
  });
});
