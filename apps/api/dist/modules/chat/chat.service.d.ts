import { Repository } from "typeorm";
import { ChatMessage } from "./entities/chat-message.entity";
import { Order } from "../orders/entities/order.entity";
import { RunnerAssignment } from "../dispatch/entities/runner-assignment.entity";
export declare class ChatService {
    private readonly chatRepo;
    private readonly orderRepo;
    private readonly assignmentRepo;
    constructor(chatRepo: Repository<ChatMessage>, orderRepo: Repository<Order>, assignmentRepo: Repository<RunnerAssignment>);
    validateParticipant(actorId: string, orderId: string): Promise<void>;
    sendMessage(senderId: string, orderId: string, text: string, attachmentUrl?: string): Promise<ChatMessage & {
        senderRole: "buyer" | "runner" | "vendor";
    }>;
    getMessages(actorId: string, orderId: string): Promise<(ChatMessage & {
        senderRole: "buyer" | "runner" | "vendor";
    })[]>;
}
