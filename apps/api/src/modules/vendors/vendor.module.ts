import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Vendor } from "./entities/vendor.entity";
import { VendorHours } from "./entities/vendor-hours.entity";
import { VendorMember } from "./entities/vendor-member.entity";
import { Campus } from "../campus/entities/campus.entity";
import { AccountRole } from "../auth/entities/account-role.entity";
import { VendorService } from "./vendor.service";
import { VendorController } from "./vendor.controller";
import { VendorMembershipGuard } from "../../common/guards/vendor-membership.guard";

@Module({
  imports: [
    TypeOrmModule.forFeature([Vendor, VendorHours, VendorMember, Campus, AccountRole]),
  ],
  controllers: [VendorController],
  providers: [VendorService, VendorMembershipGuard],
  exports: [VendorService, VendorMembershipGuard],
})
export class VendorModule {}
