import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { In, Repository } from "typeorm";
import { ChatMessage } from "./entities/chat-message.entity";
import { Order, OrderStatus } from "../orders/entities/order.entity";
import { RunnerAssignment, AssignmentStatus } from "../dispatch/entities/runner-assignment.entity";
import { VendorMember } from "../vendors/entities/vendor-member.entity";
import { StorageService, isOwnedUploadKey } from "../../common/storage/storage.service";
import { TrackingGateway } from "../dispatch/tracking.gateway";

export type ChatRole = "buyer" | "vendor" | "runner";

export interface ChatMessageView {
  id: string;
  orderId: string;
  sender: { id: string; fullName: string };
  senderRole: ChatRole;
  messageText: string;
  attachmentKey: string | null;
  /** Short-lived signed URL for the private attachment. */
  attachmentUrl: string | null;
  isRead: boolean;
  createdAt: Date;
}

/** Chat stays readable but becomes read-only this long after the order reaches a final state. */
export const CHAT_CLOSE_AFTER_MS = 24 * 60 * 60 * 1000;
const FINAL_STATUSES: OrderStatus[] = [OrderStatus.DELIVERED, OrderStatus.CANCELLED, OrderStatus.REJECTED, OrderStatus.EXPIRED];

@Injectable()
export class ChatService {
  constructor(
    @InjectRepository(ChatMessage)
    private readonly chatRepo: Repository<ChatMessage>,
    @InjectRepository(Order)
    private readonly orderRepo: Repository<Order>,
    @InjectRepository(RunnerAssignment)
    private readonly assignmentRepo: Repository<RunnerAssignment>,
    private readonly storageService?: StorageService,
    private readonly trackingGateway?: TrackingGateway,
  ) {}

  /** Returns the order and the caller's role in it, or throws 404/403. */
  async validateParticipant(actorId: string, orderId: string): Promise<{ order: Order; role: ChatRole; vendorTeam: Set<string> }> {
    const order = await this.orderRepo.findOne({ where: { id: orderId }, relations: ["vendor"] });
    if (!order) {
      throw new NotFoundException("Order not found");
    }

    const vendorTeam = await this.vendorTeam(order);
    if (order.buyerId === actorId) return { order, role: "buyer", vendorTeam };
    if (vendorTeam.has(actorId)) return { order, role: "vendor", vendorTeam };

    const assignment = await this.assignmentRepo.findOne({
      where: {
        job: { orderId },
        runner: { accountId: actorId },
        status: In([AssignmentStatus.ACCEPTED, AssignmentStatus.COMPLETED]),
      },
      relations: ["job", "runner"],
    });
    if (assignment) return { order, role: "runner", vendorTeam };

    throw new ForbiddenException("You are not an authorized participant in this order chat");
  }

  async sendMessage(senderId: string, orderId: string, text: string, attachmentKey?: string): Promise<ChatMessageView> {
    const { order, role } = await this.validateParticipant(senderId, orderId);

    if (FINAL_STATUSES.includes(order.status) && Date.now() - new Date(order.updatedAt).getTime() > CHAT_CLOSE_AFTER_MS) {
      throw new ConflictException("This order chat is closed");
    }
    if (attachmentKey && !isOwnedUploadKey(attachmentKey, "CHAT_ATTACHMENT", senderId)) {
      throw new BadRequestException("Attachment must be a chat upload you made");
    }

    const saved = await this.chatRepo.save(
      this.chatRepo.create({ orderId, senderId, messageText: text.trim(), attachmentKey: attachmentKey ?? null, isRead: false }),
    );
    const withSender = (await this.chatRepo.findOne({ where: { id: saved.id }, relations: ["sender"] })) ?? saved;
    const view = await this.toView(withSender, role);
    // Only authorized participants are in the order room (join is checked by TrackingGateway); REST stays the write path.
    this.trackingGateway?.emitToOrder(orderId, "chat:message", view);
    return view;
  }

  async getMessages(actorId: string, orderId: string): Promise<ChatMessageView[]> {
    const { order, vendorTeam } = await this.validateParticipant(actorId, orderId);
    const messages = await this.chatRepo.find({
      where: { orderId },
      relations: ["sender"],
      order: { createdAt: "ASC" },
      take: 500,
    });
    return Promise.all(
      messages.map((m) =>
        this.toView(m, m.senderId === order.buyerId ? "buyer" : vendorTeam.has(m.senderId) ? "vendor" : "runner"),
      ),
    );
  }

  private async vendorTeam(order: Order): Promise<Set<string>> {
    const team = new Set<string>();
    if (!order.vendor) return team;
    team.add(order.vendor.ownerId);
    const members = await this.chatRepo.manager.find(VendorMember, {
      where: { vendorId: order.vendor.id },
    });
    for (const m of members) team.add(m.accountId);
    return team;
  }

  private async toView(m: ChatMessage, senderRole: ChatRole): Promise<ChatMessageView> {
    const attachmentUrl =
      m.attachmentKey && this.storageService ? await this.storageService.getPresignedDownloadUrl(m.attachmentKey, 300) : null;
    return {
      id: m.id,
      orderId: m.orderId,
      sender: { id: m.senderId, fullName: m.sender?.fullName ?? "" },
      senderRole,
      messageText: m.messageText,
      attachmentKey: m.attachmentKey ?? null,
      attachmentUrl,
      isRead: m.isRead,
      createdAt: m.createdAt,
    };
  }
}
