import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { Vendor } from "../../modules/vendors/entities/vendor.entity";
import { AccountRoleType } from "../../modules/auth/entities/account-role.entity";
import {
  VENDOR_MIN_ROLE_KEY,
  VENDOR_ROLE_RANK,
  VendorMemberRole,
  resolveVendorRole,
} from "../vendor-membership/vendor-membership";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Allows SUPER_ADMIN, the vendor owner, or an active vendor member whose role meets the route minimum
 * (set with @VendorRole; defaults to OWNER). Attaches `request.vendor` and `request.vendorRole`.
 */
@Injectable()
export class VendorMembershipGuard implements CanActivate {
  constructor(
    @InjectRepository(Vendor)
    private readonly vendorRepo: Repository<Vendor>,
    private readonly reflector: Reflector = new Reflector(),
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user;
    if (!user) {
      throw new ForbiddenException("Authentication required");
    }

    const vendorKey: string | undefined = request.params?.vendorId || request.params?.id;
    if (!vendorKey || vendorKey === "undefined") {
      throw new ForbiddenException("Vendor workspace not specified");
    }

    const vendor = await this.vendorRepo.findOne({
      where: UUID_RE.test(vendorKey) ? { id: vendorKey } : { slug: vendorKey },
    });

    const roles: string[] = user.roles || [];
    if (roles.includes(AccountRoleType.SUPER_ADMIN)) {
      if (vendor) request.vendor = vendor;
      return true;
    }
    if (!vendor) {
      throw new NotFoundException("Vendor not found");
    }

    const minRole =
      this.reflector.getAllAndOverride<VendorMemberRole>(VENDOR_MIN_ROLE_KEY, [
        context.getHandler?.(),
        context.getClass?.(),
      ].filter(Boolean) as never) ?? "OWNER";
    const role = await resolveVendorRole(this.vendorRepo.manager, vendor, user.id);
    if (!role || VENDOR_ROLE_RANK[role] < VENDOR_ROLE_RANK[minRole]) {
      throw new ForbiddenException("You do not have access to this vendor workspace");
    }

    request.vendor = vendor;
    request.vendorRole = role;
    return true;
  }
}
