import {
  Injectable,
  Optional,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { EntityManager, Repository } from "typeorm";
import * as argon2 from "argon2";
import { Vendor, VendorCategory, VendorStatus } from "./entities/vendor.entity";
import { VendorHours } from "./entities/vendor-hours.entity";
import { VendorMember, VendorMemberRole, VENDOR_ROLE_PERMISSIONS } from "./entities/vendor-member.entity";
import { Campus } from "../campus/entities/campus.entity";
import { AccountRole, AccountRoleType } from "../auth/entities/account-role.entity";
import { Account } from "../auth/entities/account.entity";
import { isOpenAt } from "./opening-hours";
import { PaystackService } from "../payments/paystack.service";
import { savePayoutAccount, verifyBankAccount } from "../payouts/payout-accounts";
import { enqueuePayoutAccountChanged } from "../notifications/notification-intents";
import {
  ChangeBankAccountDto,
  CreateVendorDto,
  UpdateVendorDto,
  VendorHoursItemDto,
} from "./dto/vendor.dto";

export const PAYOUT_HOLD_AFTER_BANK_CHANGE_MS = 48 * 60 * 60 * 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Gas sells only behind the compliance flag; pharmacy is out of MVP scope entirely. */
export function assertCategoryEnabled(category: VendorCategory | string): void {
  if (category === VendorCategory.PHARMACY) {
    throw new ForbiddenException("Pharmacy is not available on QuickErrand");
  }
  if (category === VendorCategory.COOKING_GAS && process.env.ENABLE_GAS_SERVICE !== "true") {
    throw new ForbiddenException("Cooking gas refill is not available until safety approval is complete");
  }
}

/** True while vendor payouts must be held because the bank account changed in the last 48h. */
export function isPayoutHeld(vendor: Pick<Vendor, "bankAccountChangedAt">, now = new Date()): boolean {
  const changed = vendor.bankAccountChangedAt ? new Date(vendor.bankAccountChangedAt).getTime() : 0;
  return changed > 0 && now.getTime() - changed < PAYOUT_HOLD_AFTER_BANK_CHANGE_MS;
}

/**
 * Resolves the caller's role in a vendor and checks a permission. The owner is always OWNER even
 * if the membership row is missing (vendors created before memberships existed).
 */
export async function resolveVendorMember(
  em: EntityManager,
  vendorId: string,
  accountId: string,
  permission?: string,
): Promise<{ vendor: Vendor; role: VendorMemberRole; permissions: string[] }> {
  if (!UUID_RE.test(vendorId)) throw new NotFoundException("Vendor not found");
  const vendor = await em.findOne(Vendor, { where: { id: vendorId } });
  if (!vendor) throw new NotFoundException("Vendor not found");
  let role: VendorMemberRole | undefined = vendor.ownerId === accountId ? "OWNER" : undefined;
  if (!role) {
    const member = await em.findOne(VendorMember, { where: { vendorId, accountId } });
    role = member?.role;
  }
  if (!role) throw new ForbiddenException("You are not a member of this vendor");
  const permissions = VENDOR_ROLE_PERMISSIONS[role];
  if (permission && !permissions.includes(permission)) {
    throw new ForbiddenException(`Your vendor role (${role}) cannot perform this action`);
  }
  return { vendor, role, permissions };
}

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
    @Optional()
    private readonly paystack?: PaystackService,
  ) {}

  /** Any user may apply; the vendor starts PENDING and closed, and cannot sell until an admin approves it. */
  async createVendor(ownerId: string, dto: CreateVendorDto): Promise<Vendor> {
    assertCategoryEnabled(dto.category);
    // Compliance documents must be this applicant's own private VENDOR_DOCUMENT uploads.
    for (const doc of dto.documents ?? []) {
      if (!doc.key.startsWith(`VENDOR_DOCUMENT/${ownerId}/`) || doc.key.includes("..")) {
        throw new BadRequestException("Vendor documents must be your own VENDOR_DOCUMENT uploads");
      }
    }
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
      location: { type: "Point", coordinates: [dto.longitude, dto.latitude] },
      isOpen: false,
      autoAcceptOrders: dto.autoAcceptOrders ?? false,
      status: VendorStatus.PENDING,
      isVerified: false,
      documents: (dto.documents ?? []).map((d) => ({ type: d.type, key: d.key })),
      acceptedTermsVersion: dto.acceptedTermsVersion,
    });

    const savedVendor = await this.vendorRepo.save(vendor);

    // Seed default hours (Monday to Sunday 08:00 - 21:00, Africa/Lagos)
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
    await this.vendorRepo.manager.save(VendorMember, { vendorId: savedVendor.id, accountId: ownerId, role: "OWNER" });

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

    if (dto.isOpen === true && vendor.status !== VendorStatus.APPROVED) {
      throw new ForbiddenException("Your store must be approved before it can open for orders");
    }

    if (dto.name !== undefined) vendor.name = dto.name;
    if (dto.description !== undefined) vendor.description = dto.description;
    if (dto.addressText !== undefined) vendor.addressText = dto.addressText;
    if (dto.phone !== undefined) vendor.phone = dto.phone;
    if (dto.logoUrl !== undefined) vendor.logoUrl = dto.logoUrl;
    if (dto.bannerUrl !== undefined) vendor.bannerUrl = dto.bannerUrl;
    if (dto.isOpen !== undefined) vendor.isOpen = dto.isOpen;
    if (dto.autoAcceptOrders !== undefined) vendor.autoAcceptOrders = dto.autoAcceptOrders;
    if (dto.packagingFeeKobo !== undefined) vendor.packagingFeeKobo = dto.packagingFeeKobo;

    if (dto.latitude !== undefined && dto.longitude !== undefined) {
      vendor.location = { type: "Point", coordinates: [dto.longitude, dto.latitude] };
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

  /** Public storefront lookup: only approved vendors are visible. */
  async getVendorById(idOrSlug: string): Promise<Vendor & { isOpenNow: boolean }> {
    const vendor = await this.vendorRepo.findOne({
      where: UUID_RE.test(idOrSlug)
        ? { id: idOrSlug, status: VendorStatus.APPROVED }
        : { slug: idOrSlug, status: VendorStatus.APPROVED },
      relations: ["hours"],
    });
    if (!vendor) {
      throw new NotFoundException(`Vendor with id or slug ${idOrSlug} not found`);
    }
    return this.withPublicFields(vendor);
  }

  async listVendors(
    campusId: string,
    category?: VendorCategory,
    search?: string,
  ): Promise<Array<Vendor & { isOpenNow: boolean }>> {
    const qb = this.vendorRepo
      .createQueryBuilder("vendor")
      .leftJoinAndSelect("vendor.hours", "hours")
      .where("vendor.campus_id = :campusId", { campusId })
      .andWhere("vendor.status = :approved", { approved: VendorStatus.APPROVED });

    if (category) {
      qb.andWhere("vendor.category = :category", { category });
    }

    if (search) {
      qb.andWhere("(vendor.name ILIKE :search OR vendor.description ILIKE :search)", {
        search: `%${search.replace(/[%_\\]/g, "\\$&")}%`,
      });
    }

    // take() with joins needs entity property paths, not column names (else TypeORM throws on databaseName).
    qb.orderBy("vendor.isOpen", "DESC").addOrderBy("vendor.name", "ASC").take(100);

    return (await qb.getMany()).map((v) => this.withPublicFields(v));
  }

  /** `GET /vendors/:id/me` — the caller's role and permissions in this vendor. */
  async getMembership(vendorId: string, accountId: string): Promise<{ role: VendorMemberRole; permissions: string[] }> {
    const { role, permissions } = await resolveVendorMember(this.vendorRepo.manager, vendorId, accountId);
    return { role, permissions };
  }

  /**
   * Owner-only, password re-authenticated bank change. The account is verified with the bank (Paystack
   * resolve) and registered as a transfer recipient; only bank code, last 4 digits and the bank-verified
   * name are stored. Payouts are held for 48h and the owner is notified (outbox) so a hijacked session
   * can't drain earnings silently.
   */
  async changeBankAccount(vendorId: string, accountId: string, dto: ChangeBankAccountDto): Promise<Vendor> {
    const manager = this.vendorRepo.manager;
    const { vendor: current } = await resolveVendorMember(manager, vendorId, accountId, "payouts:write");
    const account = await manager
      .createQueryBuilder(Account, "a")
      .addSelect("a.passwordHash")
      .where("a.id = :id", { id: accountId })
      .getOne();
    const ok = account?.passwordHash ? await argon2.verify(account.passwordHash, dto.password).catch(() => false) : false;
    if (!ok) throw new UnauthorizedException("Password confirmation failed");

    // Network calls happen before the transaction so no row lock is held while Paystack answers.
    if (!this.paystack) throw new Error("PaystackService is not available");
    const verified = await verifyBankAccount(
      this.paystack,
      dto.bankCode,
      dto.accountNumber,
      current.name,
      account?.fullName,
    );

    return manager.transaction(async (em) => {
      const vendor = await em.findOne(Vendor, { where: { id: vendorId }, lock: { mode: "pessimistic_write" } });
      if (!vendor) throw new NotFoundException("Vendor not found");
      vendor.bankCode = dto.bankCode;
      vendor.bankAccountLast4 = dto.accountNumber.slice(-4);
      vendor.bankAccountChangedAt = new Date();
      const saved = await em.save(vendor);
      await savePayoutAccount(em, "VENDOR", vendor.id, { bankCode: dto.bankCode, accountNumber: dto.accountNumber, ...verified });
      await enqueuePayoutAccountChanged(em, vendor.ownerId, {
        vendorId: vendor.id,
        accountLast4: saved.bankAccountLast4!,
        payoutsHeldUntil: new Date(saved.bankAccountChangedAt!.getTime() + PAYOUT_HOLD_AFTER_BANK_CHANGE_MS).toISOString(),
      });
      return Object.assign(saved, { bankAccountName: verified.accountName, bankAccountNameMatches: verified.nameMatches });
    });
  }

  isVendorOpenAt(hours: VendorHours[], date: Date): boolean {
    return isOpenAt(hours, date);
  }

  private withPublicFields(vendor: Vendor): Vendor & { isOpenNow: boolean } {
    const isOpenNow = vendor.status === VendorStatus.APPROVED && vendor.isOpen && isOpenAt(vendor.hours || [], new Date());
    // Public storefronts never expose compliance documents or payout details.
    const { documents: _d, bankCode: _b, bankAccountLast4: _l, bankAccountChangedAt: _c, ...pub } = vendor;
    return { ...(pub as Vendor), isOpenNow };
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

      // close < open is an overnight range (e.g. 18:00-02:00); identical times are ambiguous.
      if (!hour.isClosed && this.asComparableTime(hour.openTime) === this.asComparableTime(hour.closeTime)) {
        throw new BadRequestException("Opening and closing times must differ");
      }
    }
  }

  private asComparableTime(value: string): string {
    return value.length === 5 ? `${value}:00` : value;
  }
}
