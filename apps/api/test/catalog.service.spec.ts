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

  describe("option group / option edits", () => {
    const group = (over: any = {}) => ({
      id: "g1", name: "Protein", minSelectable: 1, maxSelectable: 1, sortOrder: 0,
      catalogItem: { id: "item-1", vendorId: "vendor-1" }, options: [{ id: "o1" }, { id: "o2" }], ...over,
    });
    beforeEach(() => {
      (groupRepo as any).save = vi.fn(async (g: any) => g);
      (groupRepo as any).delete = vi.fn();
      (optionRepo as any).findOne = vi.fn();
      (optionRepo as any).count = vi.fn();
      (optionRepo as any).delete = vi.fn();
      (optionRepo as any).save = vi.fn(async (o: any) => o);
    });

    it("validates rules: min <= max, required => min >= 1, optional => min 0", async () => {
      (groupRepo.findOne as any).mockResolvedValue(group());
      await expect(service.updateOptionGroup("vendor-1", "g1", { minSelections: 3, maxSelections: 2 })).rejects.toThrow(BadRequestException);
      await expect(service.updateOptionGroup("vendor-1", "g1", { isRequired: true, minSelections: 0 })).rejects.toThrow(/at least 1/);
      await expect(service.updateOptionGroup("vendor-1", "g1", { isRequired: false, minSelections: 1 })).rejects.toThrow(/minimum of 0/);
      const optional = await service.updateOptionGroup("vendor-1", "g1", { isRequired: false, maxSelections: 3, sortOrder: 2, name: " Extras " });
      expect(optional).toMatchObject({ name: "Extras", minSelectable: 0, maxSelectable: 3, sortOrder: 2, isRequired: false });
      (groupRepo.findOne as any).mockResolvedValue(group({ minSelectable: 0 }));
      await expect(service.updateOptionGroup("vendor-1", "g1", { isRequired: true })).resolves.toMatchObject({ minSelectable: 1, isRequired: true });
    });

    it("POST accepts contract names (and the legacy aliases) and returns the rule fields", async () => {
      (itemRepo.findOne as any).mockResolvedValue({ id: "item-1", vendorId: "vendor-1" });
      (groupRepo.create as any).mockImplementation((v: any) => v);
      const g = await service.addOptionGroup("vendor-1", "item-1", { name: "Drink", isRequired: true, maxSelections: 2, sortOrder: 3 } as any);
      expect(g).toMatchObject({ minSelectable: 1, maxSelectable: 2, minSelections: 1, maxSelections: 2, isRequired: true, sortOrder: 3 });
      await expect(service.addOptionGroup("vendor-1", "item-1", { name: "x", minSelectable: 0, maxSelectable: 1 } as any)).resolves.toMatchObject({ isRequired: false });
      await expect(service.addOptionGroup("vendor-1", "item-1", { name: "x", isRequired: true, minSelections: 0 } as any)).rejects.toThrow(BadRequestException);
    });

    it("scopes groups and options to the vendor", async () => {
      (groupRepo.findOne as any).mockResolvedValue(group({ catalogItem: { vendorId: "other" } }));
      await expect(service.deleteOptionGroup("vendor-1", "g1")).rejects.toThrow(NotFoundException);
      (optionRepo as any).findOne.mockResolvedValue({ id: "o1", group: { ...group(), catalogItem: { vendorId: "other" } } });
      await expect(service.updateOption("vendor-1", "o1", { name: "x" })).rejects.toThrow(NotFoundException);
    });

    it("updates option price/availability and refuses to drop a group below its minimum", async () => {
      (optionRepo as any).findOne.mockResolvedValue({ id: "o1", groupId: "g1", name: "Beef", priceDeltaKobo: 100, isAvailable: true, group: group() });
      await expect(service.updateOption("vendor-1", "o1", { priceDeltaKobo: 500, isAvailable: false })).resolves.toMatchObject({ priceDeltaKobo: 500, isAvailable: false });
      (optionRepo as any).count.mockResolvedValue(1);
      await expect(service.deleteOption("vendor-1", "o1")).rejects.toThrow(/lower its minimum/);
      (optionRepo as any).count.mockResolvedValue(2);
      await service.deleteOption("vendor-1", "o1");
      expect((optionRepo as any).delete).toHaveBeenCalledWith({ id: "o1" });
    });
  });
});
