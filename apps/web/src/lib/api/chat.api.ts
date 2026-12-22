import { apiClient } from "./api-client";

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
};
