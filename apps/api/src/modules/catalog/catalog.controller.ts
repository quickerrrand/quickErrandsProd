import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from "@nestjs/swagger";
import { CatalogService } from "./catalog.service";
import { CatalogItem } from "./entities/catalog-item.entity";
import { CatalogOptionGroup } from "./entities/catalog-option-group.entity";
import { CatalogOption } from "./entities/catalog-option.entity";
import {
  CreateCatalogItemDto,
  UpdateCatalogItemDto,
  CreateCatalogOptionGroupDto,
  CreateCatalogOptionDto,
} from "./dto/catalog.dto";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { VendorMembershipGuard } from "../../common/guards/vendor-membership.guard";
import { VendorRole } from "../../common/vendor-membership/vendor-membership";
import { Public } from "../../common/decorators/roles.decorator";

@ApiTags("Catalog & Store Menu")
@Controller("vendors/:vendorId/catalog")
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: "Get vendor's catalog items, option groups, and choices" })
  @ApiResponse({ status: 200, description: "Catalog menu list" })
  async getCatalog(
    @Param("vendorId") vendorId: string,
    @Query("includeUnavailable") includeUnavailable?: string,
  ): Promise<CatalogItem[]> {
    return this.catalogService.getCatalog(vendorId, includeUnavailable === "true");
  }

  @Post("items")
  @UseGuards(JwtAuthGuard, VendorMembershipGuard)
  @VendorRole("MANAGER")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Add a new item to vendor catalog" })
  @ApiResponse({ status: 201, description: "Item added successfully" })
  async addItem(
    @Param("vendorId") vendorId: string,
    @Body() dto: CreateCatalogItemDto,
  ): Promise<CatalogItem> {
    return this.catalogService.addItem(vendorId, dto);
  }

  @Patch("items/:itemId")
  @UseGuards(JwtAuthGuard, VendorMembershipGuard)
  @VendorRole("MANAGER")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Update a catalog item (price in kobo, availability, etc.)" })
  async updateItem(
    @Param("vendorId") vendorId: string,
    @Param("itemId") itemId: string,
    @Body() dto: UpdateCatalogItemDto,
  ): Promise<CatalogItem> {
    return this.catalogService.updateItem(vendorId, itemId, dto);
  }

  @Delete("items/:itemId")
  @UseGuards(JwtAuthGuard, VendorMembershipGuard)
  @VendorRole("MANAGER")
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Delete a catalog item" })
  async deleteItem(
    @Param("vendorId") vendorId: string,
    @Param("itemId") itemId: string,
  ): Promise<void> {
    return this.catalogService.deleteItem(vendorId, itemId);
  }

  @Post("items/:itemId/option-groups")
  @UseGuards(JwtAuthGuard, VendorMembershipGuard)
  @VendorRole("MANAGER")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Add an option group (e.g. Protein, Toppings) to a catalog item" })
  async addOptionGroup(
    @Param("vendorId") vendorId: string,
    @Param("itemId") itemId: string,
    @Body() dto: CreateCatalogOptionGroupDto,
  ): Promise<CatalogOptionGroup> {
    return this.catalogService.addOptionGroup(vendorId, itemId, dto);
  }

  @Post("option-groups/:groupId/options")
  @UseGuards(JwtAuthGuard, VendorMembershipGuard)
  @VendorRole("MANAGER")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Add a choice option to an option group" })
  async addOption(
    @Param("vendorId") vendorId: string,
    @Param("groupId") groupId: string,
    @Body() dto: CreateCatalogOptionDto,
  ): Promise<CatalogOption> {
    return this.catalogService.addOption(vendorId, groupId, dto);
  }
}
