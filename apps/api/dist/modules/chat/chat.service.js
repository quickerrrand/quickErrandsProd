"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ChatService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const chat_message_entity_1 = require("./entities/chat-message.entity");
const order_entity_1 = require("../orders/entities/order.entity");
const runner_assignment_entity_1 = require("../dispatch/entities/runner-assignment.entity");
let ChatService = class ChatService {
    chatRepo;
    orderRepo;
    assignmentRepo;
    constructor(chatRepo, orderRepo, assignmentRepo) {
        this.chatRepo = chatRepo;
        this.orderRepo = orderRepo;
        this.assignmentRepo = assignmentRepo;
    }
    async validateParticipant(actorId, orderId) {
        const order = await this.orderRepo.findOne({
            where: { id: orderId },
            relations: ["vendor"],
        });
        if (!order) {
            throw new common_1.NotFoundException(`Order ${orderId} not found`);
        }
        if (order.buyerId === actorId || order.vendor?.ownerId === actorId) {
            return;
        }
        const assignment = await this.assignmentRepo.findOne({
            where: {
                job: { orderId },
                runner: { accountId: actorId },
                status: (0, typeorm_2.In)([runner_assignment_entity_1.AssignmentStatus.ACCEPTED, runner_assignment_entity_1.AssignmentStatus.COMPLETED]),
            },
            relations: ["job", "runner"],
        });
        if (assignment) {
            return;
        }
        throw new common_1.ForbiddenException("You are not an authorized participant in this order chat");
    }
    async sendMessage(senderId, orderId, text, attachmentUrl) {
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
        const senderRole = isBuyer ? "buyer" : isVendor ? "vendor" : "runner";
        return Object.assign(saved, { senderRole });
    }
    async getMessages(actorId, orderId) {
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
            const senderRole = isBuyer ? "buyer" : isVendor ? "vendor" : "runner";
            return Object.assign(m, { senderRole });
        });
    }
};
exports.ChatService = ChatService;
exports.ChatService = ChatService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(chat_message_entity_1.ChatMessage)),
    __param(1, (0, typeorm_1.InjectRepository)(order_entity_1.Order)),
    __param(2, (0, typeorm_1.InjectRepository)(runner_assignment_entity_1.RunnerAssignment)),
    __metadata("design:paramtypes", [typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository])
], ChatService);
//# sourceMappingURL=chat.service.js.map