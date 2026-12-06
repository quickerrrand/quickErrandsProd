import { Repository } from "typeorm";
import { CatalogItem } from "./entities/catalog-item.entity";
import { CatalogOptionGroup } from "./entities/catalog-option-group.entity";
import { CatalogOption } from "./entities/catalog-option.entity";
import { Vendor } from "../vendors/entities/vendor.entity";
import { CreateCatalogItemDto, UpdateCatalogItemDto, CreateCatalogOptionGroupDto, CreateCatalogOptionDto } from "./dto/catalog.dto";
export declare class CatalogService {
    private readonly itemRepo;
    private readonly groupRepo;
    private readonly optionRepo;
    private readonly vendorRepo;
    constructor(itemRepo: Repository<CatalogItem>, groupRepo: Repository<CatalogOptionGroup>, optionRepo: Repository<CatalogOption>, vendorRepo: Repository<Vendor>);
    private resolveVendorId;
    getCatalog(vendorIdOrSlug: string, includeUnavailable?: boolean): Promise<CatalogItem[]>;
    addItem(vendorId: string, dto: CreateCatalogItemDto): Promise<CatalogItem>;
    updateItem(vendorId: string, itemId: string, dto: UpdateCatalogItemDto): Promise<CatalogItem>;
    deleteItem(vendorId: string, itemId: string): Promise<void>;
    addOptionGroup(vendorId: string, itemId: string, dto: CreateCatalogOptionGroupDto): Promise<CatalogOptionGroup>;
    addOption(vendorId: string, groupId: string, dto: CreateCatalogOptionDto): Promise<CatalogOption>;
}
