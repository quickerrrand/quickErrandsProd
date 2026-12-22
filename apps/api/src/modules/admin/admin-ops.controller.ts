import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request } from "express";
import { AdminDispatchJobView, AdminOpsService, AdminOverview, AdminRunnerView } from "./admin-ops.service";
import { AdminReasonDto, AdminRunnersQueryDto, DispatchJobsQueryDto, ReassignJobDto } from "./dto/admin.dto";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { AccountRoleType } from "../auth/entities/account-role.entity";

const meta = (req: Request) => ({ ip: req.ip, userAgent: req.get("user-agent") });

@ApiTags("Super Admin Operations")
@Controller("admin")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(AccountRoleType.SUPER_ADMIN)
@ApiBearerAuth()
export class AdminOpsController {
  constructor(private readonly ops: AdminOpsService) {}

  @Get("overview")
  @ApiOperation({ summary: "Live-day KPIs (today = Africa/Lagos calendar day; GMV counts paid orders only)" })
  overview(): Promise<AdminOverview> {
    return this.ops.getOverview();
  }

  @Get("runners")
  @ApiOperation({ summary: "Runner list for the reassign picker (status, online filters)" })
  listRunners(@Query() q: AdminRunnersQueryDto): Promise<{ data: AdminRunnerView[]; total: number }> {
    const online = q.online === undefined ? undefined : q.online === "true";
    return this.ops.listRunners({ status: q.status, online, page: q.page, limit: q.limit });
  }

  @Get("dispatch/jobs")
  @ApiOperation({ summary: "Dispatch jobs; stuck=true lists jobs searching >10 min, assigned with no progress >30 min, or flagged" })
  listJobs(@Query() q: DispatchJobsQueryDto): Promise<{ data: AdminDispatchJobView[]; total: number }> {
    return this.ops.listDispatchJobs({ status: q.status, stuck: q.stuck === "true", page: q.page, limit: q.limit });
  }

  @Post("dispatch/jobs/:id/retry")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Expire the current offers and send a new wave now (audited)" })
  retry(@CurrentUser("id") adminId: string, @Param("id", ParseUUIDPipe) id: string, @Body() dto: AdminReasonDto, @Req() req: Request) {
    return this.ops.retryJob(adminId, id, dto, meta(req));
  }

  @Post("dispatch/jobs/:id/reassign")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Release the assigned runner (before pickup) and offer to runnerId or a new wave (audited)" })
  reassign(@CurrentUser("id") adminId: string, @Param("id", ParseUUIDPipe) id: string, @Body() dto: ReassignJobDto, @Req() req: Request) {
    return this.ops.reassignJob(adminId, id, dto.runnerId, { reasonCode: dto.reasonCode, note: dto.note }, meta(req));
  }
}
