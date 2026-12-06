"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrderModule = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const order_entity_1 = require("./entities/order.entity");
const order_line_snapshot_entity_1 = require("./entities/order-line-snapshot.entity");
const payment_intent_entity_1 = require("./entities/payment-intent.entity");
const inventory_reservation_entity_1 = require("./entities/inventory-reservation.entity");
const vendor_entity_1 = require("../vendors/entities/vendor.entity");
const catalog_item_entity_1 = require("../catalog/entities/catalog-item.entity");
const campus_entity_1 = require("../campus/entities/campus.entity");
const order_service_1 = require("./order.service");
const pricing_service_1 = require("./pricing.service");
const order_controller_1 = require("./order.controller");
const vendor_module_1 = require("../vendors/vendor.module");
const dispatch_module_1 = require("../dispatch/dispatch.module");
let OrderModule = class OrderModule {
};
exports.OrderModule = OrderModule;
exports.OrderModule = OrderModule = __decorate([
    (0, common_1.Module)({
        imports: [
            typeorm_1.TypeOrmModule.forFeature([
                order_entity_1.Order,
                order_line_snapshot_entity_1.OrderLineSnapshot,
                payment_intent_entity_1.PaymentIntent,
                inventory_reservation_entity_1.InventoryReservation,
                vendor_entity_1.Vendor,
                catalog_item_entity_1.CatalogItem,
                campus_entity_1.Campus,
            ]),
            vendor_module_1.VendorModule,
            (0, common_1.forwardRef)(() => dispatch_module_1.DispatchModule),
        ],
        controllers: [order_controller_1.OrderController, order_controller_1.VendorOrderController],
        providers: [order_service_1.OrderService, pricing_service_1.PricingService],
        exports: [order_service_1.OrderService, pricing_service_1.PricingService],
    })
], OrderModule);
//# sourceMappingURL=order.module.js.map