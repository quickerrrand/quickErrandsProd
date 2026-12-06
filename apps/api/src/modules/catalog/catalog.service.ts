import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { CatalogItem } from "./entities/catalog-item.entity";
import { CatalogOptionGroup } from "./entities/catalog-option-group.entity";
import { CatalogOption } from "./entities/catalog-option.entity";
import { Vendor } from "../vendors/entities/vendor.entity";
import {
  CreateCatalogItemDto,
  UpdateCatalogItemDto,
  CreateCatalogOptionGroupDto,
  CreateCatalogOptionDto,
} from "./dto/catalog.dto";

@Injectable()
export class CatalogService {
  constructor(
    @InjectRepository(CatalogItem)
    private readonly itemRepo: Repository<CatalogItem>,
    @InjectRepository(CatalogOptionGroup)
    private readonly groupRepo: Repository<CatalogOptionGroup>,
    @InjectRepository(CatalogOption)
    private readonly optionRepo: Repository<CatalogOption>,
    @InjectRepository(Vendor)
    private readonly vendorRepo: Repository<Vendor>,
  ) {}

  private async resolveVendorId(vendorIdOrSlug: string): Promise<string> {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(vendorIdOrSlug);
    if (isUuid) return vendorIdOrSlug;

    let normalizedSlug = vendorIdOrSlug;
    if (vendorIdOrSlug === "mamat-kitchen" || vendorIdOrSlug === "mamat") normalizedSlug = "mama-iya-delicacies";
    if (vendorIdOrSlug === "samaru-provisions" || vendorIdOrSlug === "samaru") normalizedSlug = "samaru-fresh-mart";

    const vendor = await this.vendorRepo.findOne({
      where: [{ slug: vendorIdOrSlug }, { slug: normalizedSlug }],
    });
    if (!vendor) {
      throw new NotFoundException(`Vendor with slug or id ${vendorIdOrSlug} not found`);
    }
    return vendor.id;
  }

  async getCatalog(vendorIdOrSlug: string, includeUnavailable = false): Promise<CatalogItem[]> {
    let resolvedVendorId = vendorIdOrSlug;
    try {
      resolvedVendorId = await this.resolveVendorId(vendorIdOrSlug);
    } catch {
      return [];
    }

    const qb = this.itemRepo
      .createQueryBuilder("item")
      .leftJoinAndSelect("item.optionGroups", "group")
      .leftJoinAndSelect("group.options", "option")
      .where("item.vendor_id = :vendorId", { vendorId: resolvedVendorId });

    if (!includeUnavailable) {
      qb.andWhere("item.is_available = TRUE");
    }

    qb.orderBy("item.created_at", "ASC")
      .addOrderBy("group.name", "ASC")
      .addOrderBy("option.price_delta_kobo", "ASC");

    return qb.getMany();
  }

  async addItem(vendorId: string, dto: CreateCatalogItemDto): Promise<CatalogItem> {
    const resolvedVendorId = await this.resolveVendorId(vendorId);

    if (dto.priceKobo < 0) {
      throw new BadRequestException("Price in kobo must be greater than or equal to 0");
    }

    const item = this.itemRepo.create({
      vendorId: resolvedVendorId,
      name: dto.name,
      description: dto.description,
      priceKobo: dto.priceKobo,
      imageUrl: dto.imageUrl,
      isAvailable: dto.isAvailable ?? true,
    });

    return this.itemRepo.save(item);
  }

  async updateItem(
    vendorId: string,
    itemId: string,
    dto: UpdateCatalogItemDto,
  ): Promise<CatalogItem> {
    const resolvedVendorId = await this.resolveVendorId(vendorId);
    const item = await this.itemRepo.findOne({
      where: { id: itemId, vendorId: resolvedVendorId },
    });
    if (!item) {
      throw new NotFoundException(`Catalog item ${itemId} not found for vendor`);
    }

    if (dto.priceKobo !== undefined) {
      if (dto.priceKobo < 0) {
        throw new BadRequestException("Price in kobo must be greater than or equal to 0");
      }
      item.priceKobo = dto.priceKobo;
    }

    if (dto.name !== undefined) item.name = dto.name;
    if (dto.description !== undefined) item.description = dto.description;
    if (dto.imageUrl !== undefined) item.imageUrl = dto.imageUrl;
    if (dto.isAvailable !== undefined) item.isAvailable = dto.isAvailable;

    return this.itemRepo.save(item);
  }

  async deleteItem(vendorId: string, itemId: string): Promise<void> {
    const resolvedVendorId = await this.resolveVendorId(vendorId);
    const item = await this.itemRepo.findOne({
      where: { id: itemId, vendorId: resolvedVendorId },
    });
    if (!item) {
      throw new NotFoundException(`Catalog item ${itemId} not found for vendor`);
    }

    await this.itemRepo.remove(item);
  }

  async addOptionGroup(
    vendorId: string,
    itemId: string,
    dto: CreateCatalogOptionGroupDto,
  ): Promise<CatalogOptionGroup> {
    const resolvedVendorId = await this.resolveVendorId(vendorId);
    const item = await this.itemRepo.findOne({
      where: { id: itemId, vendorId: resolvedVendorId },
    });
    if (!item) {
      throw new NotFoundException(`Catalog item ${itemId} not found for vendor`);
    }

    if (dto.minSelectable > dto.maxSelectable) {
      throw new BadRequestException("minSelectable cannot be greater than maxSelectable");
    }

    const group = this.groupRepo.create({
      catalogItemId: itemId,
      name: dto.name,
      minSelectable: dto.minSelectable,
      maxSelectable: dto.maxSelectable,
    });

    return this.groupRepo.save(group);
  }

  async addOption(
    vendorId: string,
    groupId: string,
    dto: CreateCatalogOptionDto,
  ): Promise<CatalogOption> {
    const resolvedVendorId = await this.resolveVendorId(vendorId);
    const group = await this.groupRepo.findOne({
      where: { id: groupId },
      relations: ["catalogItem"],
    });

    if (!group || group.catalogItem?.vendorId !== resolvedVendorId) {
      throw new NotFoundException(`Option group ${groupId} not found for vendor`);
    }

    if (dto.priceDeltaKobo < 0) {
      throw new BadRequestException("priceDeltaKobo must be greater than or equal to 0");
    }

    const option = this.optionRepo.create({
      groupId,
      name: dto.name,
      priceDeltaKobo: dto.priceDeltaKobo,
      isAvailable: dto.isAvailable ?? true,
    });

    return this.optionRepo.save(option);
  }
}
