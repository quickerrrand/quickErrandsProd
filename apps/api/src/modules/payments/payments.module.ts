import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { ConfigModule } from "@nestjs/config";
import { Order } from "../orders/entities/order.entity";
import { PaymentIntent } from "../orders/entities/payment-intent.entity";
import { Account } from "../auth/entities/account.entity";
import { PaymentAttempt } from "./entities/payment-attempt.entity";
import { PaymentRefund } from "./entities/payment-refund.entity";
import { ReconciliationItem } from "./entities/reconciliation-item.entity";
import { ReconciliationService } from "./reconciliation.service";
import { LedgerModule } from "../ledger/ledger.module";
import { DispatchModule } from "../dispatch/dispatch.module";
import { PaystackService } from "./paystack.service";
import { PaymentsService } from "./payments.service";
import { PaymentsController } from "./payments.controller";

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Order,
      PaymentIntent,
      Account,
      PaymentAttempt,
      PaymentRefund,
      ReconciliationItem,
    ]),
    ConfigModule,
    LedgerModule,
    DispatchModule,
  ],
  controllers: [PaymentsController],
  providers: [PaystackService, PaymentsService, ReconciliationService],
  exports: [PaystackService, PaymentsService, ReconciliationService],
})
export class PaymentsModule {}
