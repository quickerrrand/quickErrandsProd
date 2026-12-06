import { describe, it, expect, vi, beforeEach } from "vitest";
import { BadRequestException, NotFoundException } from "@nestjs/common";
import { Repository } from "typeorm";
import { CatalogService } from "../src/modules/catalog/catalog.service";
import { CatalogItem } from "../src/modules/catalog/entities/catalog-item.entity";
import { CatalogOptionGroup } from "../src/modules/catalog/entities/catalog-option-group.entity";
import { CatalogOption } from "../src/modules/catalog/entities/catalog-option.entity";
import { Vendor } from "../src/modules/vendors/entities/vendor.entity";

describe("CatalogService", () => {
  let service: CatalogService;
  let itemRepo: Partial<Repository<CatalogItem>>;
  let groupRepo: Partial<Repository<CatalogOptionGroup>>;
  let optionRepo: Partial<Repository<CatalogOption>>;
  let vendorRepo: Partial<Repository<Vendor>>;

  beforeEach(() => {
    itemRepo = {
      findOne: vi.fn(),
      find: vi.fn(),
      save: vi.fn(),
      create: vi.fn(),
    };
    groupRepo = {
      findOne: vi.fn(),
      save: vi.fn(),
      create: vi.fn(),
    };
    optionRepo = {
      save: vi.fn(),
      create: vi.fn(),
    };
    vendorRepo = {
      findOne: vi.fn().mockResolvedValue({ id: "vendor-1", slug: "vendor-1" }),
    };

    service = new CatalogService(
      itemRepo as Repository<CatalogItem>,
      groupRepo as Repository<CatalogOptionGroup>,
      optionRepo as Repository<CatalogOption>,
      vendorRepo as Repository<Vendor>,
    );
  });

  it("should add catalog item with integer kobo price", async () => {
    (vendorRepo.findOne as any).mockResolvedValue({ id: "vendor-1" });
    (itemRepo.create as any).mockImplementation((dto: any) => ({ ...dto, id: "item-1" }));
    (itemRepo.save as any).mockImplementation(async (item: any) => item);

    const result = await service.addItem("vendor-1", {
      name: "Jollof Rice Special",
      description: "Smoky party jollof with fried plantain",
      priceKobo: 250000, // 2,500 NGN in Kobo
      imageUrl: "https://cdn.quickerrand.app/catalog/jollof.png",
    });

    expect(result).toHaveProperty("id", "item-1");
    expect(result.priceKobo).toBe(250000);
    expect(result.isAvailable).toBe(true);
  });

  it("should reject negative price with BadRequestException", async () => {
    (vendorRepo.findOne as any).mockResolvedValue({ id: "vendor-1" });

    await expect(
      service.addItem("vendor-1", {
        name: "Invalid Item",
        priceKobo: -500,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it("should reject option group when minSelectable > maxSelectable", async () => {
    (itemRepo.findOne as any).mockResolvedValue({ id: "item-1", vendorId: "vendor-1" });

    await expect(
      service.addOptionGroup("vendor-1", "item-1", {
        name: "Protein Choices",
        minSelectable: 3,
        maxSelectable: 1,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it("should add option with price delta", async () => {
    (groupRepo.findOne as any).mockResolvedValue({
      id: "group-1",
      catalogItem: { vendorId: "vendor-1" },
    });
    (optionRepo.create as any).mockImplementation((dto: any) => ({ ...dto, id: "opt-1" }));
    (optionRepo.save as any).mockImplementation(async (opt: any) => opt);

    const result = await service.addOption("vendor-1", "group-1", {
      name: "Extra Fried Beef",
      priceDeltaKobo: 60000, // +600 NGN
    });

    expect(result).toHaveProperty("id", "opt-1");
    expect(result.priceDeltaKobo).toBe(60000);
  });
});
