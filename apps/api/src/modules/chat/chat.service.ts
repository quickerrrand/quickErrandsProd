import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository, In } from "typeorm";
import { ChatMessage } from "./entities/chat-message.entity";
import { Order } from "../orders/entities/order.entity";
import { RunnerAssignment, AssignmentStatus } from "../dispatch/entities/runner-assignment.entity";

@Injectable()
export class ChatService {
  constructor(
    @InjectRepository(ChatMessage)
    private readonly chatRepo: Repository<ChatMessage>,
    @InjectRepository(Order)
    private readonly orderRepo: Repository<Order>,
    @InjectRepository(RunnerAssignment)
    private readonly assignmentRepo: Repository<RunnerAssignment>,
  ) {}

  async validateParticipant(actorId: string, orderId: string): Promise<void> {
    const order = await this.orderRepo.findOne({
      where: { id: orderId },
      relations: ["vendor"],
    });
    if (!order) {
      throw new NotFoundException(`Order ${orderId} not found`);
    }

    if (order.buyerId === actorId || order.vendor?.ownerId === actorId) {
      return;
    }

    // Check if actor is an assigned runner
    const assignment = await this.assignmentRepo.findOne({
      where: {
        job: { orderId },
        runner: { accountId: actorId },
        status: In([AssignmentStatus.ACCEPTED, AssignmentStatus.COMPLETED]),
      },
      relations: ["job", "runner"],
    });

    if (assignment) {
      return;
    }

    throw new ForbiddenException("You are not an authorized participant in this order chat");
  }

  async sendMessage(
    senderId: string,
    orderId: string,
    text: string,
    attachmentUrl?: string,
  ): Promise<ChatMessage & { senderRole: "buyer" | "runner" | "vendor" }> {
    await this.validateParticipant(senderId, orderId);

    const order = await this.orderRepo.findOne({
      where: { id: orderId },
      relations: ["vendor"],
    });

    const msg = this.chatRepo.create({
      orderId,
      senderId,
      messageText: text,
      attachmentUrl,
      isRead: false,
    });

    const saved = await this.chatRepo.save(msg);
    const isBuyer = order ? saved.senderId === order.buyerId : false;
    const isVendor = order?.vendor ? saved.senderId === order.vendor.ownerId : false;
    const senderRole: "buyer" | "vendor" | "runner" = isBuyer ? "buyer" : isVendor ? "vendor" : "runner";
    return Object.assign(saved, { senderRole });
  }

  async getMessages(
    actorId: string,
    orderId: string,
  ): Promise<(ChatMessage & { senderRole: "buyer" | "runner" | "vendor" })[]> {
    await this.validateParticipant(actorId, orderId);

    const order = await this.orderRepo.findOne({
      where: { id: orderId },
      relations: ["vendor"],
    });

    const messages = await this.chatRepo.find({
      where: { orderId },
      relations: ["sender"],
      order: { createdAt: "ASC" },
    });

    return messages.map((m) => {
      const isBuyer = order ? m.senderId === order.buyerId : false;
      const isVendor = order?.vendor ? m.senderId === order.vendor.ownerId : false;
      const senderRole: "buyer" | "vendor" | "runner" = isBuyer ? "buyer" : isVendor ? "vendor" : "runner";
      return Object.assign(m, { senderRole });
    });
  }
}
