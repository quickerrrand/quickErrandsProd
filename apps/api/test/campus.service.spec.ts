import { describe, it, expect, beforeEach, vi } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { BadRequestException, NotFoundException } from "@nestjs/common";
import { CampusService } from "../src/modules/campus/campus.service";

describe("CampusService & PostGIS Spatial Geofencing", () => {
  let campusService: CampusService;

  const mockCampusRepo = {
    find: vi.fn(),
    findOne: vi.fn(),
    query: vi.fn(),
  };

  const mockSavedLocationRepo = {
    find: vi.fn(),
    save: vi.fn(),
    create: vi.fn(),
    delete: vi.fn(),
    manager: {} as any,
  };
  const em = {
    findOne: vi.fn(),
    query: vi.fn(),
    update: vi.fn(),
    create: vi.fn((_e: unknown, v: unknown) => v),
    save: vi.fn(async (_e: unknown, v: unknown) => v),
  };
  mockSavedLocationRepo.manager.transaction = vi.fn(async (cb: any) => cb(em));

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CampusService,
        {
          provide: "CampusRepository",
          useValue: mockCampusRepo,
        },
        {
          provide: "ServiceZoneRepository",
          useValue: { find: vi.fn() },
        },
        {
          provide: "SavedLocationRepository",
          useValue: mockSavedLocationRepo,
        },
      ],
    }).compile();

    campusService = module.get<CampusService>(CampusService);
  });

  it("lists active campuses", async () => {
    mockCampusRepo.find.mockResolvedValue([
      { id: "1", name: "ABU Samaru Main Campus", code: "ABU_SAMARU", isActive: true },
      { id: "2", name: "ABU Kongo Campus", code: "ABU_KONGO", isActive: true },
    ]);

    const result = await campusService.listCampuses();
    expect(result).toHaveLength(2);
    expect(result[0].code).toBe("ABU_SAMARU");
  });

  it("retrieves curated landmarks for ABU Samaru", async () => {
    const landmarks = await campusService.getLandmarks("ABU_SAMARU");
    expect(landmarks.length).toBeGreaterThan(0);
    expect(landmarks.some((l) => l.name.includes("Danfodio Hall"))).toBe(true);
    expect(landmarks.some((l) => l.name.includes("Kashim Ibrahim Library"))).toBe(true);
  });

  it("locates campus by GPS coordinates using PostGIS containment", async () => {
    mockCampusRepo.query.mockResolvedValue([
      { id: "1", name: "ABU Samaru Main Campus", code: "ABU_SAMARU" },
    ]);

    // Near Senate Building, Samaru Main Campus: lat 11.152, lng 7.648
    const located = await campusService.locateCampus(11.152, 7.648);
    expect(located).not.toBeNull();
    expect(located?.code).toBe("ABU_SAMARU");
  });

  it("404s an unknown campus code instead of defaulting to Samaru", async () => {
    await expect(campusService.getLandmarks("NOPE")).rejects.toThrow(NotFoundException);
  });

  const loc = { label: "Room", campusId: "c1", addressText: "Room 14", latitude: 11.15, longitude: 7.65 };

  it("rejects saved locations outside the campus boundary or on inactive campuses", async () => {
    em.query.mockResolvedValueOnce([{ is_active: true, inside: false }]);
    await expect(campusService.createSavedLocation("acc", loc)).rejects.toThrow(BadRequestException);
    em.query.mockResolvedValueOnce([{ is_active: false, inside: true }]);
    await expect(campusService.createSavedLocation("acc", loc)).rejects.toThrow(NotFoundException);
  });

  it("keeps a single default per user by clearing the old one in the same transaction", async () => {
    em.query.mockResolvedValueOnce([{ is_active: true, inside: true }]);
    await campusService.createSavedLocation("acc", { ...loc, isDefault: true });
    expect(em.update).toHaveBeenCalledWith(expect.anything(), { accountId: "acc", isDefault: true }, { isDefault: false });
    expect(em.save).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ isDefault: true }));
  });

  describe("editing saved locations", () => {
    const existing = () => ({ id: "loc-1", accountId: "acc", campusId: "c1", label: "Room", isDefault: false, location: null });

    it("rejects moved coordinates outside the location's campus and only touches the caller's own rows", async () => {
      em.findOne.mockResolvedValueOnce(existing());
      em.query.mockResolvedValueOnce([{ is_active: true, inside: false }]);
      await expect(campusService.updateSavedLocation("acc", "loc-1", { latitude: 9.0, longitude: 7.4 })).rejects.toThrow(BadRequestException);
      expect(em.query).toHaveBeenLastCalledWith(expect.any(String), ["c1", 7.4, 9.0]);
      expect(em.findOne).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ where: { id: "loc-1", accountId: "acc" } }));

      em.findOne.mockResolvedValueOnce(null);
      await expect(campusService.updateSavedLocation("other", "loc-1", { label: "x" })).rejects.toThrow(NotFoundException);
      await expect(campusService.updateSavedLocation("acc", "loc-1", { latitude: 9.0 })).rejects.toThrow(/together/);
    });

    it("updates label and coordinates inside the campus", async () => {
      em.findOne.mockResolvedValueOnce(existing());
      em.query.mockResolvedValueOnce([{ is_active: true, inside: true }]);
      const saved = await campusService.updateSavedLocation("acc", "loc-1", { label: " Hostel ", latitude: 11.15, longitude: 7.65 });
      expect(saved).toMatchObject({ label: "Hostel", location: { type: "Point", coordinates: [7.65, 11.15] } });
    });

    it("sets a single default in one transaction", async () => {
      em.update.mockClear();
      em.findOne.mockResolvedValueOnce(existing());
      const saved = await campusService.setDefaultSavedLocation("acc", "loc-1");
      expect(em.update).toHaveBeenCalledWith(expect.anything(), { accountId: "acc", isDefault: true }, { isDefault: false });
      expect(saved.isDefault).toBe(true);
    });
  });
});
