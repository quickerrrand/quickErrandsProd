import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { VendorInquiry, InquiryMessage, InquiryQuote } from "./entities/vendor-inquiry.entity";
import { RecordInquiryMessageDto, VendorQuoteDto } from "./dto/inquiry.dto";

function isValidUuid(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

@Injectable()
export class InquiryService {
  constructor(
    @InjectRepository(VendorInquiry)
    private readonly inquiryRepo: Repository<VendorInquiry>,
  ) {}

  async listInquiriesByVendor(vendorKey: string): Promise<VendorInquiry[]> {
    const cleanKey = (vendorKey || "").trim().toLowerCase();
    if (!cleanKey) return [];

    // Extract core identifier (e.g. "wellcare" from "wellcare-campus-pharmacy" or "wellcare-pharmacy")
    const coreKey = cleanKey
      .replace(/-campus-pharmacy$/i, "")
      .replace(/-pharmacy$/i, "")
      .replace(/-provisions$/i, "")
      .replace(/-fresh-mart$/i, "")
      .replace(/-kitchen$/i, "")
      .replace(/-delicacies$/i, "");

    const all = await this.inquiryRepo.find({
      order: { updatedAt: "DESC" },
    });

    return all.filter((inq) => {
      const stored = (inq.vendorId || "").toLowerCase();
      if (stored === cleanKey) return true;
      if (coreKey && (stored.includes(coreKey) || coreKey.includes(stored))) return true;
      if (cleanKey.includes(stored) || stored.includes(cleanKey)) return true;
      return false;
    });
  }

  async getInquiryByConversation(conversationId: string): Promise<VendorInquiry | null> {
    return this.inquiryRepo.findOne({
      where: { conversationId },
    });
  }

  private async findInquiry(idOrConversation: string): Promise<VendorInquiry | null> {
    if (!idOrConversation) return null;
    if (isValidUuid(idOrConversation)) {
      const byId = await this.inquiryRepo.findOne({ where: { id: idOrConversation } });
      if (byId) return byId;
    }
    return this.inquiryRepo.findOne({ where: { conversationId: idOrConversation } });
  }

  async getInquiryById(id: string): Promise<VendorInquiry | null> {
    return this.findInquiry(id);
  }

  async recordBuyerMessage(
    dto: RecordInquiryMessageDto,
    buyerId?: string,
  ): Promise<VendorInquiry> {
    let inquiry = await this.inquiryRepo.findOne({
      where: { conversationId: dto.conversationId },
    });

    const now = new Date().toISOString();
    const newMsg: InquiryMessage = {
      id: `buyer-msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      author: "buyer",
      body: dto.text.trim(),
      createdAt: now,
    };

    if (!inquiry) {
      inquiry = this.inquiryRepo.create({
        conversationId: dto.conversationId,
        vendorId: dto.businessId,
        vendorName: dto.vendorName,
        buyerId: buyerId || undefined,
        buyerName: dto.buyerName || "Campus Student",
        buyerEmail: dto.buyerEmail,
        body: dto.text.trim(),
        status: "Awaiting quote",
        messages: [newMsg],
        unread: true,
      });
    } else {
      inquiry.messages = [...(inquiry.messages || []), newMsg];
      inquiry.unread = true;
      inquiry.body = dto.text.trim();
      if (!inquiry.quote) {
        inquiry.status = "Awaiting quote";
      }
    }

    return this.inquiryRepo.save(inquiry);
  }

  async recordVendorReply(
    inquiryId: string,
    text: string,
  ): Promise<VendorInquiry> {
    const inquiry = await this.findInquiry(inquiryId);
    if (!inquiry) {
      throw new NotFoundException(`Inquiry ${inquiryId} not found`);
    }

    const now = new Date().toISOString();
    const newMsg: InquiryMessage = {
      id: `vendor-reply-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      author: "vendor",
      body: text.trim(),
      createdAt: now,
    };

    inquiry.messages = [...(inquiry.messages || []), newMsg];
    inquiry.status = inquiry.quote ? "Quoted" : "Answered";
    inquiry.unread = false;

    return this.inquiryRepo.save(inquiry);
  }

  async recordVendorQuote(
    inquiryId: string,
    dto: VendorQuoteDto,
  ): Promise<VendorInquiry> {
    const inquiry = await this.findInquiry(inquiryId);
    if (!inquiry) {
      throw new NotFoundException(`Inquiry ${inquiryId} not found`);
    }

    const now = new Date().toISOString();
    const quote: InquiryQuote = {
      item: dto.item,
      quantity: dto.quantity,
      priceMinor: dto.priceMinor,
      expiresAt: dto.expiresAt,
      status: "pending",
    };

    const quoteMsg: InquiryMessage = {
      id: `vendor-quote-${Date.now()}`,
      author: "vendor",
      body: `Structured quote: ${dto.quantity} × ${dto.item} (₦${(dto.priceMinor / 100).toLocaleString()}) · Valid for ${dto.expiresAt}`,
      createdAt: now,
    };

    inquiry.quote = quote;
    inquiry.status = "Quoted";
    inquiry.unread = false;
    inquiry.messages = [...(inquiry.messages || []), quoteMsg];

    return this.inquiryRepo.save(inquiry);
  }

  async approveQuote(inquiryId: string): Promise<VendorInquiry> {
    const inquiry = await this.findInquiry(inquiryId);
    if (!inquiry) {
      throw new NotFoundException(`Inquiry ${inquiryId} not found`);
    }

    if (inquiry.quote) {
      inquiry.quote.status = "approved";
    }

    const now = new Date().toISOString();
    const systemMsg: InquiryMessage = {
      id: `sys-quote-approved-${Date.now()}`,
      author: "buyer",
      body: `Quote approved: ${inquiry.quote?.item || "Custom order"} added to cart.`,
      createdAt: now,
    };

    inquiry.messages = [...(inquiry.messages || []), systemMsg];
    return this.inquiryRepo.save(inquiry);
  }
}
