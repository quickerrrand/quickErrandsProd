import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { Vendor, VendorCategory } from "./entities/vendor.entity";
import { VendorHours } from "./entities/vendor-hours.entity";
import { Campus } from "../campus/entities/campus.entity";
import { AccountRole, AccountRoleType } from "../auth/entities/account-role.entity";
import {
  CreateVendorDto,
  UpdateVendorDto,
  VendorHoursItemDto,
} from "./dto/vendor.dto";

@Injectable()
export class VendorService {
  constructor(
    @InjectRepository(Vendor)
    private readonly vendorRepo: Repository<Vendor>,
    @InjectRepository(VendorHours)
    private readonly hoursRepo: Repository<VendorHours>,
    @InjectRepository(Campus)
    private readonly campusRepo: Repository<Campus>,
    @InjectRepository(AccountRole)
    private readonly roleRepo: Repository<AccountRole>,
  ) {}

  async createVendor(ownerId: string, dto: CreateVendorDto): Promise<Vendor> {
    const campus = await this.campusRepo.findOne({
      where: { id: dto.campusId, isActive: true },
    });
    if (!campus) {
      throw new NotFoundException(`Campus ${dto.campusId} not found or inactive`);
    }

    const baseSlug = dto.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");

    let slug = baseSlug;
    const existing = await this.vendorRepo.findOne({ where: { slug } });
    if (existing) {
      slug = `${baseSlug}-${Math.random().toString(36).substring(2, 7)}`;
    }

    const vendor = this.vendorRepo.create({
      ownerId,
      campusId: dto.campusId,
      name: dto.name,
      slug,
      category: dto.category,
      description: dto.description,
      addressText: dto.addressText,
      phone: dto.phone,
      logoUrl: dto.logoUrl,
      bannerUrl: dto.bannerUrl,
      location: () => `ST_SetSRID(ST_MakePoint(${dto.longitude}, ${dto.latitude}), 4326)`,
      isOpen: true,
      autoAcceptOrders: dto.autoAcceptOrders ?? false,
      isVerified: false,
    });

    const savedVendor = await this.vendorRepo.save(vendor);

    // Seed default hours (Monday to Sunday 08:00 - 21:00)
    const defaultHours: Partial<VendorHours>[] = [];
    for (let day = 0; day <= 6; day++) {
      defaultHours.push({
        vendorId: savedVendor.id,
        dayOfWeek: day,
        openTime: "08:00:00",
        closeTime: "21:00:00",
        isClosed: false,
      });
    }
    await this.hoursRepo.save(defaultHours);

    // Grant VENDOR_OWNER role to owner if not already granted
    const existingRole = await this.roleRepo.findOne({
      where: { accountId: ownerId, role: AccountRoleType.VENDOR_OWNER },
    });
    if (!existingRole) {
      const newRole = this.roleRepo.create({
        accountId: ownerId,
        role: AccountRoleType.VENDOR_OWNER,
      });
      await this.roleRepo.save(newRole);
    }

    return savedVendor;
  }

  async updateVendor(vendorId: string, dto: UpdateVendorDto): Promise<Vendor> {
    const vendor = await this.vendorRepo.findOne({ where: { id: vendorId } });
    if (!vendor) {
      throw new NotFoundException(`Vendor with id ${vendorId} not found`);
    }

    if (dto.name !== undefined) vendor.name = dto.name;
    if (dto.description !== undefined) vendor.description = dto.description;
    if (dto.addressText !== undefined) vendor.addressText = dto.addressText;
    if (dto.phone !== undefined) vendor.phone = dto.phone;
    if (dto.logoUrl !== undefined) vendor.logoUrl = dto.logoUrl;
    if (dto.bannerUrl !== undefined) vendor.bannerUrl = dto.bannerUrl;
    if (dto.isOpen !== undefined) vendor.isOpen = dto.isOpen;
    if (dto.autoAcceptOrders !== undefined) vendor.autoAcceptOrders = dto.autoAcceptOrders;

    if (dto.latitude !== undefined && dto.longitude !== undefined) {
      vendor.location = () => `ST_SetSRID(ST_MakePoint(${dto.longitude}, ${dto.latitude}), 4326)`;
    }

    return this.vendorRepo.save(vendor);
  }

