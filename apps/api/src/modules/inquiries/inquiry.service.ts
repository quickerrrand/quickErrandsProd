import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { EntityManager, Repository } from "typeorm";
import { VendorInquiry } from "./entities/vendor-inquiry.entity";
import { VendorInquiryMessage } from "./entities/vendor-inquiry-message.entity";
import { RecordInquiryMessageDto, VendorQuoteDto } from "./dto/inquiry.dto";
import { Vendor } from "../vendors/entities/vendor.entity";
import { Account } from "../auth/entities/account.entity";
import { AuditLog } from "../admin/entities/audit-log.entity";
import { AccountRoleType } from "../auth/entities/account-role.entity";
import { VENDOR_ROLE_RANK, VendorMemberRole, resolveVendorRole } from "../../common/vendor-membership/vendor-membership";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_QUOTE_VALIDITY_MS = 7 * 24 * 60 * 60 * 1000;

export interface Actor {
  id: string;
  roles?: string[];
}

export interface InquiryView {
  id: string;
  conversationId: string;
  vendorId: string;
  vendorName: string;
  buyerName: string;
  body: string;
  status: string;
  unread: boolean;
  quote: { item: string; quantity: number; priceMinor: number; currency: string; expiresAt: string; status: string } | null;
  messages: Array<{ id: string; author: "buyer" | "vendor" | "system"; body: string; createdAt: string }>;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class InquiryService {
  constructor(
    @InjectRepository(VendorInquiry)
    private readonly inquiryRepo: Repository<VendorInquiry>,
    @InjectRepository(VendorInquiryMessage)
    private readonly messageRepo: Repository<VendorInquiryMessage>,
  ) {}

  /** Buyer posts a message; creates the inquiry on first message. buyerId always comes from the JWT. */
  async recordBuyerMessage(buyerId: string, dto: RecordInquiryMessageDto): Promise<InquiryView> {
    const text = dto.text.trim();
    const id = await this.inquiryRepo.manager.transaction(async (em) => {
      let inquiry = await em.findOne(VendorInquiry, {
        where: { conversationId: dto.conversationId },
        lock: { mode: "pessimistic_write" },
      });
      if (inquiry && inquiry.buyerId !== buyerId) {
        throw new ConflictException("This conversation id is already in use");
      }
      if (!inquiry) {
        const vendor = await this.findVendorByKey(em, dto.businessId);
        const buyer = await em.findOne(Account, { where: { id: buyerId } });
        inquiry = em.create(VendorInquiry, {
          conversationId: dto.conversationId,
          vendorId: vendor.id,
          vendorName: vendor.name,
          buyerId,
          buyerName: buyer?.fullName ?? "Campus Student",
          body: text,
          status: "Awaiting quote",
          unread: true,
        });
      } else {
        inquiry.body = text;
        inquiry.unread = true;
        if (!inquiry.quote) inquiry.status = "Awaiting quote";
      }
      const saved = await em.save(VendorInquiry, inquiry);
      await em.save(VendorInquiryMessage, em.create(VendorInquiryMessage, {
        inquiryId: saved.id,
        authorRole: "buyer",
        authorId: buyerId,
        body: text,
      }));
      return saved.id;
    });
    return this.view(id);
  }

  async listInquiriesByVendor(vendorKey: string, actor: Actor): Promise<InquiryView[]> {
    const vendor = await this.findVendorByKey(this.inquiryRepo.manager, vendorKey);
    await this.assertVendorRole(this.inquiryRepo.manager, vendor, actor, "STAFF");
    const inquiries = await this.inquiryRepo.find({ where: { vendorId: vendor.id }, order: { updatedAt: "DESC" }, take: 200 });
    return Promise.all(inquiries.map((inq) => this.view(inq.id, inq)));
  }

  /** null when the buyer has not started this conversation yet (not an error for the chat screen). */
  async getInquiryByConversation(conversationId: string, actor: Actor): Promise<InquiryView | null> {
    const inquiry = await this.inquiryRepo.findOne({ where: { conversationId }, relations: ["vendor"] });
    if (!inquiry) return null;
    if (inquiry.buyerId !== actor.id) {
      await this.assertVendorRole(this.inquiryRepo.manager, inquiry.vendor as Vendor, actor, "STAFF");
    }
    return this.view(inquiry.id, inquiry);
  }

  async recordVendorReply(inquiryId: string, text: string, actor: Actor): Promise<InquiryView> {
    await this.inquiryRepo.manager.transaction(async (em) => {
      const inquiry = await this.lockInquiry(em, inquiryId);
      await this.assertVendorRole(em, inquiry.vendor as Vendor, actor, "STAFF");
      await em.save(VendorInquiryMessage, em.create(VendorInquiryMessage, {
        inquiryId,
        authorRole: "vendor",
        authorId: actor.id,
        body: text.trim(),
      }));
      await em.update(VendorInquiry, { id: inquiryId }, {
        status: inquiry.quote ? inquiry.status : "Answered",
        unread: false,
      });
    });
    return this.view(inquiryId);
  }

  async recordVendorQuote(inquiryId: string, dto: VendorQuoteDto, actor: Actor, meta: { ip?: string; userAgent?: string } = {}): Promise<InquiryView> {
    const expiresAt = new Date(dto.expiresAt);
    const now = Date.now();
    if (!(expiresAt.getTime() > now) || expiresAt.getTime() - now > MAX_QUOTE_VALIDITY_MS) {
      throw new BadRequestException("expiresAt must be in the future and at most 7 days ahead");
    }

    await this.inquiryRepo.manager.transaction(async (em) => {
      const inquiry = await this.lockInquiry(em, inquiryId);
      await this.assertVendorRole(em, inquiry.vendor as Vendor, actor, "MANAGER");
      if (inquiry.quote?.status === "approved") {
        throw new ConflictException("An approved quote cannot be replaced");
      }
      const before = this.quoteState(inquiry);
      await em.update(VendorInquiry, { id: inquiryId }, {
        quote: { item: dto.item.trim(), quantity: dto.quantity, status: "pending" },
        quotePriceKobo: dto.priceMinor,
        quoteCurrency: "NGN",
        quoteExpiresAt: expiresAt,
        status: "Quoted",
        unread: false,
      });
      await em.save(VendorInquiryMessage, em.create(VendorInquiryMessage, {
        inquiryId,
        authorRole: "vendor",
        authorId: actor.id,
        body: `Structured quote: ${dto.quantity} × ${dto.item.trim()} (₦${(dto.priceMinor / 100).toLocaleString("en-NG")}) · valid until ${expiresAt.toISOString()}`,
      }));
      await em.save(AuditLog, em.create(AuditLog, {
        actorId: actor.id,
        actorRole: "VENDOR",
        action: "INQUIRY_QUOTE_SENT",
        resourceType: "VENDOR_INQUIRY",
        resourceId: inquiryId,
        beforeState: before,
        afterState: { item: dto.item.trim(), quantity: dto.quantity, priceKobo: dto.priceMinor, currency: "NGN", expiresAt },
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      }));
    });
    return this.view(inquiryId);
  }

  async approveQuote(inquiryId: string, buyerId: string): Promise<InquiryView> {
    await this.inquiryRepo.manager.transaction(async (em) => {
      const inquiry = await this.lockInquiry(em, inquiryId);
      if (inquiry.buyerId !== buyerId) throw new ForbiddenException("Only the buyer can approve this quote");
      if (!inquiry.quote || inquiry.quotePriceKobo == null) throw new BadRequestException("There is no quote to approve");
      if (inquiry.quote.status === "approved") return; // idempotent
      if (!inquiry.quoteExpiresAt || inquiry.quoteExpiresAt.getTime() <= Date.now()) {
        throw new ConflictException("This quote has expired; ask the vendor for a new one");
      }
      await em.update(VendorInquiry, { id: inquiryId }, {
        quote: { ...inquiry.quote, status: "approved" },
        status: "Approved",
      });
      await em.save(VendorInquiryMessage, em.create(VendorInquiryMessage, {
        inquiryId,
        authorRole: "system",
        authorId: buyerId,
        body: `Quote approved: ${inquiry.quote.item}.`,
      }));
      await em.save(AuditLog, em.create(AuditLog, {
        actorId: buyerId,
        actorRole: "BUYER",
        action: "INQUIRY_QUOTE_APPROVED",
        resourceType: "VENDOR_INQUIRY",
        resourceId: inquiryId,
        beforeState: this.quoteState(inquiry),
      }));
    });
    return this.view(inquiryId);
  }

  // ---------------------------------------------------------------- helpers

  private async lockInquiry(em: EntityManager, inquiryId: string): Promise<VendorInquiry> {
    const inquiry = await em.findOne(VendorInquiry, { where: { id: inquiryId }, lock: { mode: "pessimistic_write" } });
    if (!inquiry) throw new NotFoundException("Inquiry not found");
    inquiry.vendor = (await em.findOne(Vendor, { where: { id: inquiry.vendorId } })) ?? undefined;
    if (!inquiry.vendor) throw new NotFoundException("Inquiry not found");
    return inquiry;
  }

  private async findVendorByKey(em: EntityManager, key: string): Promise<Vendor> {
    const vendor = await em.findOne(Vendor, { where: UUID_RE.test(key) ? { id: key } : { slug: key.trim().toLowerCase() } });
    if (!vendor) throw new NotFoundException("Vendor not found");
    return vendor;
  }

  private async assertVendorRole(em: EntityManager, vendor: Vendor, actor: Actor, minRole: VendorMemberRole): Promise<void> {
    if (actor.roles?.includes(AccountRoleType.SUPER_ADMIN)) return;
    const role = await resolveVendorRole(em, vendor, actor.id);
    if (!role || VENDOR_ROLE_RANK[role] < VENDOR_ROLE_RANK[minRole]) {
      throw new ForbiddenException("You do not have access to this vendor's inquiries");
    }
  }

  private quoteState(inquiry: VendorInquiry) {
    return inquiry.quote
      ? { ...inquiry.quote, priceKobo: inquiry.quotePriceKobo, expiresAt: inquiry.quoteExpiresAt }
      : null;
  }

  private async view(id: string, loaded?: VendorInquiry): Promise<InquiryView> {
    const inquiry = loaded ?? (await this.inquiryRepo.findOne({ where: { id } }));
    if (!inquiry) throw new NotFoundException("Inquiry not found");
    const messages = await this.messageRepo.find({ where: { inquiryId: id }, order: { createdAt: "ASC" }, take: 500 });
    return {
      id: inquiry.id,
      conversationId: inquiry.conversationId,
      vendorId: inquiry.vendorId,
      vendorName: inquiry.vendorName,
      buyerName: inquiry.buyerName,
      body: inquiry.body,
      status: inquiry.status,
      unread: inquiry.unread,
      quote:
        inquiry.quote && inquiry.quotePriceKobo != null && inquiry.quoteExpiresAt
          ? {
              item: inquiry.quote.item,
              quantity: inquiry.quote.quantity,
              priceMinor: inquiry.quotePriceKobo,
              currency: inquiry.quoteCurrency,
              expiresAt: inquiry.quoteExpiresAt.toISOString(),
              status: inquiry.quote.status,
            }
          : null,
      messages: messages.map((m) => ({ id: m.id, author: m.authorRole, body: m.body, createdAt: m.createdAt.toISOString() })),
      createdAt: inquiry.createdAt,
      updatedAt: inquiry.updatedAt,
    };
  }
}
