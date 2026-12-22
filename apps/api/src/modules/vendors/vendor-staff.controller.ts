import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiTags } from "@nestjs/swagger";
import { IsIn, IsNotEmpty, IsString, MaxLength } from "class-validator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { VendorMembershipGuard } from "../../common/guards/vendor-membership.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { StaffRole, VendorMemberView, VendorStaffService } from "./vendor-staff.service";

const STAFF_ROLES: StaffRole[] = ["MANAGER", "STAFF"];

export class AddVendorMemberDto {
  @ApiProperty({ example: "08012345678" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  phone!: string;

  @ApiProperty({ enum: STAFF_ROLES })
  @IsIn(STAFF_ROLES)
  role!: StaffRole;
}

export class ChangeVendorMemberRoleDto {
  @ApiProperty({ enum: STAFF_ROLES })
  @IsIn(STAFF_ROLES)
  role!: StaffRole;
}

/** Owner-only team management (VendorMembershipGuard defaults to OWNER; the service re-checks staff:manage). */
@ApiTags("Vendors & Storefronts")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, VendorMembershipGuard)
@Controller("vendors/:id/members")
export class VendorStaffController {
  constructor(private readonly staff: VendorStaffService) {}

  @Get()
  @ApiOperation({ summary: "List the vendor team" })
  list(@Param("id", ParseUUIDPipe) id: string, @CurrentUser("id") actorId: string): Promise<VendorMemberView[]> {
    return this.staff.list(id, actorId);
  }

  @Post()
  @ApiOperation({ summary: "Add an existing QuickErrand account (by phone) as MANAGER or STAFF" })
  add(@Param("id", ParseUUIDPipe) id: string, @CurrentUser("id") actorId: string, @Body() dto: AddVendorMemberDto): Promise<VendorMemberView> {
    return this.staff.add(id, actorId, dto.phone, dto.role);
  }

  @Patch(":memberId")
  @ApiOperation({ summary: "Change a team member's role" })
  changeRole(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("memberId", ParseUUIDPipe) memberId: string,
    @CurrentUser("id") actorId: string,
    @Body() dto: ChangeVendorMemberRoleDto,
  ): Promise<VendorMemberView> {
    return this.staff.changeRole(id, actorId, memberId, dto.role);
  }

  @Delete(":memberId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Remove a team member; their access ends immediately" })
  async remove(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("memberId", ParseUUIDPipe) memberId: string,
    @CurrentUser("id") actorId: string,
  ): Promise<void> {
    await this.staff.remove(id, actorId, memberId);
  }
}
