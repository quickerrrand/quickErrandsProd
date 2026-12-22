import { Module, forwardRef } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Order } from "./entities/order.entity";
import { OrderLineSnapshot } from "./entities/order-line-snapshot.entity";
import { PaymentIntent } from "./entities/payment-intent.entity";
import { InventoryReservation } from "./entities/inventory-reservation.entity";
import { OrderQuote } from "./entities/order-quote.entity";
import { PricingPolicy } from "./entities/pricing-policy.entity";
import { OrderService } from "./order.service";
import { PricingService } from "./pricing.service";
import {
  AdminOrderController,
  OrderController,
  ServiceAvailabilityController,
  VendorOrderController,
} from "./order.controller";
import { VendorModule } from "../vendors/vendor.module";
import { DispatchModule } from "../dispatch/dispatch.module";
import { PaymentsModule } from "../payments/payments.module";

@Module({
  imports: [
    TypeOrmModule.forFeature([Order, OrderLineSnapshot, PaymentIntent, InventoryReservation, OrderQuote, PricingPolicy]),
    VendorModule,
    forwardRef(() => DispatchModule),
    forwardRef(() => PaymentsModule),
  ],
  controllers: [OrderController, VendorOrderController, ServiceAvailabilityController, AdminOrderController],
  providers: [OrderService, PricingService],
  exports: [OrderService, PricingService],
})
export class OrderModule {}
