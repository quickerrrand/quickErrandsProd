import { describe, expect, it, vi } from "vitest";
import { ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { SupportService } from "../src/modules/support/support.service";
import { SupportTicketStatus } from "../src/modules/support/entities/support-ticket.entity";

describe("SupportService", () => {
  it("does not expose a ticket to a different creator", async () => {
    const ticketRepo = { findOne: vi.fn().mockResolvedValue({ id: "ticket-1", creatorId: "buyer-1" }) };
    const service = new SupportService(ticketRepo as any, {} as any, {} as any);

    await expect(service.getForCreator("ticket-1", "buyer-2")).rejects.toThrow(ForbiddenException);
  });

  const staffSetup = (ticket: any) => {
    const em: any = {
      findOne: vi.fn().mockResolvedValue(ticket),
      save: vi.fn(async (_e: unknown, v: unknown) => v),
      create: vi.fn((_e: unknown, v: unknown) => v),
    };
    const ticketRepo = { manager: { transaction: vi.fn(async (cb: any) => cb(em)) } };
    const notifications = { createInAppNotification: vi.fn().mockResolvedValue({}) };
    return { em, service: new SupportService(ticketRepo as any, {} as any, notifications as any), notifications };
  };

  it("notifies the creator and audits the change in the same transaction", async () => {
    const { em, service, notifications } = staffSetup({ id: "ticket-1", creatorId: "buyer-1", status: SupportTicketStatus.OPEN });
    await service.updateByStaff("ticket-1", "admin-1", { status: SupportTicketStatus.RESOLVED, resolutionNote: "Resolved." });

    expect(notifications.createInAppNotification).toHaveBeenCalledWith("buyer-1", expect.objectContaining({ type: "SUPPORT_TICKET" }), em);
    expect(em.save).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: "SUPPORT_TICKET_RESOLVED", actorId: "admin-1" }));
  });

  it("treats CLOSED as terminal but allows reopening a RESOLVED ticket", async () => {
    const closed = staffSetup({ id: "t", creatorId: "b", status: SupportTicketStatus.CLOSED });
    await expect(closed.service.updateByStaff("t", "a", { status: SupportTicketStatus.OPEN })).rejects.toThrow(ConflictException);

    const resolved = staffSetup({ id: "t", creatorId: "b", status: SupportTicketStatus.RESOLVED });
    await expect(resolved.service.updateByStaff("t", "a", { status: SupportTicketStatus.OPEN })).resolves.toMatchObject({ status: SupportTicketStatus.OPEN });
  });

  it("lets the order's vendor owner file a ticket about it", async () => {
    const ticketRepo = { create: vi.fn((v) => v), save: vi.fn(async (v) => v) };
    const orderRepo = {
      findOne: vi.fn().mockResolvedValue({ id: "o", buyerId: "buyer", vendor: { id: "v", ownerId: "owner" } }),
      manager: { findOne: vi.fn().mockResolvedValue(null) },
    };
    const service = new SupportService(ticketRepo as any, orderRepo as any, {} as any);
    await expect(service.createTicket("owner", { category: "ORDER", subject: "s", description: "d", orderId: "o" })).resolves.toBeDefined();
    await expect(service.createTicket("stranger", { category: "ORDER", subject: "s", description: "d", orderId: "o" })).rejects.toThrow(NotFoundException);
  });

  it("rejects an order reference that does not belong to the ticket creator", async () => {
    const ticketRepo = { create: vi.fn(), save: vi.fn() };
    const orderRepo = { findOne: vi.fn().mockResolvedValue(null) };
    const service = new SupportService(ticketRepo as any, orderRepo as any, {} as any);

    await expect(service.createTicket("buyer-1", {
      category: "ORDER", subject: "Missing item", description: "Please help", orderId: "00000000-0000-0000-0000-000000000001",
    })).rejects.toThrow(NotFoundException);
  });
});
