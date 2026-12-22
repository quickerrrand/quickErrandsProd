import { describe, it, expect, vi, beforeEach } from "vitest";
import { ForbiddenException, NotFoundException, ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { VendorMembershipGuard } from "../src/common/guards/vendor-membership.guard";
import { AccountRoleType } from "../src/modules/auth/entities/account-role.entity";

const VENDOR_ID = "11111111-1111-4111-8111-111111111111";

describe("VendorMembershipGuard", () => {
  let guard: VendorMembershipGuard;
  let vendorRepo: any;
  let reflector: Reflector;

  beforeEach(() => {
    vendorRepo = {
      findOne: vi.fn().mockResolvedValue({ id: VENDOR_ID, slug: "mama-iya-delicacies", ownerId: "owner-uuid" }),
      manager: { findOne: vi.fn().mockResolvedValue(null) },
    };
    reflector = new Reflector();
    guard = new VendorMembershipGuard(vendorRepo, reflector);
  });

  function ctx(user: any, params: any, minRole?: string) {
    const request: any = { user, params };
    vi.spyOn(reflector, "getAllAndOverride").mockReturnValue(minRole as never);
    return {
      request,
      context: {
        switchToHttp: () => ({ getRequest: () => request }),
        getHandler: () => undefined,
        getClass: () => undefined,
      } as unknown as ExecutionContext,
    };
  }

  const owner = { id: "owner-uuid", roles: [AccountRoleType.VENDOR_OWNER] };

  it("allows SUPER_ADMIN", async () => {
    const { context } = ctx({ id: "admin", roles: [AccountRoleType.SUPER_ADMIN] }, { id: VENDOR_ID });
    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  it("allows the owner and attaches vendor + role", async () => {
    const { context, request } = ctx(owner, { vendorId: VENDOR_ID });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.vendorRole).toBe("OWNER");
    expect(request.vendor.id).toBe(VENDOR_ID);
  });

  it("denies when no vendor id is in the route instead of passing through", async () => {
    const { context } = ctx(owner, {});
    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  it("looks up slugs exactly (no alias table)", async () => {
    vendorRepo.findOne.mockResolvedValue(null);
    const { context } = ctx(owner, { id: "mamat-kitchen" });
    await expect(guard.canActivate(context)).rejects.toThrow(NotFoundException);
    expect(vendorRepo.findOne).toHaveBeenCalledWith({ where: { slug: "mamat-kitchen" } });
  });

  it("rejects non-members", async () => {
    const { context } = ctx({ id: "intruder", roles: [AccountRoleType.VENDOR_OWNER] }, { id: VENDOR_ID });
    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  it("enforces the per-route minimum role for staff", async () => {
    vendorRepo.manager.findOne.mockResolvedValue({ role: "STAFF" });
    const staff = { id: "staff-uuid", roles: [AccountRoleType.VENDOR_STAFF] };

    const ok = ctx(staff, { vendorId: VENDOR_ID }, "STAFF");
    await expect(guard.canActivate(ok.context)).resolves.toBe(true);

    const managerOnly = ctx(staff, { vendorId: VENDOR_ID }, "MANAGER");
    await expect(guard.canActivate(managerOnly.context)).rejects.toThrow(ForbiddenException);

    const ownerDefault = ctx(staff, { vendorId: VENDOR_ID });
    await expect(guard.canActivate(ownerDefault.context)).rejects.toThrow(ForbiddenException);
  });
});
