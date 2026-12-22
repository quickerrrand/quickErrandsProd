import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { PaymentsModule } from "../payments/payments.module";
import { LedgerModule } from "../ledger/ledger.module";
import { PayoutAccount } from "./entities/payout-account.entity";
import { Payout, PayoutBatch } from "./entities/payout.entity";
import { Dispute } from "./entities/dispute.entity";
import { PayoutsService } from "./payouts.service";
import { DisputesService } from "./disputes.service";
import { PayoutsController } from "./payouts.controller";
import { AdminFinanceController } from "./admin-finance.controller";

/** Runner payouts, vendor settlement and chargebacks. Paystack transfers only run with ENABLE_PAYOUTS=true. */
@Module({
  imports: [TypeOrmModule.forFeature([PayoutAccount, Payout, PayoutBatch, Dispute]), PaymentsModule, LedgerModule],
  controllers: [PayoutsController, AdminFinanceController],
  providers: [PayoutsService, DisputesService],
  exports: [PayoutsService, DisputesService],
})
export class PayoutsModule {}
