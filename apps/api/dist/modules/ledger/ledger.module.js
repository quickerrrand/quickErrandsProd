"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LedgerModule = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const ledger_account_entity_1 = require("./entities/ledger-account.entity");
const journal_transaction_entity_1 = require("./entities/journal-transaction.entity");
const journal_posting_entity_1 = require("./entities/journal-posting.entity");
const order_entity_1 = require("../orders/entities/order.entity");
const vendor_entity_1 = require("../vendors/entities/vendor.entity");
const runner_profile_entity_1 = require("../runners/entities/runner-profile.entity");
const ledger_controller_1 = require("./ledger.controller");
const ledger_service_1 = require("./ledger.service");
let LedgerModule = class LedgerModule {
};
exports.LedgerModule = LedgerModule;
exports.LedgerModule = LedgerModule = __decorate([
    (0, common_1.Module)({
        imports: [
            typeorm_1.TypeOrmModule.forFeature([
                ledger_account_entity_1.LedgerAccount,
                journal_transaction_entity_1.JournalTransaction,
                journal_posting_entity_1.JournalPosting,
                order_entity_1.Order,
                vendor_entity_1.Vendor,
                runner_profile_entity_1.RunnerProfile,
            ]),
        ],
        controllers: [ledger_controller_1.LedgerController],
        providers: [ledger_service_1.LedgerService],
        exports: [ledger_service_1.LedgerService],
    })
], LedgerModule);
//# sourceMappingURL=ledger.module.js.map