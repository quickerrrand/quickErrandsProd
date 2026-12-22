/**
 * Buyer ↔ vendor inquiries ("Ask Store" / "Ask Kitchen") and their structured quotes.
 * Server-backed only: nothing is cached in browser storage, and quote prices always come from the server.
 */
import { apiClient } from "./api-client";

export interface InquiryMessage {
  id: string;
  author: "buyer" | "vendor";
  body: string;
  createdAt: string;
}

export interface InquiryQuote {
  item: string;
  quantity: number;
  priceMinor: number;
  expiresAt: string;
  status?: "pending" | "approved";
}

export interface SharedVendorInquiry {
  id: string;
  conversationId: string;
  businessId: string;
  vendorName: string;
  buyerName: string;
  body: string;
  status: "Awaiting quote" | "Quoted" | "Answered";
  createdAt: string;
  updatedAt: string;
  unread: boolean;
  messages: InquiryMessage[];
  quote?: InquiryQuote;
}

const json = (body: unknown) => ({ method: "POST", body: JSON.stringify(body) });

export const inquiryApi = {
  listVendorInquiries(vendorId: string): Promise<SharedVendorInquiry[]> {
    return apiClient<SharedVendorInquiry[]>(`/inquiries/vendor/${encodeURIComponent(vendorId)}`);
  },

  /** Resolves to null when no inquiry exists yet for this conversation. */
  async getByConversation(conversationId: string): Promise<SharedVendorInquiry | null> {
    const result = await apiClient<SharedVendorInquiry | null>(`/inquiries/conversation/${encodeURIComponent(conversationId)}`);
    return result && "id" in result ? result : null;
  },

  sendBuyerMessage(params: { conversationId: string; businessId: string; vendorName: string; text: string }): Promise<SharedVendorInquiry> {
    return apiClient<SharedVendorInquiry>("/inquiries/message", json(params));
  },

  vendorReply(inquiryId: string, text: string): Promise<SharedVendorInquiry> {
    return apiClient<SharedVendorInquiry>(`/inquiries/${encodeURIComponent(inquiryId)}/reply`, json({ text }));
  },

  vendorQuote(inquiryId: string, quote: Omit<InquiryQuote, "status">): Promise<SharedVendorInquiry> {
    return apiClient<SharedVendorInquiry>(`/inquiries/${encodeURIComponent(inquiryId)}/quote`, json(quote));
  },

  approveQuote(inquiryId: string): Promise<SharedVendorInquiry> {
    return apiClient<SharedVendorInquiry>(`/inquiries/${encodeURIComponent(inquiryId)}/approve-quote`, { method: "POST" });
  },
};
