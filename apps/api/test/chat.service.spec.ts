import { describe, it, expect, vi, beforeEach } from "vitest";
import { BadRequestException, ConflictException, ForbiddenException } from "@nestjs/common";
import { ChatService } from "../src/modules/chat/chat.service";
import { OrderStatus } from "../src/modules/orders/entities/order.entity";
import { AssignmentStatus } from "../src/modules/dispatch/entities/runner-assignment.entity";

const BUYER = "0b5c2f1e-1d2c-4f7a-9a52-7c1f0e2d3b4a";

describe("ChatService (Order-Scoped Messaging)", () => {
  let chatService: ChatService;
  let chatRepo: any;
  let orderRepo: any;
  let assignmentRepo: any;
  let storage: any;

  const order = (overrides: any = {}) => ({
    id: "order-1",
    buyerId: BUYER,
    status: OrderStatus.IN_TRANSIT,
    updatedAt: new Date(),
    vendor: { id: "vendor-1", ownerId: "vendor-owner" },
    ...overrides,
  });

  beforeEach(() => {
    chatRepo = {
      findOne: vi.fn().mockResolvedValue(null),
      find: vi.fn().mockResolvedValue([]),
      save: vi.fn(async (m: any) => ({ id: "msg-1", createdAt: new Date(), ...m })),
      create: vi.fn((dto: any) => dto),
      manager: { find: vi.fn().mockResolvedValue([{ accountId: "vendor-staff" }]) },
    };
    orderRepo = { findOne: vi.fn().mockResolvedValue(order()) };
    assignmentRepo = { findOne: vi.fn().mockResolvedValue(null) };
    storage = { getPresignedDownloadUrl: vi.fn().mockResolvedValue("https://signed.example/get") };
    chatService = new ChatService(chatRepo, orderRepo, assignmentRepo, storage);
  });

  it("lets the buyer send and returns an explicit view (no account fields)", async () => {
    const result = await chatService.sendMessage(BUYER, "order-1", "  Please knock twice  ");
    expect(result).toMatchObject({ id: "msg-1", senderRole: "buyer", messageText: "Please knock twice" });
    expect(Object.keys(result.sender)).toEqual(["id", "fullName"]);
  });

  it("lets vendor staff members participate", async () => {
    await expect(chatService.sendMessage("vendor-staff", "order-1", "Packing now")).resolves.toMatchObject({ senderRole: "vendor" });
  });

  it("rejects outsiders", async () => {
    await expect(chatService.sendMessage("intruder", "order-1", "Hacked")).rejects.toThrow(ForbiddenException);
  });

  it("lets the assigned runner send and read", async () => {
    assignmentRepo.findOne.mockResolvedValue({ status: AssignmentStatus.ACCEPTED, runner: { accountId: "runner-uuid" } });
    chatRepo.find.mockResolvedValue([
      { id: "m1", orderId: "order-1", senderId: "runner-uuid", messageText: "At the gate", isRead: false, createdAt: new Date(), sender: { fullName: "Sule" } },
    ]);
    const sent = await chatService.sendMessage("runner-uuid", "order-1", "At the gate");
    expect(sent.senderRole).toBe("runner");
    const messages = await chatService.getMessages("runner-uuid", "order-1");
    expect(messages).toEqual([expect.objectContaining({ messageText: "At the gate", senderRole: "runner", sender: { id: "runner-uuid", fullName: "Sule" } })]);
  });

  it("accepts only the sender's own CHAT_ATTACHMENT upload keys and signs them on read", async () => {
    await expect(chatService.sendMessage(BUYER, "order-1", "pic", "https://evil.example/a.jpg")).rejects.toThrow(BadRequestException);
    const key = `CHAT_ATTACHMENT/${BUYER}/0b5c2f1e-1d2c-4f7a-9a52-7c1f0e2d3b4a.jpg`;
    const sent = await chatService.sendMessage(BUYER, "order-1", "pic", key);
    expect(sent.attachmentKey).toBe(key);
    expect(sent.attachmentUrl).toBe("https://signed.example/get");
  });

  it("becomes read-only 24h after the order is final", async () => {
    orderRepo.findOne.mockResolvedValue(order({ status: OrderStatus.DELIVERED, updatedAt: new Date(Date.now() - 25 * 3600_000) }));
    await expect(chatService.sendMessage(BUYER, "order-1", "late")).rejects.toThrow(ConflictException);
    await expect(chatService.getMessages(BUYER, "order-1")).resolves.toEqual([]);

    orderRepo.findOne.mockResolvedValue(order({ status: OrderStatus.DELIVERED, updatedAt: new Date(Date.now() - 3600_000) }));
    await expect(chatService.sendMessage(BUYER, "order-1", "thanks")).resolves.toBeDefined();
  });

  it("emits the saved message DTO to the order room over the socket", async () => {
    const gateway = { emitToOrder: vi.fn() };
    const svc = new ChatService(chatRepo, orderRepo, assignmentRepo, storage, gateway as any);
    const sent = await svc.sendMessage(BUYER, "order-1", "On my way down");
    expect(gateway.emitToOrder).toHaveBeenCalledWith("order-1", "chat:message", sent);
  });

  it("does not emit when the send is rejected", async () => {
    const gateway = { emitToOrder: vi.fn() };
    const svc = new ChatService(chatRepo, orderRepo, assignmentRepo, storage, gateway as any);
    await expect(svc.sendMessage("intruder", "order-1", "x")).rejects.toThrow(ForbiddenException);
    expect(gateway.emitToOrder).not.toHaveBeenCalled();
  });
});
