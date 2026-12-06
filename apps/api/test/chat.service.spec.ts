import { describe, it, expect, vi, beforeEach } from "vitest";
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { Repository } from "typeorm";
import { ChatService } from "../src/modules/chat/chat.service";
import { ChatMessage } from "../src/modules/chat/entities/chat-message.entity";
import { Order } from "../src/modules/orders/entities/order.entity";
import { RunnerAssignment, AssignmentStatus } from "../src/modules/dispatch/entities/runner-assignment.entity";

describe("ChatService (Order-Scoped Messaging)", () => {
  let chatService: ChatService;
  let chatRepo: Partial<Repository<ChatMessage>>;
  let orderRepo: Partial<Repository<Order>>;
  let assignmentRepo: Partial<Repository<RunnerAssignment>>;

  beforeEach(() => {
    chatRepo = {
      findOne: vi.fn(),
      find: vi.fn(),
      save: vi.fn(),
      create: vi.fn(),
    };
    orderRepo = {
      findOne: vi.fn(),
    };
    assignmentRepo = {
      findOne: vi.fn(),
    };

    chatService = new ChatService(
      chatRepo as Repository<ChatMessage>,
      orderRepo as Repository<Order>,
      assignmentRepo as Repository<RunnerAssignment>,
    );
  });

  it("should allow buyer to send message on their order", async () => {
    const mockOrder: Partial<Order> = {
      id: "order-1",
      buyerId: "buyer-uuid",
      vendor: { ownerId: "vendor-uuid" } as any,
    };
    (orderRepo.findOne as any).mockResolvedValue(mockOrder);
    (chatRepo.create as any).mockImplementation((dto: any) => ({ ...dto, id: "msg-1" }));
    (chatRepo.save as any).mockImplementation(async (m: any) => m);

    const result = await chatService.sendMessage(
      "buyer-uuid",
      "order-1",
      "Please knock twice upon arrival",
    );

    expect(result).toHaveProperty("id", "msg-1");
    expect(result.messageText).toBe("Please knock twice upon arrival");
  });

  it("should reject unauthorized outsider from messaging on order with ForbiddenException", async () => {
    const mockOrder: Partial<Order> = {
      id: "order-1",
      buyerId: "buyer-uuid",
      vendor: { ownerId: "vendor-uuid" } as any,
    };
    (orderRepo.findOne as any).mockResolvedValue(mockOrder);
    (assignmentRepo.findOne as any).mockResolvedValue(null);

    await expect(
      chatService.sendMessage("intruder-uuid", "order-1", "Hacked"),
    ).rejects.toThrow(ForbiddenException);
  });

  it("should allow assigned runner to send and view messages on order", async () => {
    const mockOrder: Partial<Order> = {
      id: "order-1",
      buyerId: "buyer-uuid",
      vendor: { ownerId: "vendor-uuid" } as any,
    };
    const mockAssignment = {
      id: "assignment-1",
      status: AssignmentStatus.ACCEPTED,
      runner: { accountId: "runner-uuid" },
    };
    (orderRepo.findOne as any).mockResolvedValue(mockOrder);
    (assignmentRepo.findOne as any).mockResolvedValue(mockAssignment);
    (chatRepo.create as any).mockImplementation((dto: any) => ({ ...dto, id: "msg-runner-1" }));
    (chatRepo.save as any).mockImplementation(async (m: any) => m);
    (chatRepo.find as any).mockResolvedValue([
      { id: "msg-runner-1", messageText: "I am at the hostel gate", senderId: "runner-uuid" },
    ]);

    const sent = await chatService.sendMessage("runner-uuid", "order-1", "I am at the hostel gate");
    expect(sent).toHaveProperty("id", "msg-runner-1");

    const messages = await chatService.getMessages("runner-uuid", "order-1");
    expect(messages).toHaveLength(1);
    expect(messages[0].messageText).toBe("I am at the hostel gate");
  });
});
