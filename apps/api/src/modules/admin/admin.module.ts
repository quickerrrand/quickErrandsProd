import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AuditLog } from "./entities/audit-log.entity";
import { Campus } from "../campus/entities/campus.entity";
import { Vendor } from "../vendors/entities/vendor.entity";
import { RunnerProfile } from "../runners/entities/runner-profile.entity";
import { RunnerPresence } from "../runners/entities/runner-presence.entity";
import { Order } from "../orders/entities/order.entity";
import { Account } from "../auth/entities/account.entity";
import { AdminService } from "./admin.service";
import { AdminController } from "./admin.controller";
import { StorageModule } from "../../common/storage/storage.module";
import { AuthModule } from "../auth/auth.module";

@Module({
  imports: [
    StorageModule,
    AuthModule,
    TypeOrmModule.forFeature([AuditLog, Campus, Vendor, RunnerProfile, RunnerPresence, Order, Account]),
  ],
  controllers: [AdminController],
  providers: [AdminService],
  exports: [AdminService],
})
export class AdminModule {}
