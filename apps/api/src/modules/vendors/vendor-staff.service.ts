import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { ModuleRef } from "@nestjs/core";
import { InjectRepository } from "@nestjs/typeorm";
import { EntityManager, Not, Repository } from "typeorm";
import { Vendor } from "./entities/vendor.entity";
import { VendorMember, VendorMemberRole } from "./entities/vendor-member.entity";
import { resolveVendorMember } from "./vendor.service";
import { Account } from "../auth/entities/account.entity";
import { AccountRole, AccountRoleType } from "../auth/entities/account-role.entity";
import { AuditLog } from "../admin/entities/audit-log.entity";
import { TrackingGateway } from "../dispatch/tracking.gateway";
import { normalizeNigerianPhone } from "../../common/phone";

export type StaffRole = Exclude<VendorMemberRole, "OWNER">;

export interface VendorMemberView {
  id: string;
  accountId: string;
  fullName: string;
  phoneLast4: string;
  role: VendorMemberRole;
  createdAt: Date;
}

/**
 * Owner-managed vendor team. Access is re-checked from vendor_members on every request, so removing a
 * member takes effect on their next call; their live sockets are dropped so order rooms re-authorize.
 * OWNER rows cannot be changed or removed here, so a vendor can never lose its last owner.
 */
@Injectable()
export class VendorStaffService {
  constructor(
    @InjectRepository(Vendor)
    private readonly vendorRepo: Repository<Vendor>,
    private readonly moduleRef?: ModuleRef,
  ) {}

  async list(vendorId: string, actorId: string): Promise<VendorMemberView[]> {
    const em = this.vendorRepo.manager;
    await resolveVendorMember(em, vendorId, actorId, "staff:manage");
    const members = await em.find(VendorMember, { where: { vendorId }, order: { createdAt: "ASC" } });
    const accounts = members.length
      ? await em.find(Account, { where: members.map((m) => ({ id: m.accountId })) })
      : [];
    const byId = new Map(accounts.map((a) => [a.id, a]));
    return members.map((m) => this.toView(m, byId.get(m.accountId)));
  }

  async add(vendorId: string, actorId: string, phoneInput: string, role: StaffRole): Promise<VendorMemberView> {
    const phone = normalizeNigerianPhone(phoneInput);
    if (!phone) throw new BadRequestException("Enter a valid Nigerian mobile number");
    return this.vendorRepo.manager.transaction(async (em) => {
      const { vendor } = await resolveVendorMember(em, vendorId, actorId, "staff:manage");
      const account = await em.findOne(Account, { where: { phone } });
      if (!account || account.status !== "ACTIVE" || !account.isActive) {
        throw new NotFoundException({ code: "ACCOUNT_NOT_FOUND", message: "No active QuickErrand account uses that number" });
      }
      if (account.id === vendor.ownerId) throw new ConflictException("The owner is already on the team");
      if (await em.findOne(VendorMember, { where: { vendorId, accountId: account.id } })) {
        throw new ConflictException("That person is already on the team");
      }
      const member = await em.save(VendorMember, em.create(VendorMember, { vendorId, accountId: account.id, role }));
      if (!(await em.findOne(AccountRole, { where: { accountId: account.id, role: AccountRoleType.VENDOR_STAFF } }))) {
        await em.save(AccountRole, em.create(AccountRole, { accountId: account.id, role: AccountRoleType.VENDOR_STAFF, grantedBy: actorId }));
      }
      await this.audit(em, actorId, "VENDOR_MEMBER_ADDED", member.id, null, { vendorId, accountId: account.id, role });
      return this.toView(member, account);
    });
  }

  async changeRole(vendorId: string, actorId: string, memberId: string, role: StaffRole): Promise<VendorMemberView> {
    return this.vendorRepo.manager.transaction(async (em) => {
      await resolveVendorMember(em, vendorId, actorId, "staff:manage");
      const member = await this.findStaffMember(em, vendorId, memberId);
      const before = member.role;
      member.role = role;
      await em.save(VendorMember, member);
      await this.audit(em, actorId, "VENDOR_MEMBER_ROLE_CHANGED", member.id, { role: before }, { vendorId, accountId: member.accountId, role });
      return this.toView(member, (await em.findOne(Account, { where: { id: member.accountId } })) ?? undefined);
    });
  }

  async remove(vendorId: string, actorId: string, memberId: string): Promise<void> {
    const accountId = await this.vendorRepo.manager.transaction(async (em) => {
      await resolveVendorMember(em, vendorId, actorId, "staff:manage");
      const member = await this.findStaffMember(em, vendorId, memberId);
      await em.delete(VendorMember, { id: member.id });
      const otherStaffRows = await em.count(VendorMember, { where: { accountId: member.accountId, role: Not("OWNER") } });
      if (otherStaffRows === 0) await em.delete(AccountRole, { accountId: member.accountId, role: AccountRoleType.VENDOR_STAFF });
      await this.audit(em, actorId, "VENDOR_MEMBER_REMOVED", member.id, { vendorId, accountId: member.accountId, role: member.role }, null);
      return member.accountId;
    });
    this.disconnect(accountId);
  }

  private async findStaffMember(em: EntityManager, vendorId: string, memberId: string): Promise<VendorMember> {
    const member = await em.findOne(VendorMember, { where: { id: memberId, vendorId }, lock: { mode: "pessimistic_write" } });
    if (!member) throw new NotFoundException("Team member not found");
    const vendor = await em.findOne(Vendor, { where: { id: vendorId } });
    if (member.role === "OWNER" || member.accountId === vendor?.ownerId) {
      throw new BadRequestException("The owner cannot be changed or removed here; contact support to transfer ownership");
    }
    return member;
  }

  private audit(em: EntityManager, actorId: string, action: string, resourceId: string, beforeState: unknown, afterState: unknown) {
    return em.save(AuditLog, em.create(AuditLog, {
      actorId,
      actorRole: "VENDOR_OWNER",
      action,
      resourceType: "VENDOR_MEMBER",
      resourceId,
      beforeState,
      afterState,
    }));
  }

  private disconnect(accountId: string): void {
    try {
      this.moduleRef?.get(TrackingGateway, { strict: false }).disconnectAccount(accountId);
    } catch {
      // Gateway not in this process; the gateway's 60 s room re-check evicts them.
    }
  }

  private toView(m: VendorMember, account?: Account): VendorMemberView {
    return {
      id: m.id,
      accountId: m.accountId,
      fullName: account?.fullName ?? "",
      phoneLast4: account?.phone?.slice(-4) ?? "",
      role: m.role,
      createdAt: m.createdAt,
    };
  }
}
