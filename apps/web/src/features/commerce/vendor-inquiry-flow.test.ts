import { describe, it, expect, beforeEach } from "vitest";
import { inquiryApi } from "@/lib/api/inquiry.api";
import { buyerDemoReducer } from "@/lib/buyer/reducer";
import { initialBuyerDemoState } from "@/lib/buyer/fixtures";
import type { Conversation, Quote } from "@/lib/buyer/types";

describe("Vendor Inquiry & Structured Quote Flow (Ask Store / Ask Kitchen)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("records buyer inquiry message and makes it available to the vendor workspace", () => {
    const inquiry = inquiryApi.recordBuyerMessage({
      conversationId: "inquiry-mama-t",
      businessId: "mama-t",
      vendorName: "MamaT Kitchen",
      buyerName: "Farouk Aliyu",
      buyerEmail: "farouk@abu.edu.ng",
      text: "Do you have fresh goat meat peppersoup available today?",
    });

    expect(inquiry.id).toBeDefined();
    expect(inquiry.businessId).toBe("mama-t");
    expect(inquiry.status).toBe("Awaiting quote");
    expect(inquiry.messages).toHaveLength(1);
    expect(inquiry.messages[0].body).toBe(
      "Do you have fresh goat meat peppersoup available today?",
    );
    expect(inquiry.messages[0].author).toBe("buyer");

    // Check retrieval for the vendor's workspace
    const vendorInquiries = inquiryApi.getInquiries("mama-t");
    expect(vendorInquiries).toHaveLength(1);
    expect(vendorInquiries[0].buyerName).toBe("Farouk Aliyu");
  });

  it("allows vendor to reply to inquiry and sends message back to buyer", () => {
    const inq = inquiryApi.recordBuyerMessage({
      conversationId: "inquiry-campus-store",
      businessId: "campus-store",
      vendorName: "Campus Supermarket",
      buyerName: "Amina Bello",
      text: "Do you have Milo 500g tin in stock?",
    });

    const updated = inquiryApi.recordVendorReply(
      inq.id,
      "Yes Amina, we just received a new carton of Milo 500g.",
    );

    expect(updated).not.toBeNull();
    expect(updated!.messages).toHaveLength(2);
    expect(updated!.messages[1].author).toBe("vendor");
    expect(updated!.messages[1].body).toContain("new carton of Milo 500g");
    expect(updated!.status).toBe("Answered");
  });

  it("allows vendor to issue a structured quote with integer minor units", () => {
    const inq = inquiryApi.recordBuyerMessage({
      conversationId: "inquiry-special-kitchen",
      businessId: "special-kitchen",
      vendorName: "Special Kitchen",
      buyerName: "Ibrahim Musa",
      text: "Can I get 2 portions of Jollof rice with fried fish?",
    });

    const quoted = inquiryApi.recordVendorQuote(inq.id, {
      item: "Jollof Rice with Fried Fish",
      quantity: 2,
      priceMinor: 450000, // ₦4,500.00
      expiresAt: "30 minutes",
    });

    expect(quoted).not.toBeNull();
    expect(quoted!.status).toBe("Quoted");
    expect(quoted!.quote).toBeDefined();
    expect(quoted!.quote!.item).toBe("Jollof Rice with Fried Fish");
    expect(quoted!.quote!.quantity).toBe(2);
    expect(quoted!.quote!.priceMinor).toBe(450000);
    expect(quoted!.quote!.status).toBe("pending");
  });

  it("adds quoted item directly to cart and marks quote approved when buyer accepts", () => {
    const initialConversation: Conversation = {
      id: "inquiry-special-kitchen",
      type: "vendor",
      title: "Special Kitchen",
      subtitle: "Menu & dish inquiry",
      unread: false,
      messages: [],
      quote: {
        id: "quote-101",
        itemName: "Jollof Rice with Fried Fish",
        vendorId: "special-kitchen",
        vendorName: "Special Kitchen",
        quantity: 2,
        unitPriceMinor: 450000,
        image: "/images/food-placeholder.png",
        expiresAt: "30 minutes",
        status: "pending",
      },
    };

    const stateWithConversation = {
      ...initialBuyerDemoState,
      cart: [],
      conversations: [initialConversation],
    };

    // Buyer accepts quote
    const nextState = buyerDemoReducer(stateWithConversation, {
      type: "APPROVE_QUOTE",
      conversationId: "inquiry-special-kitchen",
      cartItem: {
        id: "quote-item-101",
        productId: "quote-101",
        vendorId: "special-kitchen",
        vendorName: "Special Kitchen",
        name: "Jollof Rice with Fried Fish",
        image: "/images/food-placeholder.png",
        unitPriceMinor: 450000,
        quantity: 2,
        options: ["Vendor quote"],
      },
    });

    // Cart contains the quoted item
    expect(nextState.cart).toHaveLength(1);
    expect(nextState.cart[0].name).toBe("Jollof Rice with Fried Fish");
    expect(nextState.cart[0].unitPriceMinor).toBe(450000);
    expect(nextState.cart[0].quantity).toBe(2);
    expect(nextState.cart[0].options).toContain("Vendor quote");

    // Conversation quote status is approved
    const updatedConversation = nextState.conversations.find(
      (c) => c.id === "inquiry-special-kitchen",
    );
    expect(updatedConversation?.quote?.status).toBe("approved");
  });
});