  async setOperatingHours(vendorId: string, hours: VendorHoursItemDto[]): Promise<VendorHours[]> {
    this.validateOperatingHours(hours);

    // A replacement must never leave a store with no hours if the insert fails.
    return this.hoursRepo.manager.transaction(async (manager) => {
      const vendor = await manager.findOne(Vendor, { where: { id: vendorId } });
      if (!vendor) {
        throw new NotFoundException(`Vendor with id ${vendorId} not found`);
      }

      await manager.delete(VendorHours, { vendorId });
      const newHours = hours.map((hour) =>
        manager.create(VendorHours, {
          vendorId,
          dayOfWeek: hour.dayOfWeek,
          openTime: hour.openTime,
          closeTime: hour.closeTime,
          isClosed: hour.isClosed ?? false,
        }),
      );
      return manager.save(VendorHours, newHours);
    });
  }

  async listOwnedVendors(ownerId: string): Promise<Vendor[]> {
    return this.vendorRepo.find({
      where: { ownerId },
      relations: ["hours"],
      order: { createdAt: "DESC" },
    });
  }

  async getVendorById(idOrSlug: string): Promise<Vendor & { isOpenNow: boolean }> {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrSlug);
    let normalizedSlug = idOrSlug;
    if (idOrSlug === "mamat-kitchen" || idOrSlug === "mamat") normalizedSlug = "mama-iya-delicacies";
    if (idOrSlug === "samaru-provisions" || idOrSlug === "samaru") normalizedSlug = "samaru-fresh-mart";
    if (idOrSlug === "wellcare") normalizedSlug = "wellcare-campus-pharmacy";
    if (idOrSlug === "green-cross") normalizedSlug = "green-cross-health";
    if (idOrSlug === "unity") normalizedSlug = "unity-care-pharmacy";
    if (
      idOrSlug === "samaru-gas" ||
      idOrSlug === "abu-gas-depot-samaru" ||
      idOrSlug === "kongo-gas-depot" ||
      idOrSlug === "safe-gas" ||
      idOrSlug === "VD-404"
    ) {
      normalizedSlug = "samaru-gas";
    }

    const vendor = await this.vendorRepo.findOne({
      where: isUuid ? { id: idOrSlug } : [{ slug: idOrSlug }, { slug: normalizedSlug }],
      relations: ["hours"],
    });
    if (!vendor) {
      throw new NotFoundException(`Vendor with id or slug ${idOrSlug} not found`);
    }

    const isOpenNow = vendor.isOpen && this.isVendorOpenAt(vendor.hours || [], new Date());
    return {
      ...vendor,
      isOpenNow,
    };
  }

  async listVendors(
    campusId: string,
    category?: VendorCategory,
    search?: string,
  ): Promise<Vendor[]> {
    const qb = this.vendorRepo
      .createQueryBuilder("vendor")
      .leftJoinAndSelect("vendor.hours", "hours")
      .where("vendor.campus_id = :campusId", { campusId });

    if (category) {
      qb.andWhere("vendor.category = :category", { category });
    }

    if (search) {
      qb.andWhere("(vendor.name ILIKE :search OR vendor.description ILIKE :search)", {
        search: `%${search}%`,
      });
    }

    qb.orderBy("vendor.is_verified", "DESC")
      .addOrderBy("vendor.is_open", "DESC")
      .addOrderBy("vendor.name", "ASC");

    return qb.getMany();
  }

  isVendorOpenAt(hours: VendorHours[], date: Date): boolean {
    const dayOfWeek = date.getDay(); // 0 = Sunday
    const dayHours = hours.find((h) => h.dayOfWeek === dayOfWeek);
    if (!dayHours || dayHours.isClosed) {
      return false;
    }

    // Format current time HH:MM:SS in UTC / local
    const hoursStr = String(date.getHours()).padStart(2, "0");
    const minutesStr = String(date.getMinutes()).padStart(2, "0");
    const secondsStr = String(date.getSeconds()).padStart(2, "0");
    const currentTime = `${hoursStr}:${minutesStr}:${secondsStr}`;

    return currentTime >= dayHours.openTime && currentTime <= dayHours.closeTime;
  }

  private validateOperatingHours(hours: VendorHoursItemDto[]): void {
    if (!hours.length) {
      throw new BadRequestException("Provide at least one operating-hours entry");
    }

    const seenDays = new Set<number>();
    for (const hour of hours) {
      if (seenDays.has(hour.dayOfWeek)) {
        throw new BadRequestException("Each day may have only one operating-hours entry");
      }
      seenDays.add(hour.dayOfWeek);

      if (!hour.isClosed && this.asComparableTime(hour.openTime) >= this.asComparableTime(hour.closeTime)) {
        throw new BadRequestException("Opening time must be earlier than closing time");
      }
    }
  }

  private asComparableTime(value: string): string {
    return value.length === 5 ? `${value}:00` : value;
  }
}
