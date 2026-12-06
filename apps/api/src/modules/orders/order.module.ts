import { Module, forwardRef } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Order } from "./entities/order.entity";
import { OrderLineSnapshot } from "./entities/order-line-snapshot.entity";
import { PaymentIntent } from "./entities/payment-intent.entity";
import { InventoryReservation } from "./entities/inventory-reservation.entity";
import { Vendor } from "../vendors/entities/vendor.entity";
import { CatalogItem } from "../catalog/entities/catalog-item.entity";
import { Campus } from "../campus/entities/campus.entity";
import { OrderService } from "./order.service";
import { PricingService } from "./pricing.service";
import { OrderController, VendorOrderController } from "./order.controller";
import { VendorModule } from "../vendors/vendor.module";
import { DispatchModule } from "../dispatch/dispatch.module";

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Order,
      OrderLineSnapshot,
      PaymentIntent,
      InventoryReservation,
      Vendor,
      CatalogItem,
      Campus,
    ]),
    VendorModule,
    forwardRef(() => DispatchModule),
  ],
  controllers: [OrderController, VendorOrderController],
  providers: [OrderService, PricingService],
  exports: [OrderService, PricingService],
})
export class OrderModule {}
