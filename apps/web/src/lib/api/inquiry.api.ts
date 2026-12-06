/**
 * QuickErrand Vendor Inquiry & Structured Quote Store
 * Enables real-time two-way communication between:
 * 1. Buyer storefront "Ask Store" / "Ask Kitchen" / "Ask Pharmacy" inquiries
 * 2. Vendor Workspace "Inquiries & Quotes" portal
 * Synchronized with PostgreSQL backend via NestJS API + localStorage optimistic caching + cross-tab synchronization.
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
  buyerEmail?: string;
  body: string;
  status: "Awaiting quote" | "Quoted" | "Answered";
  createdAt: string;
  updatedAt: string;
  unread: boolean;
  messages: InquiryMessage[];
  quote?: InquiryQuote;
}

const INQUIRIES_STORAGE_KEY = "quickerrand_shared_inquiries";

function readAllInquiries(): SharedVendorInquiry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(INQUIRIES_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeAllInquiries(inquiries: SharedVendorInquiry[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(INQUIRIES_STORAGE_KEY, JSON.stringify(inquiries));
  } catch {
    // Storage quota or disabled
  }
}

function dispatchInquiryUpdated(inquiryId?: string, businessId?: string): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("quickerrand_inquiry_updated", {
        detail: { inquiryId, businessId },
      }),
    );
  }
}

// Enable cross-tab storage synchronization
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === INQUIRIES_STORAGE_KEY) {
      dispatchInquiryUpdated();
    }
  });
}

function mergeServerInquiry(
  serverInq: any,
  list: SharedVendorInquiry[],
): boolean {
  if (!serverInq || !serverInq.id) return false;

  const mapped: SharedVendorInquiry = {
    id: serverInq.id,
    conversationId: serverInq.conversationId || `inquiry-${serverInq.vendorId}`,
    businessId: serverInq.vendorId || serverInq.businessId,
    vendorName: serverInq.vendorName || "Store Partner",
    buyerName: serverInq.buyerName || "Campus Student",
    buyerEmail: serverInq.buyerEmail,
    body: serverInq.body || "",
    status: serverInq.status || "Awaiting quote",
    createdAt: typeof serverInq.createdAt === "string" ? serverInq.createdAt : new Date(serverInq.createdAt).toISOString(),
    updatedAt: typeof serverInq.updatedAt === "string" ? serverInq.updatedAt : new Date(serverInq.updatedAt).toISOString(),
    unread: Boolean(serverInq.unread),
    messages: Array.isArray(serverInq.messages) ? serverInq.messages : [],
    quote: serverInq.quote || undefined,
  };

  const idx = list.findIndex(
    (item) => item.id === mapped.id || item.conversationId === mapped.conversationId,
  );

  if (idx >= 0) {
    const existing = list[idx];
    const serverTime = new Date(mapped.updatedAt).getTime();
    const localTime = new Date(existing.updatedAt).getTime();

    // Only update if server has new messages, newer timestamp, or changed quote/status
    const hasMoreMessages = mapped.messages.length > (existing.messages?.length || 0);
    const hasNewerTime = serverTime > localTime;
    const statusChanged = mapped.status !== existing.status;
    const quoteChanged =
      Boolean(mapped.quote) !== Boolean(existing.quote) ||
      Boolean(
        mapped.quote &&
          existing.quote &&
          (mapped.quote.status !== existing.quote.status ||
            mapped.quote.priceMinor !== existing.quote.priceMinor ||
            mapped.quote.item !== existing.quote.item),
      );

    if (hasMoreMessages || hasNewerTime || statusChanged || quoteChanged) {
      list[idx] = mapped;
      return true;
    }
    return false;
  } else {
    list.unshift(mapped);
    return true;
  }
}

export const inquiryApi = {
  getInquiries(businessId?: string): SharedVendorInquiry[] {
    const list = readAllInquiries();
    if (!businessId) return list;

    const clean = businessId.toLowerCase().trim();
    const core = clean
      .replace(/-campus-pharmacy$/i, "")
      .replace(/-pharmacy$/i, "")
      .replace(/-provisions$/i, "")
      .replace(/-fresh-mart$/i, "")
      .replace(/-kitchen$/i, "")
      .replace(/-delicacies$/i, "");

    return list.filter((inq) => {
      const inqId = (inq.businessId || "").toLowerCase();
      if (inqId === clean) return true;
      if (core && (inqId.includes(core) || core.includes(inqId))) return true;
      if (clean.includes(inqId) || inqId.includes(clean)) return true;
      return false;
    });
  },

  getInquiryByConversation(conversationId: string): SharedVendorInquiry | null {
    const list = readAllInquiries();
    return list.find((inq) => inq.conversationId === conversationId) ?? null;
  },

  getInquiryById(id: string): SharedVendorInquiry | null {
    const list = readAllInquiries();
    return list.find((inq) => inq.id === id) ?? null;
  },

  async syncVendorInquiries(businessId: string): Promise<SharedVendorInquiry[]> {
    if (!businessId) return inquiryApi.getInquiries();
    try {
      const serverList = await apiClient<any[]>(`/inquiries/vendor/${encodeURIComponent(businessId)}`);
      if (Array.isArray(serverList)) {
        const localList = readAllInquiries();
        let changed = false;
        for (const serverInq of serverList) {
          if (mergeServerInquiry(serverInq, localList)) {
            changed = true;
          }
        }
        if (changed) {
          writeAllInquiries(localList);
          dispatchInquiryUpdated(undefined, businessId);
        }
      }
    } catch {
      // Offline fallback
    }
    return inquiryApi.getInquiries(businessId);
  },

  async syncConversationInquiry(conversationId: string): Promise<SharedVendorInquiry | null> {
    if (!conversationId) return null;
    try {
      const serverInq = await apiClient<any>(`/inquiries/conversation/${encodeURIComponent(conversationId)}`);
      if (serverInq) {
        const localList = readAllInquiries();
        if (mergeServerInquiry(serverInq, localList)) {
          writeAllInquiries(localList);
          dispatchInquiryUpdated(serverInq.id, serverInq.vendorId);
        }
      }
    } catch {
      // Offline fallback
    }
    return inquiryApi.getInquiryByConversation(conversationId);
  },

  recordBuyerMessage(params: {
    conversationId: string;
    businessId: string;
    vendorName: string;
    buyerName: string;
    buyerEmail?: string;
    text: string;
  }): SharedVendorInquiry {
    const list = readAllInquiries();
    const existingIndex = list.findIndex(
      (inq) => inq.conversationId === params.conversationId,
    );
    const now = new Date().toISOString();
    const newMsg: InquiryMessage = {
      id: `inq-msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      author: "buyer",
      body: params.text,
      createdAt: now,
    };

    let updated: SharedVendorInquiry;

    if (existingIndex >= 0) {
      const current = list[existingIndex];
      updated = {
        ...current,
        body: params.text,
        updatedAt: now,
        unread: true,
        status: current.quote ? "Quoted" : "Awaiting quote",
        messages: [...(current.messages || []), newMsg],
      };
      list[existingIndex] = updated;
    } else {
      updated = {
        id: `inq-${Date.now()}`,
        conversationId: params.conversationId,
        businessId: params.businessId,
        vendorName: params.vendorName,
        buyerName: params.buyerName || "Campus Student",
        buyerEmail: params.buyerEmail,
        body: params.text,
        status: "Awaiting quote",
        createdAt: now,
        updatedAt: now,
        unread: true,
        messages: [newMsg],
      };
      list.unshift(updated);
    }

    writeAllInquiries(list);
    dispatchInquiryUpdated(updated.id, updated.businessId);

    // Sync with backend asynchronously
    apiClient<any>("/inquiries/message", {
      method: "POST",
      body: JSON.stringify({
        conversationId: params.conversationId,
        businessId: params.businessId,
        vendorName: params.vendorName,
        buyerName: params.buyerName || "Campus Student",
        buyerEmail: params.buyerEmail,
        text: params.text,
      }),
    })
      .then((serverInq) => {
        if (serverInq) {
          const freshList = readAllInquiries();
          if (mergeServerInquiry(serverInq, freshList)) {
            writeAllInquiries(freshList);
            dispatchInquiryUpdated(serverInq.id, serverInq.vendorId);
          }
        }
      })
      .catch((err) => {
        console.warn("Backend inquiry sync notice:", err);
      });

    return updated;
  },

  recordVendorReply(
    inquiryId: string,
    text: string,
  ): SharedVendorInquiry | null {
    const list = readAllInquiries();
    const index = list.findIndex(
      (inq) => inq.id === inquiryId || inq.conversationId === inquiryId,
    );
    if (index === -1) return null;

    const now = new Date().toISOString();
    const newMsg: InquiryMessage = {
      id: `inq-msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      author: "vendor",
      body: text,
      createdAt: now,
    };

    const updated: SharedVendorInquiry = {
      ...list[index],
      updatedAt: now,
      unread: false,
      status: list[index].quote ? "Quoted" : "Answered",
      messages: [...(list[index].messages || []), newMsg],
    };

    list[index] = updated;
    writeAllInquiries(list);
    dispatchInquiryUpdated(updated.id, updated.businessId);

    // Send reply to backend
    apiClient<any>(`/inquiries/${encodeURIComponent(updated.id)}/reply`, {
      method: "POST",
      body: JSON.stringify({ text }),
    })
      .then((serverInq) => {
        if (serverInq) {
          const freshList = readAllInquiries();
          if (mergeServerInquiry(serverInq, freshList)) {
            writeAllInquiries(freshList);
            dispatchInquiryUpdated(serverInq.id, serverInq.vendorId);
          }
        }
      })
      .catch((err) => {
        console.warn("Backend reply sync notice:", err);
      });

    return updated;
  },

  recordVendorQuote(
    inquiryId: string,
    quote: {
      item: string;
      quantity: number;
      priceMinor: number;
      expiresAt: string;
    },
  ): SharedVendorInquiry | null {
    const list = readAllInquiries();
    const index = list.findIndex(
      (inq) => inq.id === inquiryId || inq.conversationId === inquiryId,
    );
    if (index === -1) return null;

    const now = new Date().toISOString();
    const isRevision = Boolean(list[index].quote && list[index].quote?.status !== "approved");
    const quoteMsg: InquiryMessage = {
      id: `inq-msg-quote-${Date.now()}`,
      author: "vendor",
      body: isRevision
        ? `Updated quote: ${quote.quantity}x ${quote.item} at ₦${(quote.priceMinor / 100).toLocaleString()}. Click "Approve & Add to cart" to accept.`
        : `I have prepared a quote for ${quote.quantity}x ${quote.item} at ₦${(quote.priceMinor / 100).toLocaleString()}. Click "Approve & Add to cart" to accept.`,
      createdAt: now,
    };

    const updated: SharedVendorInquiry = {
      ...list[index],
      updatedAt: now,
      unread: false,
      status: "Quoted",
      quote: {
        ...quote,
        status: "pending",
      },
      messages: [...(list[index].messages || []), quoteMsg],
    };

    list[index] = updated;
    writeAllInquiries(list);
    dispatchInquiryUpdated(updated.id, updated.businessId);

    // Send structured quote to backend
    apiClient<any>(`/inquiries/${encodeURIComponent(updated.id)}/quote`, {
      method: "POST",
      body: JSON.stringify(quote),
    })
      .then((serverInq) => {
        if (serverInq) {
          const freshList = readAllInquiries();
          if (mergeServerInquiry(serverInq, freshList)) {
            writeAllInquiries(freshList);
            dispatchInquiryUpdated(serverInq.id, serverInq.vendorId);
          }
        }
      })
      .catch((err) => {
        console.warn("Backend quote sync notice:", err);
      });

    return updated;
  },

  markQuoteApproved(inquiryId: string): void {
    const list = readAllInquiries();
    const index = list.findIndex(
      (inq) => inq.id === inquiryId || inq.conversationId === inquiryId,
    );
    if (index === -1) return;

    if (list[index].quote) {
      list[index] = {
        ...list[index],
        quote: {
          ...list[index].quote!,
          status: "approved",
        },
      };
      writeAllInquiries(list);
      dispatchInquiryUpdated(list[index].id, list[index].businessId);

      // Notify backend
      apiClient<any>(`/inquiries/${encodeURIComponent(list[index].id)}/approve-quote`, {
        method: "POST",
      }).catch((err) => {
        console.warn("Backend quote approval sync notice:", err);
      });
    }
  },
};
