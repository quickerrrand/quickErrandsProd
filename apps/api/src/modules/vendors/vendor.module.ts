import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Vendor } from "./entities/vendor.entity";
import { VendorHours } from "./entities/vendor-hours.entity";
import { VendorMember } from "./entities/vendor-member.entity";
import { Campus } from "../campus/entities/campus.entity";
import { AccountRole } from "../auth/entities/account-role.entity";
import { VendorService } from "./vendor.service";
import { VendorController } from "./vendor.controller";
import { VendorStaffController } from "./vendor-staff.controller";
import { VendorStaffService } from "./vendor-staff.service";
import { VendorMembershipGuard } from "../../common/guards/vendor-membership.guard";
import { PaymentsModule } from "../payments/payments.module";

@Module({
  imports: [
    TypeOrmModule.forFeature([Vendor, VendorHours, VendorMember, Campus, AccountRole]),
    PaymentsModule,
  ],
  controllers: [VendorController, VendorStaffController],
  providers: [VendorService, VendorStaffService, VendorMembershipGuard],
  exports: [VendorService, VendorMembershipGuard],
})
export class VendorModule {}
