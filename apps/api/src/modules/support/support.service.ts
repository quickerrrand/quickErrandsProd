import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { NotificationService } from "../notifications/notification.service";
import { Order } from "../orders/entities/order.entity";
import { CreateSupportTicketDto, UpdateSupportTicketDto } from "./dto/support-ticket.dto";
import { SupportTicket, SupportTicketStatus } from "./entities/support-ticket.entity";

@Injectable()
export class SupportService {
  constructor(
    @InjectRepository(SupportTicket)
    private readonly ticketRepo: Repository<SupportTicket>,
    @InjectRepository(Order)
    private readonly orderRepo: Repository<Order>,
    private readonly notificationService: NotificationService,
  ) {}

  async createTicket(creatorId: string, dto: CreateSupportTicketDto): Promise<SupportTicket> {
    if (dto.orderId) {
      const order = await this.orderRepo.findOne({ where: { id: dto.orderId, buyerId: creatorId } });
      if (!order) throw new NotFoundException("Order not found");
    }
    return this.ticketRepo.save(this.ticketRepo.create({ creatorId, ...dto }));
  }

  async listForCreator(creatorId: string, limit = 30): Promise<SupportTicket[]> {
    return this.ticketRepo.find({ where: { creatorId }, order: { updatedAt: "DESC" }, take: limit });
  }

  async getForCreator(ticketId: string, creatorId: string): Promise<SupportTicket> {
    const ticket = await this.ticketRepo.findOne({ where: { id: ticketId } });
    if (!ticket) throw new NotFoundException("Support ticket not found");
    if (ticket.creatorId !== creatorId) throw new ForbiddenException("You cannot access this support ticket");
    return ticket;
  }

  async listForStaff(limit = 30): Promise<SupportTicket[]> {
    return this.ticketRepo.find({ order: { updatedAt: "DESC" }, take: limit });
  }

  async updateByStaff(
    ticketId: string,
    staffId: string,
    dto: UpdateSupportTicketDto,
  ): Promise<SupportTicket> {
    const ticket = await this.ticketRepo.findOne({ where: { id: ticketId } });
    if (!ticket) throw new NotFoundException("Support ticket not found");
    ticket.status = dto.status;
    ticket.assignedTo = staffId;
    ticket.resolutionNote = dto.resolutionNote?.trim() || ticket.resolutionNote;
    const saved = await this.ticketRepo.save(ticket);
    await this.notificationService.createInAppNotification(saved.creatorId, {
      type: "SUPPORT_TICKET",
      title: `Support ticket ${this.statusLabel(saved.status)}`,
      body: saved.resolutionNote || `Your support request is now ${this.statusLabel(saved.status).toLowerCase()}.`,
      data: { ticketId: saved.id, status: saved.status },
    });
    return saved;
  }

  private statusLabel(status: SupportTicketStatus): string {
    return status.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
  }
}
