import { describe, expect, it, vi } from "vitest";
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { SupportService } from "../src/modules/support/support.service";
import { SupportTicketStatus } from "../src/modules/support/entities/support-ticket.entity";

describe("SupportService", () => {
  it("does not expose a ticket to a different creator", async () => {
    const ticketRepo = { findOne: vi.fn().mockResolvedValue({ id: "ticket-1", creatorId: "buyer-1" }) };
    const service = new SupportService(ticketRepo as any, {} as any, {} as any);

    await expect(service.getForCreator("ticket-1", "buyer-2")).rejects.toThrow(ForbiddenException);
  });

  it("notifies the creator when authorized staff updates a ticket", async () => {
    const ticket = { id: "ticket-1", creatorId: "buyer-1", status: SupportTicketStatus.OPEN };
    const ticketRepo = {
      findOne: vi.fn().mockResolvedValue(ticket),
      save: vi.fn().mockImplementation(async (value) => value),
    };
    const notifications = { createInAppNotification: vi.fn().mockResolvedValue({}) };
    const service = new SupportService(ticketRepo as any, {} as any, notifications as any);

    await service.updateByStaff("ticket-1", "admin-1", { status: SupportTicketStatus.RESOLVED, resolutionNote: "Resolved." });

    expect(notifications.createInAppNotification).toHaveBeenCalledWith("buyer-1", expect.objectContaining({ type: "SUPPORT_TICKET" }));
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
