import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { ConfigModule } from "@nestjs/config";
import { Order } from "../orders/entities/order.entity";
import { PaymentIntent } from "../orders/entities/payment-intent.entity";
import { Account } from "../auth/entities/account.entity";
import { InventoryReservation } from "../orders/entities/inventory-reservation.entity";
import { CatalogItem } from "../catalog/entities/catalog-item.entity";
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
      InventoryReservation,
      CatalogItem,
    ]),
    ConfigModule,
    LedgerModule,
    DispatchModule,
  ],
  controllers: [PaymentsController],
  providers: [PaystackService, PaymentsService],
  exports: [PaystackService, PaymentsService],
})
export class PaymentsModule {}
