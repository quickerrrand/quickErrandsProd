import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Put, Query, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import type { Request } from "express";
import { AdminService, AuditLogView, DashboardStats, RequestMeta } from "./admin.service";
import {
  AdminUpdateRunnerStatusDto,
  AuditLogQueryDto,
  RunnerEligibilityDto,
  UpdateUserStatusDto,
  UpdateVendorStatusDto,
  UserListQueryDto,
} from "./dto/admin.dto";
import { RunnerProfile } from "../runners/entities/runner-profile.entity";
import { Vendor, VendorStatus } from "../vendors/entities/vendor.entity";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { AccountRoleType } from "../auth/entities/account-role.entity";

function meta(req: Request): RequestMeta {
  return { ip: req.ip, userAgent: req.get("user-agent") };
}

/** Runner fields an admin list may show: identity document keys and account credentials stay server-side. */
function publicRunner(runner: RunnerProfile) {
  return {
    id: runner.id,
    accountId: runner.accountId,
    campusId: runner.campusId,
    vehicleType: runner.vehicleType,
    status: runner.status,
    isVerified: runner.isVerified,
    eligibleServices: runner.eligibleServices ?? [],
    isGasEligible: runner.isGasEligible,
    gasEligibilityExpiresAt: runner.gasEligibilityExpiresAt ?? null,
    hasStudentIdDocument: Boolean(runner.studentIdUrl),
    hasNationalIdDocument: Boolean(runner.nationalIdUrl),
    account: runner.account ? { id: runner.account.id, fullName: runner.account.fullName, phone: runner.account.phone } : undefined,
    createdAt: runner.createdAt,
  };
}

@ApiTags("Super Admin Operations")
@Controller("admin")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(AccountRoleType.SUPER_ADMIN)
@ApiBearerAuth()
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get("stats")
  @ApiOperation({ summary: "Platform dashboard metrics; GMV counts paid orders only" })
  @ApiResponse({ status: 200, description: "Platform metrics summary" })
  getDashboardStats(): Promise<DashboardStats> {
    return this.adminService.getDashboardStats();
  }

  @Get("audit-logs")
  @ApiOperation({ summary: "Append-only audit trail (limit 1..100)" })
  getAuditLogs(@Query() query: AuditLogQueryDto): Promise<{ data: AuditLogView[]; total: number }> {
    return this.adminService.getAuditLogs(query.page, query.limit, query.resourceType);
  }

  @Get("users")
  @ApiOperation({ summary: "Search accounts" })
  listUsers(@Query() query: UserListQueryDto) {
    return this.adminService.listUsers(query.search, query.page, query.limit);
  }

  @Patch("users/:id/status")
  @ApiOperation({ summary: "Suspend or reactivate an account (suspension revokes all sessions)" })
  setUserStatus(
    @CurrentUser("id") adminId: string,
    @Param("id", ParseUUIDPipe) accountId: string,
    @Body() dto: UpdateUserStatusDto,
    @Req() req: Request,
  ) {
    return this.adminService.setUserStatus(adminId, accountId, dto.status, dto, meta(req));
  }

  @Get("pending/runners")
  @ApiOperation({ summary: "List runner onboarding applications pending review" })
  async listPendingRunners() {
    return (await this.adminService.listPendingRunners()).map(publicRunner);
  }

  @Patch("runners/:id/status")
  @ApiOperation({ summary: "Approve, reject, suspend or reinstate a runner (state machine enforced)" })
  async updateRunnerStatus(
    @CurrentUser("id") adminId: string,
    @Param("id", ParseUUIDPipe) runnerId: string,
    @Body() dto: AdminUpdateRunnerStatusDto,
    @Req() req: Request,
  ) {
    return publicRunner(await this.adminService.setRunnerStatus(adminId, runnerId, dto.status, dto, meta(req)));
  }

  @Put("runners/:id/eligibility")
  @ApiOperation({ summary: "Set per-service eligibility; Cooking Gas needs evidence, expiry and explicit grant" })
  async setRunnerEligibility(
    @CurrentUser("id") adminId: string,
    @Param("id", ParseUUIDPipe) runnerId: string,
    @Body() dto: RunnerEligibilityDto,
    @Req() req: Request,
  ) {
    return publicRunner(await this.adminService.setRunnerEligibility(adminId, runnerId, dto, meta(req)));
  }

  @Get("runners/:id/identity-document")
  @ApiOperation({ summary: "Short-lived (5 min) signed URLs for the runner's student and national ID documents" })
  getRunnerIdentityDocument(
    @CurrentUser("id") adminId: string,
    @Param("id", ParseUUIDPipe) runnerId: string,
    @Req() req: Request,
  ) {
    return this.adminService.getRunnerIdentityDocumentDownload(adminId, runnerId, meta(req));
  }

  @Get("pending/vendors")
  @ApiOperation({ summary: "List vendor store profiles pending verification" })
  listPendingVendors(): Promise<Vendor[]> {
    return this.adminService.listPendingVendors();
  }

  @Patch("vendors/:id/status")
  @ApiOperation({ summary: "Approve, reject, suspend or reinstate a vendor (state machine enforced)" })
  setVendorStatus(
    @CurrentUser("id") adminId: string,
    @Param("id", ParseUUIDPipe) vendorId: string,
    @Body() dto: UpdateVendorStatusDto,
    @Req() req: Request,
  ): Promise<Vendor> {
    return this.adminService.setVendorStatus(adminId, vendorId, dto.status as VendorStatus, dto, meta(req));
  }
}
