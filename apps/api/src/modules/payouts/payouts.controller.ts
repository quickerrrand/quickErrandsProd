import { Body, Controller, Get, Put, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { AccountRoleType } from "../auth/entities/account-role.entity";
import { PayoutsService } from "./payouts.service";
import { MyPayoutsQueryDto, PayoutAccountDto, ResolveBankQueryDto } from "./dto/payout.dto";

@ApiTags("Payouts")
@ApiBearerAuth()
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class PayoutsController {
  constructor(private readonly payouts: PayoutsService) {}

  @Get("banks")
  @ApiOperation({ summary: "Nigerian banks supported for payouts (cached 24h)" })
  listBanks() {
    return this.payouts.listBanks();
  }

  @Get("banks/resolve")
  // Bank resolve reveals account-holder names: keep it slow to stop enumeration.
  @Throttle({ default: { limit: 10, ttl: 3_600_000 } })
  @ApiOperation({ summary: "Bank-verified account holder name for a bank code + NUBAN" })
  resolveBank(@Query() q: ResolveBankQueryDto) {
    return this.payouts.resolveBankAccount(q.bankCode, q.accountNumber);
  }

  @Get("runners/me/payout-account")
  @Roles(AccountRoleType.RUNNER)
  getRunnerPayoutAccount(@CurrentUser("id") accountId: string) {
    return this.payouts.getRunnerPayoutAccount(accountId);
  }

  @Put("runners/me/payout-account")
  @Roles(AccountRoleType.RUNNER)
  // Bank resolve reveals account-holder names: keep it slow to stop enumeration.
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } })
  @ApiOperation({ summary: "Verify (bank name lookup) and save the runner's payout account; payouts held 48h" })
  setRunnerPayoutAccount(@CurrentUser("id") accountId: string, @Body() dto: PayoutAccountDto) {
    return this.payouts.setRunnerPayoutAccount(accountId, dto.bankCode, dto.accountNumber);
  }

  @Get("payouts/me")
  @ApiOperation({ summary: "The caller's runner payouts, or a vendor's payouts with ?vendorId (owner only)" })
  listMyPayouts(@CurrentUser("id") accountId: string, @Query() q: MyPayoutsQueryDto) {
    return this.payouts.listMyPayouts(accountId, q.vendorId, q.page, q.limit);
  }
}
