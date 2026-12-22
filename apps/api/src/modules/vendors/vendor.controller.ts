import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Param,
  Query,
  Body,
  UseGuards,
  ParseUUIDPipe,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from "@nestjs/swagger";
import { VendorService } from "./vendor.service";
import { Vendor, VendorCategory } from "./entities/vendor.entity";
import { VendorHours } from "./entities/vendor-hours.entity";
import {
  ChangeBankAccountDto,
  CreateVendorDto,
  UpdateVendorDto,
  UpdateVendorHoursDto,
} from "./dto/vendor.dto";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { VendorMembershipGuard } from "../../common/guards/vendor-membership.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Public } from "../../common/decorators/roles.decorator";

@ApiTags("Vendors & Storefronts")
@Controller()
export class VendorController {
  constructor(private readonly vendorService: VendorService) {}

  @Public()
  @Get("campuses/:campusId/vendors")
  @ApiOperation({ summary: "List active vendors on a specific campus" })
  @ApiResponse({ status: 200, description: "Active vendors retrieved" })
  async listVendors(
    @Param("campusId", ParseUUIDPipe) campusId: string,
    @Query("category") category?: VendorCategory,
    @Query("search") search?: string,
  ): Promise<Vendor[]> {
    return this.vendorService.listVendors(campusId, category, search);
  }

  @Get("vendors/mine")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "List businesses owned by the authenticated vendor owner" })
  async listMyVendors(@CurrentUser("id") ownerId: string): Promise<Vendor[]> {
    return this.vendorService.listOwnedVendors(ownerId);
  }

  @Public()
  @Get("vendors/:id")
  @ApiOperation({ summary: "Get vendor profile with operating status and hours" })
  async getVendorById(
    @Param("id") id: string,
  ): Promise<Vendor & { isOpenNow: boolean }> {
    return this.vendorService.getVendorById(id);
  }

  @Get("vendors/:id/me")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Caller's role and permissions in this vendor (owner, manager or staff)" })
  async getMyMembership(
    @Param("id") id: string,
    @CurrentUser("id") accountId: string,
  ): Promise<{ role: string; permissions: string[] }> {
    return this.vendorService.getMembership(id, accountId);
  }

  @Put("vendors/:id/bank-account")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Owner changes payout bank account (password re-auth; payouts held 48h)" })
  async changeBankAccount(
    @Param("id") id: string,
    @CurrentUser("id") accountId: string,
    @Body() dto: ChangeBankAccountDto,
  ): Promise<{ bankCode: string | null | undefined; bankAccountLast4: string | null | undefined; bankAccountChangedAt: Date | null | undefined }> {
    const v = await this.vendorService.changeBankAccount(id, accountId, dto);
    return { bankCode: v.bankCode, bankAccountLast4: v.bankAccountLast4, bankAccountChangedAt: v.bankAccountChangedAt };
  }

  @Post("vendors")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Apply to open a vendor store (starts PENDING until an admin approves it)" })
  @ApiResponse({ status: 201, description: "Vendor created successfully" })
  async createVendor(
    @CurrentUser("id") ownerId: string,
    @Body() dto: CreateVendorDto,
  ): Promise<Vendor> {
    return this.vendorService.createVendor(ownerId, dto);
  }

  @Patch("vendors/:id")
  @UseGuards(JwtAuthGuard, VendorMembershipGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Update vendor store information (owner or super_admin only)" })
  async updateVendor(
    @Param("id") id: string,
    @Body() dto: UpdateVendorDto,
  ): Promise<Vendor> {
    return this.vendorService.updateVendor(id, dto);
  }

  @Put("vendors/:id/hours")
  @UseGuards(JwtAuthGuard, VendorMembershipGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Set or update vendor operating hours" })
  async updateHours(
    @Param("id") id: string,
    @Body() dto: UpdateVendorHoursDto,
  ): Promise<VendorHours[]> {
    return this.vendorService.setOperatingHours(id, dto.hours);
  }
}
