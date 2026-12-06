import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { Vendor } from "../../modules/vendors/entities/vendor.entity";
import { AccountRoleType } from "../../modules/auth/entities/account-role.entity";

@Injectable()
export class VendorMembershipGuard implements CanActivate {
  constructor(
    @InjectRepository(Vendor)
    private readonly vendorRepo: Repository<Vendor>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user;
    if (!user) {
      throw new ForbiddenException("Authentication required");
    }

    // Super Admin has global override
    const roles: string[] = user.roles || [];
    if (user.activeRole === AccountRoleType.SUPER_ADMIN || roles.includes(AccountRoleType.SUPER_ADMIN)) {
      return true;
    }

    const vendorId = request.params?.vendorId || request.params?.id;
    if (!vendorId || vendorId === "undefined") {
      return true; // No vendor ID in path, guard passes to handler
    }

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(vendorId);
    let normalizedSlug = vendorId;
    if (vendorId === "mamat-kitchen" || vendorId === "mamat") normalizedSlug = "mama-iya-delicacies";
    if (vendorId === "samaru-provisions" || vendorId === "samaru") normalizedSlug = "samaru-fresh-mart";
    if (vendorId === "wellcare-pharmacy" || vendorId === "wellcare") normalizedSlug = "wellcare-campus-pharmacy";
    if (vendorId === "green-cross") normalizedSlug = "green-cross-health";
    if (vendorId === "unity") normalizedSlug = "unity-care-pharmacy";

    const vendor = await this.vendorRepo.findOne({
      where: isUuid ? { id: vendorId } : [{ slug: vendorId }, { slug: normalizedSlug }],
    });
    if (!vendor) {
      throw new NotFoundException(`Vendor with id or slug ${vendorId} not found`);
    }

    if (vendor.ownerId !== user.id) {
      throw new ForbiddenException("You do not have administrative access to this vendor");
    }

    // Attach vendor to request for downstream handlers
    request.vendor = vendor;
    return true;
  }
}
