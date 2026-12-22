import { apiClient } from "./api-client";

export type SupportTicketCategory = "order" | "payment" | "delivery" | "safety" | "account" | "feedback" | "other";

export interface CreateSupportTicketDto {
  category: SupportTicketCategory;
  subject: string;
  description: string;
  orderId?: string;
}

export interface SupportTicket {
  id: string;
  category: SupportTicketCategory;
  subject: string;
  description: string;
  orderId?: string;
  status: "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED";
  createdAt: string;
}

export const supportApi = {
  createTicket(dto: CreateSupportTicketDto): Promise<SupportTicket> {
    return apiClient<SupportTicket>("/support/tickets", {
      method: "POST",
      body: JSON.stringify(dto),
    });
  },

  listTickets(): Promise<SupportTicket[]> {
    return apiClient<SupportTicket[]>("/support/tickets");
  },
};
