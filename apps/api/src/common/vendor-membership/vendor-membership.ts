import { SetMetadata } from "@nestjs/common";
import { EntityManager } from "typeorm";
import { Vendor } from "../../modules/vendors/entities/vendor.entity";
import { VendorMember, VendorMemberRole } from "../../modules/vendors/entities/vendor-member.entity";

export type { VendorMemberRole };

/** Rank used for per-route minimum roles: OWNER > MANAGER > STAFF. */
export const VENDOR_ROLE_RANK: Record<VendorMemberRole, number> = { STAFF: 1, MANAGER: 2, OWNER: 3 };

export const VENDOR_MIN_ROLE_KEY = "vendorMinRole";

/** Minimum vendor workspace role for a route guarded by VendorMembershipGuard (default OWNER). */
export const VendorRole = (role: VendorMemberRole) => SetMetadata(VENDOR_MIN_ROLE_KEY, role);

/** The caller's role in the vendor workspace (owner is always OWNER), or null when not a member. */
export async function resolveVendorRole(
  em: EntityManager,
  vendor: Pick<Vendor, "id" | "ownerId">,
  accountId: string,
): Promise<VendorMemberRole | null> {
  if (vendor.ownerId === accountId) return "OWNER";
  const member = await em.findOne(VendorMember, { where: { vendorId: vendor.id, accountId } });
  return member?.role ?? null;
}
