"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RunnerModule = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const runner_profile_entity_1 = require("./entities/runner-profile.entity");
const runner_presence_entity_1 = require("./entities/runner-presence.entity");
const campus_entity_1 = require("../campus/entities/campus.entity");
const account_role_entity_1 = require("../auth/entities/account-role.entity");
const runner_service_1 = require("./runner.service");
const runner_controller_1 = require("./runner.controller");
let RunnerModule = class RunnerModule {
};
exports.RunnerModule = RunnerModule;
exports.RunnerModule = RunnerModule = __decorate([
    (0, common_1.Module)({
        imports: [
            typeorm_1.TypeOrmModule.forFeature([
                runner_profile_entity_1.RunnerProfile,
                runner_presence_entity_1.RunnerPresence,
                campus_entity_1.Campus,
                account_role_entity_1.AccountRole,
            ]),
        ],
        controllers: [runner_controller_1.RunnerController],
        providers: [runner_service_1.RunnerService],
        exports: [runner_service_1.RunnerService],
    })
], RunnerModule);
//# sourceMappingURL=runner.module.js.map