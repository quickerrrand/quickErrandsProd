import { beforeEach, describe, expect, it, vi } from "vitest";
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { VendorStaffService } from "../src/modules/vendors/vendor-staff.service";
import { Vendor } from "../src/modules/vendors/entities/vendor.entity";
import { VendorMember } from "../src/modules/vendors/entities/vendor-member.entity";
import { Account } from "../src/modules/auth/entities/account.entity";
import { AccountRole } from "../src/modules/auth/entities/account-role.entity";
import { AuditLog } from "../src/modules/admin/entities/audit-log.entity";

const VENDOR = "0b5c2f1e-1d2c-4f7a-9a52-7c1f0e2d3b4a";
const OWNER = "owner-id";

describe("VendorStaffService", () => {
  let members: any[];
  let em: any;
  let gateway: { disconnectAccount: any };
  let service: VendorStaffService;
  const staffAccount = { id: "staff-acc", phone: "+2348099999999", fullName: "Musa", status: "ACTIVE", isActive: true };

  beforeEach(() => {
    members = [{ id: "m-owner", vendorId: VENDOR, accountId: OWNER, role: "OWNER" }];
    em = {
      findOne: vi.fn(async (entity: unknown, { where }: any) => {
        if (entity === Vendor) return { id: VENDOR, ownerId: OWNER };
        if (entity === VendorMember) return members.find((m) => Object.entries(where).every(([k, v]) => m[k] === v)) ?? null;
        if (entity === Account) return where.phone === staffAccount.phone || where.id === staffAccount.id ? staffAccount : null;
        if (entity === AccountRole) return null;
        return null;
      }),
      find: vi.fn(async () => []),
      count: vi.fn(async () => 0),
      create: vi.fn((_e: unknown, v: any) => v),
      save: vi.fn(async (entity: unknown, v: any) => {
        if (entity === VendorMember && !v.id) { const row = { id: "m-new", ...v }; members.push(row); return row; }
        return v;
      }),
      delete: vi.fn(async (entity: unknown, where: any) => { if (entity === VendorMember) members = members.filter((m) => m.id !== where.id); }),
    };
    em.transaction = vi.fn(async (cb: any) => cb(em));
    gateway = { disconnectAccount: vi.fn() };
    service = new VendorStaffService({ manager: em } as any, { get: () => gateway } as any);
  });

  const audits = () => em.save.mock.calls.filter(([e]: any) => e === AuditLog).map(([, v]: any) => v);

  it("only the owner can manage the team", async () => {
    members.push({ id: "m-mgr", vendorId: VENDOR, accountId: "manager", role: "MANAGER" });
    await expect(service.add(VENDOR, "manager", "08099999999", "STAFF")).rejects.toThrow(ForbiddenException);
    await expect(service.list(VENDOR, "stranger")).rejects.toThrow(ForbiddenException);
  });

  it("adds an existing account by phone, grants VENDOR_STAFF and audits", async () => {
    const view = await service.add(VENDOR, OWNER, "08099999999", "MANAGER");
    expect(view).toMatchObject({ accountId: "staff-acc", role: "MANAGER", phoneLast4: "9999" });
    expect(em.save).toHaveBeenCalledWith(AccountRole, expect.objectContaining({ accountId: "staff-acc", role: "VENDOR_STAFF" }));
    expect(audits()[0]).toMatchObject({ action: "VENDOR_MEMBER_ADDED", actorId: OWNER });
    await expect(service.add(VENDOR, OWNER, "08099999999", "STAFF")).rejects.toThrow(ConflictException);
  });

  it("returns ACCOUNT_NOT_FOUND for unknown numbers", async () => {
    const err = await service.add(VENDOR, OWNER, "08011111111", "STAFF").catch((e) => e);
    expect(err).toBeInstanceOf(NotFoundException);
    expect(err.getResponse()).toMatchObject({ code: "ACCOUNT_NOT_FOUND" });
  });

  it("never changes or removes the owner (last-owner protection)", async () => {
    await expect(service.changeRole(VENDOR, OWNER, "m-owner", "STAFF")).rejects.toThrow(BadRequestException);
    await expect(service.remove(VENDOR, OWNER, "m-owner")).rejects.toThrow(BadRequestException);
  });

  it("changes role and removes with audit, dropping VENDOR_STAFF and live sockets", async () => {
    members.push({ id: "m-s", vendorId: VENDOR, accountId: "staff-acc", role: "STAFF" });
    await expect(service.changeRole(VENDOR, OWNER, "m-s", "MANAGER")).resolves.toMatchObject({ role: "MANAGER" });
    await service.remove(VENDOR, OWNER, "m-s");
    expect(members.find((m) => m.id === "m-s")).toBeUndefined();
    expect(em.delete).toHaveBeenCalledWith(AccountRole, { accountId: "staff-acc", role: "VENDOR_STAFF" });
    expect(audits().map((a: any) => a.action)).toEqual(["VENDOR_MEMBER_ROLE_CHANGED", "VENDOR_MEMBER_REMOVED"]);
    expect(gateway.disconnectAccount).toHaveBeenCalledWith("staff-acc");
  });
});
