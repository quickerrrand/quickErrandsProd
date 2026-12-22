"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminModule = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const audit_log_entity_1 = require("./entities/audit-log.entity");
const campus_entity_1 = require("../campus/entities/campus.entity");
const vendor_entity_1 = require("../vendors/entities/vendor.entity");
const runner_profile_entity_1 = require("../runners/entities/runner-profile.entity");
const runner_presence_entity_1 = require("../runners/entities/runner-presence.entity");
const order_entity_1 = require("../orders/entities/order.entity");
const admin_service_1 = require("./admin.service");
const admin_controller_1 = require("./admin.controller");
const storage_module_1 = require("../../common/storage/storage.module");
let AdminModule = class AdminModule {
};
exports.AdminModule = AdminModule;
exports.AdminModule = AdminModule = __decorate([
    (0, common_1.Module)({
        imports: [
            storage_module_1.StorageModule,
            typeorm_1.TypeOrmModule.forFeature([
                audit_log_entity_1.AuditLog,
                campus_entity_1.Campus,
                vendor_entity_1.Vendor,
                runner_profile_entity_1.RunnerProfile,
                runner_presence_entity_1.RunnerPresence,
                order_entity_1.Order,
            ]),
        ],
        controllers: [admin_controller_1.AdminController],
        providers: [admin_service_1.AdminService],
        exports: [admin_service_1.AdminService],
    })
], AdminModule);
//# sourceMappingURL=admin.module.js.map