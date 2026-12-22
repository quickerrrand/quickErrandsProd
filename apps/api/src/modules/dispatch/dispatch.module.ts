import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { FulfillmentJob } from "./entities/fulfillment-job.entity";
import { DispatchOffer } from "./entities/dispatch-offer.entity";
import { RunnerAssignment } from "./entities/runner-assignment.entity";
import { Order } from "../orders/entities/order.entity";
import { DispatchService } from "./dispatch.service";
import { DispatchController } from "./dispatch.controller";
import { TrackingGateway } from "./tracking.gateway";
import { RunnerModule } from "../runners/runner.module";
import { AuthModule } from "../auth/auth.module";
import { Account } from "../auth/entities/account.entity";
import { Vendor } from "../vendors/entities/vendor.entity";
import { LedgerModule } from "../ledger/ledger.module";

@Module({
  imports: [
    TypeOrmModule.forFeature([
      FulfillmentJob,
      DispatchOffer,
      RunnerAssignment,
      Order,
      Account,
      Vendor,
    ]),
    RunnerModule,
    AuthModule,
    LedgerModule,
  ],
  controllers: [DispatchController],
  providers: [DispatchService, TrackingGateway],
  exports: [DispatchService, TrackingGateway],
})
export class DispatchModule {}
