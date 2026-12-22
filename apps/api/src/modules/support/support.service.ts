import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { In, Repository } from "typeorm";
import { NotificationService } from "../notifications/notification.service";
import { Order } from "../orders/entities/order.entity";
import { RunnerAssignment, AssignmentStatus } from "../dispatch/entities/runner-assignment.entity";
import { AuditLog } from "../admin/entities/audit-log.entity";
import { resolveVendorRole } from "../../common/vendor-membership/vendor-membership";
import { CreateSupportTicketDto, UpdateSupportTicketDto } from "./dto/support-ticket.dto";
import { SupportTicket, SupportTicketStatus } from "./entities/support-ticket.entity";

const S = SupportTicketStatus;
/** CLOSED is terminal; RESOLVED -> OPEN is a reopen. */
const TICKET_TRANSITIONS: Record<SupportTicketStatus, SupportTicketStatus[]> = {
  [S.OPEN]: [S.IN_PROGRESS, S.RESOLVED, S.CLOSED],
  [S.IN_PROGRESS]: [S.OPEN, S.RESOLVED, S.CLOSED],
  [S.RESOLVED]: [S.OPEN, S.CLOSED],
  [S.CLOSED]: [],
};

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
    if (dto.orderId) await this.assertOrderParticipant(creatorId, dto.orderId);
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
    meta: { ip?: string; userAgent?: string } = {},
  ): Promise<SupportTicket> {
    return this.ticketRepo.manager.transaction(async (em) => {
      const ticket = await em.findOne(SupportTicket, { where: { id: ticketId }, lock: { mode: "pessimistic_write" } });
      if (!ticket) throw new NotFoundException("Support ticket not found");
      if (ticket.status !== dto.status && !TICKET_TRANSITIONS[ticket.status]?.includes(dto.status)) {
        throw new ConflictException(`Ticket cannot move from ${ticket.status} to ${dto.status}`);
      }
      const before = { status: ticket.status, assignedTo: ticket.assignedTo ?? null };
      ticket.status = dto.status;
      ticket.assignedTo = staffId;
      ticket.resolutionNote = dto.resolutionNote?.trim() || ticket.resolutionNote;
      const saved = await em.save(SupportTicket, ticket);

      await em.save(AuditLog, em.create(AuditLog, {
        actorId: staffId,
        actorRole: "SUPER_ADMIN",
        action: `SUPPORT_TICKET_${saved.status}`,
        resourceType: "SUPPORT_TICKET",
        resourceId: saved.id,
        beforeState: before,
        afterState: { status: saved.status, assignedTo: staffId },
        note: dto.resolutionNote?.trim(),
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      }));

      if (saved.creatorId) {
        await this.notificationService.createInAppNotification(
          saved.creatorId,
          {
            type: "SUPPORT_TICKET",
            title: `Support ticket ${this.statusLabel(saved.status)}`,
            body: saved.resolutionNote || `Your support request is now ${this.statusLabel(saved.status).toLowerCase()}.`,
            data: { ticketId: saved.id, status: saved.status },
          },
          em,
        );
      }
      return saved;
    });
  }

  /** Buyers, the order's vendor team and its assigned runner may raise tickets about an order. */
  private async assertOrderParticipant(accountId: string, orderId: string): Promise<void> {
    const order = await this.orderRepo.findOne({ where: { id: orderId }, relations: ["vendor"] });
    if (!order) throw new NotFoundException("Order not found");
    if (order.buyerId === accountId) return;
    if (order.vendor && (await resolveVendorRole(this.orderRepo.manager, order.vendor, accountId))) return;
    const assignment = await this.orderRepo.manager.findOne(RunnerAssignment, {
      where: {
        job: { orderId },
        runner: { accountId },
        status: In([AssignmentStatus.ACCEPTED, AssignmentStatus.COMPLETED]),
      },
      relations: ["job", "runner"],
    });
    // Same 404 as a missing order so ticket creation cannot probe other people's orders.
    if (!assignment) throw new NotFoundException("Order not found");
  }

  private statusLabel(status: SupportTicketStatus): string {
    return status.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
  }
}
