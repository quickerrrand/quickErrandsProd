import { ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { timingSafeEqual } from "node:crypto";
import { AccountRoleType } from "../auth/entities/account-role.entity";

/** Allows a monitoring system holding OPS_TOKEN (header X-Ops-Token), otherwise requires a SUPER_ADMIN JWT. */
@Injectable()
export class OpsAccessGuard extends AuthGuard("jwt") {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const expected = process.env.OPS_TOKEN;
    const given = req.headers["x-ops-token"];
    if (expected && expected.length >= 32 && typeof given === "string") {
      const a = Buffer.from(given);
      const b = Buffer.from(expected);
      if (a.length === b.length && timingSafeEqual(a, b)) return true;
    }
    await super.canActivate(context);
    if (!req.user?.roles?.includes(AccountRoleType.SUPER_ADMIN)) throw new ForbiddenException("Super admin only");
    return true;
  }
}
