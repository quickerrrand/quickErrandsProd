import { apiClient, getStoredUser } from "./api-client";

export interface BackendChatMessageDto {
  id: string;
  orderId: string;
  senderId: string;
  senderRole?: "buyer" | "runner" | "vendor" | "support";
  messageText: string;
  attachmentUrl?: string;
  isRead: boolean;
  createdAt: string;
  sender?: {
    id: string;
    fullName: string;
    email: string;
  };
}

export interface SendOrderMessageDto {
  messageText: string;
  attachmentUrl?: string;
}

export interface LocalOrderChatMessage {
  id: string;
  sender: "buyer" | "runner" | "vendor" | "support";
  body: string;
  sentAt: string;
}

export function mergeAndDeduplicateMessages(
  local: LocalOrderChatMessage[],
  backend: BackendChatMessageDto[],
  viewerRole: "buyer" | "runner" | "vendor",
): LocalOrderChatMessage[] {
  const result: LocalOrderChatMessage[] = [];
  const seenKeys = new Set<string>();

  // 1. Process backend authoritative messages
  for (const bm of backend) {
    let sender: "buyer" | "runner" | "vendor" | "support" = "buyer";
    if (bm.senderRole === "runner") {
      sender = "runner";
    } else if (bm.senderRole === "buyer") {
      sender = "buyer";
    } else if (bm.senderRole === "vendor") {
      sender = "vendor";
    } else if (bm.senderRole === "support") {
      sender = "support";
    } else {
      const storedUser = getStoredUser();
      const isViewerSender = storedUser?.id && storedUser.id === bm.senderId;
      if (isViewerSender) {
        sender = viewerRole;
      } else {
        const email = bm.sender?.email?.toLowerCase() || "";
        if (email.includes("runner")) {
          sender = "runner";
        } else if (email.includes("vendor") || email.includes("store")) {
          sender = "vendor";
        } else {
          sender = "buyer";
        }
      }
    }

    const normalizedBody = bm.messageText.trim().toLowerCase();
    const dedupeKey = `${sender}:::${normalizedBody}`;
    seenKeys.add(dedupeKey);
    seenKeys.add(bm.id);

    result.push({
      id: bm.id,
      sender,
      body: bm.messageText,
      sentAt: bm.createdAt,
    });
  }

  // 2. Process local optimistic / offline messages
  for (const lm of local) {
    const normalizedBody = lm.body.trim().toLowerCase();
    const dedupeKey = `${lm.sender}:::${normalizedBody}`;

    if (seenKeys.has(lm.id) || seenKeys.has(dedupeKey)) {
      continue;
    }

    seenKeys.add(lm.id);
    seenKeys.add(dedupeKey);
    result.push(lm);
  }

  return result.sort(
    (a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime(),
  );
}

export const chatApi = {
  async getMessages(orderId: string): Promise<BackendChatMessageDto[]> {
    return apiClient<BackendChatMessageDto[]>(`/orders/${orderId}/messages`);
  },

  async sendMessage(
    orderId: string,
    messageText: string,
    attachmentUrl?: string,
  ): Promise<BackendChatMessageDto> {
    return apiClient<BackendChatMessageDto>(`/orders/${orderId}/messages`, {
      method: "POST",
      body: JSON.stringify({ messageText, attachmentUrl }),
    });
  },

  getLocalMessages(orderId: string, aliasOrderId?: string): LocalOrderChatMessage[] {
    if (typeof window === "undefined" || !orderId) return [];
    try {
      const rawPrimary = window.localStorage.getItem(`quickerrand_order_chat_${orderId}`);
      const primary: LocalOrderChatMessage[] = rawPrimary ? JSON.parse(rawPrimary) : [];

      if (!aliasOrderId || aliasOrderId === orderId) {
        return primary;
      }

      const rawAlias = window.localStorage.getItem(`quickerrand_order_chat_${aliasOrderId}`);
      const alias: LocalOrderChatMessage[] = rawAlias ? JSON.parse(rawAlias) : [];

      const combinedMap = new Map<string, LocalOrderChatMessage>();
      primary.forEach((m) => combinedMap.set(m.id, m));
      alias.forEach((m) => {
        if (!combinedMap.has(m.id)) {
          combinedMap.set(m.id, m);
        }
      });

      return Array.from(combinedMap.values()).sort(
        (a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime(),
      );
    } catch {
      return [];
    }
  },

  saveLocalMessage(
    orderId: string,
    message: LocalOrderChatMessage,
    aliasOrderId?: string,
  ): LocalOrderChatMessage[] {
    if (typeof window === "undefined" || !orderId) return [];
    try {
      const existing = chatApi.getLocalMessages(orderId, aliasOrderId);
      const alreadyExists = existing.some(
        (m) =>
          m.id === message.id ||
          (m.sender === message.sender &&
            m.body.trim().toLowerCase() === message.body.trim().toLowerCase() &&
            Math.abs(new Date(m.sentAt).getTime() - new Date(message.sentAt).getTime()) < 10000),
      );
      const updated = alreadyExists ? existing : [...existing, message];
      window.localStorage.setItem(`quickerrand_order_chat_${orderId}`, JSON.stringify(updated));
      if (aliasOrderId && aliasOrderId !== orderId) {
        window.localStorage.setItem(
          `quickerrand_order_chat_${aliasOrderId}`,
          JSON.stringify(updated),
        );
      }

      window.dispatchEvent(
        new CustomEvent("quickerrand_chat_updated", {
          detail: { orderId, aliasOrderId, message },
        }),
      );

      return updated;
    } catch {
      return [];
    }
  },
};
