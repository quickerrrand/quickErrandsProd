"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DispatchModule = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const fulfillment_job_entity_1 = require("./entities/fulfillment-job.entity");
const dispatch_offer_entity_1 = require("./entities/dispatch-offer.entity");
const runner_assignment_entity_1 = require("./entities/runner-assignment.entity");
const order_entity_1 = require("../orders/entities/order.entity");
const dispatch_service_1 = require("./dispatch.service");
const dispatch_controller_1 = require("./dispatch.controller");
const tracking_gateway_1 = require("./tracking.gateway");
const runner_module_1 = require("../runners/runner.module");
const auth_module_1 = require("../auth/auth.module");
const account_entity_1 = require("../auth/entities/account.entity");
const vendor_entity_1 = require("../vendors/entities/vendor.entity");
let DispatchModule = class DispatchModule {
};
exports.DispatchModule = DispatchModule;
exports.DispatchModule = DispatchModule = __decorate([
    (0, common_1.Module)({
        imports: [
            typeorm_1.TypeOrmModule.forFeature([
                fulfillment_job_entity_1.FulfillmentJob,
                dispatch_offer_entity_1.DispatchOffer,
                runner_assignment_entity_1.RunnerAssignment,
                order_entity_1.Order,
                account_entity_1.Account,
                vendor_entity_1.Vendor,
            ]),
            runner_module_1.RunnerModule,
            auth_module_1.AuthModule,
        ],
        controllers: [dispatch_controller_1.DispatchController],
        providers: [dispatch_service_1.DispatchService, tracking_gateway_1.TrackingGateway],
        exports: [dispatch_service_1.DispatchService, tracking_gateway_1.TrackingGateway],
    })
], DispatchModule);
//# sourceMappingURL=dispatch.module.js.map