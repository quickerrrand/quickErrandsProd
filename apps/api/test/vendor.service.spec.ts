import { describe, it, expect, vi, beforeEach } from "vitest";
import { BadRequestException, NotFoundException } from "@nestjs/common";
import { EntityManager, Repository } from "typeorm";
import { VendorService } from "../src/modules/vendors/vendor.service";
import { Vendor, VendorCategory } from "../src/modules/vendors/entities/vendor.entity";
import { VendorHours } from "../src/modules/vendors/entities/vendor-hours.entity";
import { Campus } from "../src/modules/campus/entities/campus.entity";
import { AccountRole, AccountRoleType } from "../src/modules/auth/entities/account-role.entity";

describe("VendorService", () => {
  let service: VendorService;
  let vendorRepo: Partial<Repository<Vendor>>;
  let hoursRepo: Partial<Repository<VendorHours>>;
  let hoursManager: Partial<EntityManager>;
  let campusRepo: Partial<Repository<Campus>>;
  let roleRepo: Partial<Repository<AccountRole>>;

  beforeEach(() => {
    vendorRepo = {
      findOne: vi.fn(),
      find: vi.fn(),
      save: vi.fn(),
      create: vi.fn(),
    };
    hoursRepo = {
      find: vi.fn(),
      save: vi.fn(),
      delete: vi.fn(),
    };
    hoursManager = {
      transaction: vi.fn(async (callback) => callback(hoursManager as EntityManager)),
      findOne: vi.fn(),
      delete: vi.fn(),
      create: vi.fn((_entity, value) => value),
      save: vi.fn(async (_entity, value) => value),
    };
    (hoursRepo as any).manager = hoursManager;
    campusRepo = {
      findOne: vi.fn(),
    };
    roleRepo = {
      findOne: vi.fn(),
      save: vi.fn(),
      create: vi.fn(),
    };

    service = new VendorService(
      vendorRepo as Repository<Vendor>,
      hoursRepo as Repository<VendorHours>,
      campusRepo as Repository<Campus>,
      roleRepo as Repository<AccountRole>,
    );
  });

  it("should create a vendor with slug and ensure VENDOR_OWNER role", async () => {
    (campusRepo.findOne as any).mockResolvedValue({ id: "campus-1", isActive: true });
    (vendorRepo.findOne as any).mockResolvedValue(null); // No slug collision
    (vendorRepo.create as any).mockImplementation((dto: any) => ({ ...dto, id: "vendor-1" }));
    (vendorRepo.save as any).mockImplementation(async (v: any) => v);
    (roleRepo.findOne as any).mockResolvedValue(null);
    (roleRepo.create as any).mockImplementation((r: any) => r);
    (roleRepo.save as any).mockResolvedValue({});

    const result = await service.createVendor("owner-uuid", {
      campusId: "campus-1",
      name: "Mama Cass Canteen",
      category: VendorCategory.FOOD_AND_DRINKS,
      addressText: "Near Architecture Block, Samaru",
      latitude: 11.152,
      longitude: 7.649,
      phone: "+2348011223344",
      description: "Traditional local dishes and snacks",
    });

    expect(result).toHaveProperty("id", "vendor-1");
    expect(result.slug).toMatch(/^mama-cass-canteen/);
    expect(roleRepo.save).toHaveBeenCalled();
  });

  it("should reject creation if campus is not found or inactive", async () => {
    (campusRepo.findOne as any).mockResolvedValue(null);

    await expect(
      service.createVendor("owner-uuid", {
        campusId: "invalid-campus",
        name: "Test Store",
        category: VendorCategory.GROCERIES_AND_SHOPS,
        addressText: "Somewhere",
        latitude: 11.1,
        longitude: 7.6,
        phone: "+2348000000000",
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it("should calculate whether vendor is currently open", () => {
    // Construct mock hours: Sunday (0) open 08:00 to 20:00
    const hours: VendorHours[] = [
      {
        id: "h1",
        vendorId: "v1",
        dayOfWeek: 0,
        openTime: "08:00:00",
        closeTime: "20:00:00",
        isClosed: false,
        vendor: {} as any,
      },
    ];

    // Sunday at 12:00
    const sundayNoon = new Date("2026-11-01T12:00:00Z"); // Nov 1 2026 is Sunday
    const isOpen = service.isVendorOpenAt(hours, sundayNoon);
    expect(isOpen).toBe(true);

    // Sunday at 23:00
    const sundayNight = new Date("2026-11-01T23:00:00Z");
    const isClosedAtNight = service.isVendorOpenAt(hours, sundayNight);
    expect(isClosedAtNight).toBe(false);
  });

  it("lists only the authenticated owner's businesses", async () => {
    (vendorRepo.find as any).mockResolvedValue([{ id: "vendor-1", ownerId: "owner-1" }]);

    await expect(service.listOwnedVendors("owner-1")).resolves.toEqual([
      expect.objectContaining({ ownerId: "owner-1" }),
    ]);
    expect(vendorRepo.find).toHaveBeenCalledWith(expect.objectContaining({ where: { ownerId: "owner-1" } }));
  });

  it("rejects duplicate days and invalid open-close ranges before replacing hours", async () => {
    await expect(service.setOperatingHours("vendor-1", [
      { dayOfWeek: 1, openTime: "09:00", closeTime: "09:00" },
    ])).rejects.toThrow(BadRequestException);
    await expect(service.setOperatingHours("vendor-1", [
      { dayOfWeek: 1, openTime: "08:00", closeTime: "17:00" },
      { dayOfWeek: 1, openTime: "09:00", closeTime: "18:00" },
    ])).rejects.toThrow(BadRequestException);
  });

  it("replaces valid operating hours inside one transaction", async () => {
    (hoursManager.findOne as any).mockResolvedValue({ id: "vendor-1" });

    await service.setOperatingHours("vendor-1", [
      { dayOfWeek: 1, openTime: "08:00", closeTime: "17:00" },
    ]);

    expect(hoursManager.transaction).toHaveBeenCalledOnce();
    expect(hoursManager.delete).toHaveBeenCalledWith(VendorHours, { vendorId: "vendor-1" });
    expect(hoursManager.save).toHaveBeenCalled();
  });
});
