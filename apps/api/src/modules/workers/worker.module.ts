import { DispatchModule } from "../dispatch/dispatch.module";
import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { InventoryReservation } from "../orders/entities/inventory-reservation.entity";
import { DispatchOffer } from "../dispatch/entities/dispatch-offer.entity";
import { FulfillmentJob } from "../dispatch/entities/fulfillment-job.entity";
import { NotificationModule } from "../notifications/notification.module";
import { PaymentsModule } from "../payments/payments.module";
import { PayoutsModule } from "../payouts/payouts.module";
import { RetentionModule } from "../retention/retention.module";
import { InventorySweeperService } from "./services/inventory-sweeper.service";
import { DispatchSweeperService } from "./services/dispatch-sweeper.service";
import { OutboxProcessorService } from "./services/outbox-processor.service";
import { WorkerSchedulerService } from "./services/worker-scheduler.service";

@Module({
  imports: [
    TypeOrmModule.forFeature([InventoryReservation, DispatchOffer, FulfillmentJob]),
    NotificationModule,
    PaymentsModule,
    PayoutsModule,
    RetentionModule,
    DispatchModule,
  ],
  providers: [
    InventorySweeperService,
    DispatchSweeperService,
    OutboxProcessorService,
    WorkerSchedulerService,
  ],
  exports: [InventorySweeperService, DispatchSweeperService, OutboxProcessorService],
})
export class WorkerModule {}
