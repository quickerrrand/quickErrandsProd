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
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from "@nestjs/swagger";
import { VendorService } from "./vendor.service";
import { Vendor, VendorCategory } from "./entities/vendor.entity";
import { VendorHours } from "./entities/vendor-hours.entity";
import {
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
    @Param("campusId") campusId: string,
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

  @Post("vendors")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Onboard and create a new vendor store" })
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
