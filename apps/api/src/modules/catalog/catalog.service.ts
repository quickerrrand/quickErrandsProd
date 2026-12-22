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
  UpdateCatalogOptionGroupDto,
  UpdateCatalogOptionDto,
} from "./dto/catalog.dto";

/**
 * Group rules: isRequired is equivalent to min >= 1. When only isRequired is given, min follows it
 * (required -> at least 1, optional -> 0); contradictions and min > max are rejected.
 */
export function resolveGroupRules(
  minInput: number | undefined,
  max: number,
  isRequired: boolean | undefined,
  currentMin: number,
): { min: number; max: number } {
  let min = minInput ?? currentMin;
  if (minInput === undefined && isRequired === true && min < 1) min = 1;
  if (minInput === undefined && isRequired === false) min = 0;
  if (isRequired === true && min < 1) throw new BadRequestException("A required group needs a minimum of at least 1");
  if (isRequired === false && min > 0) throw new BadRequestException("An optional group must have a minimum of 0");
  if (min > max) throw new BadRequestException("Minimum choices cannot be greater than maximum choices");
  return { min, max };
}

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

    const vendor = await this.vendorRepo.findOne({ where: { slug: vendorIdOrSlug } });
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
      .addOrderBy("group.sort_order", "ASC")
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

    const { min, max } = resolveGroupRules(
      dto.minSelections ?? dto.minSelectable,
      dto.maxSelections ?? dto.maxSelectable ?? 1,
      dto.isRequired,
      0,
    );

    const group = this.groupRepo.create({
      catalogItemId: itemId,
      name: dto.name.trim(),
      minSelectable: min,
      maxSelectable: max,
      sortOrder: dto.sortOrder ?? 0,
    });

    const saved = await this.groupRepo.save(group);
    CatalogOptionGroup.prototype.deriveRequired.call(saved);
    return saved;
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

  async updateOptionGroup(vendorId: string, groupId: string, dto: UpdateCatalogOptionGroupDto): Promise<CatalogOptionGroup> {
    const group = await this.findVendorGroup(vendorId, groupId);
    const { min, max } = resolveGroupRules(dto.minSelections, dto.maxSelections ?? group.maxSelectable, dto.isRequired, group.minSelectable);

    if (dto.name !== undefined) group.name = dto.name.trim();
    if (dto.sortOrder !== undefined) group.sortOrder = dto.sortOrder;
    group.minSelectable = min;
    group.maxSelectable = max;
    const { options: _omit, catalogItem: _item, ...columns } = group;
    const saved = await this.groupRepo.save(columns as CatalogOptionGroup);
    Object.assign(group, saved);
    CatalogOptionGroup.prototype.deriveRequired.call(group);
    return group;
  }

  /**
   * Hard delete (options cascade). Safe for history: order lines snapshot option names and prices, and an
   * open quote that used the group is re-priced at checkout, so the buyer is asked to review the cart.
   */
  async deleteOptionGroup(vendorId: string, groupId: string): Promise<void> {
    const group = await this.findVendorGroup(vendorId, groupId);
    await this.groupRepo.delete({ id: group.id });
  }

  async updateOption(vendorId: string, optionId: string, dto: UpdateCatalogOptionDto): Promise<CatalogOption> {
    const option = await this.findVendorOption(vendorId, optionId);
    if (dto.name !== undefined) option.name = dto.name.trim();
    if (dto.priceDeltaKobo !== undefined) option.priceDeltaKobo = dto.priceDeltaKobo;
    if (dto.isAvailable !== undefined) option.isAvailable = dto.isAvailable;
    const { group: _group, ...columns } = option;
    return this.optionRepo.save(columns as CatalogOption);
  }

  /** Refuses to leave a group with fewer choices than its minimum (the item would become unorderable). */
  async deleteOption(vendorId: string, optionId: string): Promise<void> {
    const option = await this.findVendorOption(vendorId, optionId);
    const remaining = (await this.optionRepo.count({ where: { groupId: option.groupId } })) - 1;
    if (remaining < option.group.minSelectable) {
      throw new BadRequestException(`"${option.group.name}" needs at least ${option.group.minSelectable} choices; lower its minimum first`);
    }
    await this.optionRepo.delete({ id: option.id });
  }

  private async findVendorGroup(vendorId: string, groupId: string): Promise<CatalogOptionGroup> {
    const resolvedVendorId = await this.resolveVendorId(vendorId);
    const group = await this.groupRepo.findOne({ where: { id: groupId }, relations: ["catalogItem", "options"] });
    if (!group || group.catalogItem?.vendorId !== resolvedVendorId) {
      throw new NotFoundException(`Option group ${groupId} not found for vendor`);
    }
    return group;
  }

  private async findVendorOption(vendorId: string, optionId: string): Promise<CatalogOption> {
    const resolvedVendorId = await this.resolveVendorId(vendorId);
    const option = await this.optionRepo.findOne({ where: { id: optionId }, relations: ["group", "group.catalogItem"] });
    if (!option || option.group?.catalogItem?.vendorId !== resolvedVendorId) {
      throw new NotFoundException(`Option ${optionId} not found for vendor`);
    }
    return option;
  }
}
