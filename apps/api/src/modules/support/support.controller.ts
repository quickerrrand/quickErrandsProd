import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { Throttle } from "@nestjs/throttler";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { AccountRoleType } from "../auth/entities/account-role.entity";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { CreateSupportTicketDto, ListSupportTicketsDto, UpdateSupportTicketDto } from "./dto/support-ticket.dto";
import { SupportTicket } from "./entities/support-ticket.entity";
import { SupportService } from "./support.service";

@ApiTags("Support")
@Controller("support")
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class SupportController {
  constructor(private readonly supportService: SupportService) {}

  @Post("tickets")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: "Create a private support ticket" })
  create(@CurrentUser("id") creatorId: string, @Body() dto: CreateSupportTicketDto): Promise<SupportTicket> {
    return this.supportService.createTicket(creatorId, dto);
  }

  @Get("tickets")
  @ApiOperation({ summary: "List the authenticated user's support tickets" })
  listMine(@CurrentUser("id") creatorId: string, @Query() query: ListSupportTicketsDto): Promise<SupportTicket[]> {
    return this.supportService.listForCreator(creatorId, query.limit);
  }

  @Get("tickets/:id")
  @ApiOperation({ summary: "Get one of the authenticated user's support tickets" })
  getMine(@CurrentUser("id") creatorId: string, @Param("id", ParseUUIDPipe) ticketId: string): Promise<SupportTicket> {
    return this.supportService.getForCreator(ticketId, creatorId);
  }

  @Get("staff/tickets")
  @UseGuards(RolesGuard)
  @Roles(AccountRoleType.SUPER_ADMIN)
  @ApiOperation({ summary: "List support tickets for authorized support staff" })
  listForStaff(@Query() query: ListSupportTicketsDto): Promise<SupportTicket[]> {
    return this.supportService.listForStaff(query.limit);
  }

  @Patch("staff/tickets/:id")
  @UseGuards(RolesGuard)
  @Roles(AccountRoleType.SUPER_ADMIN)
  @ApiOperation({ summary: "Update a support ticket as authorized support staff" })
  updateByStaff(
    @CurrentUser("id") staffId: string,
    @Param("id", ParseUUIDPipe) ticketId: string,
    @Body() dto: UpdateSupportTicketDto,
    @Req() req: Request,
  ): Promise<SupportTicket> {
    return this.supportService.updateByStaff(ticketId, staffId, dto, { ip: req.ip, userAgent: req.get("user-agent") });
  }
}
