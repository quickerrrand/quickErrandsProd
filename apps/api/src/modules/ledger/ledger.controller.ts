import {
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { AccountRoleType } from "../auth/entities/account-role.entity";
import { LedgerService } from "./ledger.service";

type LedgerActor = { id: string; roles?: string[] };

@ApiTags("Ledger")
@ApiBearerAuth()
@Controller("ledger")
@UseGuards(JwtAuthGuard)
export class LedgerController {
  constructor(private readonly ledgerService: LedgerService) {}

  @Get("me/buyer-activity")
  async getBuyerActivity(@CurrentUser() actor: LedgerActor) {
    this.requireRole(actor, AccountRoleType.BUYER);
    return this.ledgerService.getBuyerActivity(actor.id);
  }

  @Get("me/vendor/:vendorId")
  async getVendorActivity(
    @CurrentUser() actor: LedgerActor,
    @Param("vendorId", new ParseUUIDPipe({ version: "4" })) vendorId: string,
  ) {
    this.requireRole(actor, AccountRoleType.VENDOR_OWNER);
    return this.ledgerService.getVendorPayableActivity(actor.id, vendorId);
  }

  @Get("me/runner")
  async getRunnerActivity(@CurrentUser() actor: LedgerActor) {
    this.requireRole(actor, AccountRoleType.RUNNER);
    return this.ledgerService.getRunnerPayableActivity(actor.id);
  }

  private requireRole(actor: LedgerActor, role: AccountRoleType): void {
    if (!actor?.id || !actor.roles?.includes(role)) {
      throw new ForbiddenException("Forbidden");
    }
  }
}
