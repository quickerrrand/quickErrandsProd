import {
  Controller,
  Get,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from "@nestjs/swagger";
import { AdminService, DashboardStats } from "./admin.service";
import { AuditLog } from "./entities/audit-log.entity";
import { RunnerProfile, RunnerStatus } from "../runners/entities/runner-profile.entity";
import { SetGasEligibilityDto, UpdateRunnerStatusDto } from "../runners/dto/runner.dto";
import { Vendor } from "../vendors/entities/vendor.entity";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { AccountRoleType } from "../auth/entities/account-role.entity";
import { IsBoolean, IsNotEmpty, IsOptional, IsString } from "class-validator";

export class VerifyVendorDto {
  @IsBoolean()
  @IsNotEmpty()
  isVerified!: boolean;

  @IsString()
  @IsOptional()
  note?: string;
}

@ApiTags("Super Admin Operations")
@Controller("admin")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(AccountRoleType.SUPER_ADMIN)
@ApiBearerAuth()
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get("stats")
  @ApiOperation({ summary: "Get platform-wide dashboard analytics and GMV volume" })
  @ApiResponse({ status: 200, description: "Platform metrics summary" })
  async getDashboardStats(): Promise<DashboardStats> {
    return this.adminService.getDashboardStats();
  }

  @Get("audit-logs")
  @ApiOperation({ summary: "Get immutable audit trail entries" })
  async getAuditLogs(
    @Query("page") page?: string,
    @Query("limit") limit?: string,
    @Query("resourceType") resourceType?: string,
  ): Promise<{ data: AuditLog[]; total: number }> {
    return this.adminService.getAuditLogs(
      page ? parseInt(page, 10) : 1,
      limit ? parseInt(limit, 10) : 20,
      resourceType,
    );
  }

  @Get("pending/runners")
  @ApiOperation({ summary: "List runner onboarding applications pending review" })
  async listPendingRunners(): Promise<RunnerProfile[]> {
    const runners = await this.adminService.listPendingRunners();
    return runners.map((runner) => this.publicRunner(runner)) as RunnerProfile[];
  }

  @Patch("runners/:id/status")
  @ApiOperation({ summary: "Approve, reject, or suspend a runner profile" })
  async updateRunnerStatus(
    @CurrentUser("id") adminId: string,
    @Param("id") runnerId: string,
    @Body() dto: UpdateRunnerStatusDto,
  ): Promise<RunnerProfile> {
    return this.publicRunner(await this.adminService.setRunnerStatus(adminId, runnerId, dto.status as RunnerStatus, dto.reason)) as RunnerProfile;
  }

  @Patch("runners/:id/gas-eligibility")
  @ApiOperation({ summary: "Explicitly grant or revoke Cooking Gas Refill safety eligibility" })
  async setRunnerGasEligibility(
    @CurrentUser("id") adminId: string,
    @Param("id") runnerId: string,
    @Body() dto: SetGasEligibilityDto,
  ): Promise<RunnerProfile> {
    return this.publicRunner(await this.adminService.setRunnerGasEligibility(adminId, runnerId, dto.isEligible, dto.reason)) as RunnerProfile;
  }

  @Get("runners/:id/identity-document")
  @ApiOperation({ summary: "Create a short-lived download URL for a runner identity document" })
  async getRunnerIdentityDocument(
    @CurrentUser("id") adminId: string,
    @Param("id") runnerId: string,
  ): Promise<{ downloadUrl: string; expiresInSeconds: number }> {
    return this.adminService.getRunnerIdentityDocumentDownload(adminId, runnerId);
  }

  @Get("pending/vendors")
  @ApiOperation({ summary: "List vendor store profiles pending verification" })
  async listPendingVendors(): Promise<Vendor[]> {
    return this.adminService.listPendingVendors();
  }

  @Patch("vendors/:id/verify")
  @ApiOperation({ summary: "Super Admin verify or reject vendor store profile" })
  async verifyVendor(
    @CurrentUser("id") adminId: string,
    @Param("id") vendorId: string,
    @Body() dto: VerifyVendorDto,
  ): Promise<Vendor> {
    return this.adminService.verifyVendor(adminId, vendorId, dto.isVerified, dto.note);
  }

  private publicRunner(runner: RunnerProfile): Omit<RunnerProfile, "studentIdUrl" | "nationalIdUrl"> {
    const { studentIdUrl: _studentIdUrl, nationalIdUrl: _nationalIdUrl, ...publicRunner } = runner;
    return publicRunner;
  }
}
