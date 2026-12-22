import { describe, expect, it, vi } from "vitest";
import { BadRequestException, ConflictException, ForbiddenException } from "@nestjs/common";
import { InquiryService } from "../src/modules/inquiries/inquiry.service";
import { VendorInquiry } from "../src/modules/inquiries/entities/vendor-inquiry.entity";
import { Vendor } from "../src/modules/vendors/entities/vendor.entity";
import { AuditLog } from "../src/modules/admin/entities/audit-log.entity";

const VENDOR = { id: "11111111-1111-4111-8111-111111111111", ownerId: "owner", name: "Mama Iya", slug: "mama-iya" };

function setup(inquiry: any, member: any = null) {
  const em: any = {
    findOne: vi.fn(async (entity: unknown) => {
      if (entity === VendorInquiry) return inquiry;
      if (entity === Vendor) return VENDOR;
      if ((entity as any)?.name === "VendorMember") return member;
      return { fullName: "Zainab" };
    }),
    create: vi.fn((_e: unknown, v: unknown) => v),
    save: vi.fn(async (_e: unknown, v: any) => ({ id: inquiry?.id ?? "inq-1", ...v })),
    update: vi.fn(),
  };
  const inquiryRepo: any = {
    manager: { transaction: vi.fn(async (cb: any) => cb(em)), ...em },
    findOne: vi.fn().mockResolvedValue({ id: "inq-1", vendorId: VENDOR.id, quote: null, createdAt: new Date(), updatedAt: new Date() }),
    find: vi.fn().mockResolvedValue([]),
  };
  const messageRepo: any = { find: vi.fn().mockResolvedValue([]) };
  return { em, service: new InquiryService(inquiryRepo, messageRepo) };
}

const future = () => new Date(Date.now() + 3600_000).toISOString();

describe("InquiryService", () => {
  it("takes buyerId from the caller and resolves the vendor exactly", async () => {
    const { em, service } = setup(null);
    await service.recordBuyerMessage("buyer-1", { conversationId: "c1", businessId: "mama-iya", text: " hi " });
    expect(em.save).toHaveBeenCalledWith(VendorInquiry, expect.objectContaining({ buyerId: "buyer-1", vendorId: VENDOR.id, buyerName: "Zainab" }));
    expect(em.findOne).toHaveBeenCalledWith(Vendor, { where: { slug: "mama-iya" } });
  });

  it("refuses to append to another buyer's conversation", async () => {
    const { service } = setup({ id: "inq-1", buyerId: "someone-else", conversationId: "c1" });
    await expect(service.recordBuyerMessage("buyer-1", { conversationId: "c1", businessId: "mama-iya", text: "x" })).rejects.toThrow(ConflictException);
  });

  it("only vendor members may reply, and quoting needs MANAGER", async () => {
    const inquiry = { id: "inq-1", vendorId: VENDOR.id, buyerId: "b", quote: null };
    await expect(setup(inquiry).service.recordVendorReply("inq-1", "hello", { id: "stranger" })).rejects.toThrow(ForbiddenException);
    await expect(setup(inquiry, { role: "STAFF" }).service.recordVendorReply("inq-1", "hello", { id: "staff" })).resolves.toBeDefined();
    await expect(
      setup(inquiry, { role: "STAFF" }).service.recordVendorQuote("inq-1", { item: "Jollof", quantity: 1, priceMinor: 250000, expiresAt: future() }, { id: "staff" }),
    ).rejects.toThrow(ForbiddenException);
  });

  it("stores integer kobo + expiry and audits the quote", async () => {
    const { em, service } = setup({ id: "inq-1", vendorId: VENDOR.id, buyerId: "b", quote: null });
    await service.recordVendorQuote("inq-1", { item: "Jollof", quantity: 2, priceMinor: 250000, expiresAt: future() }, { id: "owner" });
    expect(em.update).toHaveBeenCalledWith(VendorInquiry, { id: "inq-1" }, expect.objectContaining({ quotePriceKobo: 250000, quoteCurrency: "NGN" }));
    expect(em.save).toHaveBeenCalledWith(AuditLog, expect.objectContaining({ action: "INQUIRY_QUOTE_SENT" }));
    await expect(
      service.recordVendorQuote("inq-1", { item: "x", quantity: 1, priceMinor: 1, expiresAt: new Date(Date.now() - 1).toISOString() }, { id: "owner" }),
    ).rejects.toThrow(BadRequestException);
  });

  it("only the buyer approves, and never an expired quote", async () => {
    const quoted = (expires: Date) => ({
      id: "inq-1", vendorId: VENDOR.id, buyerId: "buyer-1", quote: { item: "Jollof", quantity: 1, status: "pending" }, quotePriceKobo: 1000, quoteExpiresAt: expires,
    });
    await expect(setup(quoted(new Date(Date.now() + 60_000))).service.approveQuote("inq-1", "other")).rejects.toThrow(ForbiddenException);
    await expect(setup(quoted(new Date(Date.now() - 60_000))).service.approveQuote("inq-1", "buyer-1")).rejects.toThrow(ConflictException);
    const ok = setup(quoted(new Date(Date.now() + 60_000)));
    await ok.service.approveQuote("inq-1", "buyer-1");
    expect(ok.em.update).toHaveBeenCalledWith(VendorInquiry, { id: "inq-1" }, expect.objectContaining({ status: "Approved" }));
  });

  it("returns null (not 404) when the conversation has not started yet", async () => {
    const { service } = setup(null);
    (service as any).inquiryRepo.findOne.mockResolvedValueOnce(null);
    await expect(service.getInquiryByConversation("c-new", { id: "buyer-1" })).resolves.toBeNull();
  });

  it("does not reveal another buyer's conversation", async () => {
    const { service } = setup(null);
    (service as any).inquiryRepo.findOne.mockResolvedValueOnce({ id: "inq-1", buyerId: "someone", vendorId: VENDOR.id, vendor: VENDOR });
    await expect(service.getInquiryByConversation("c1", { id: "buyer-1" })).rejects.toThrow(ForbiddenException);
  });
});
