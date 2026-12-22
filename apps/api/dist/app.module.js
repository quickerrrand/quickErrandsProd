"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppModule = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const core_1 = require("@nestjs/core");
const common_2 = require("@nestjs/common");
const throttler_1 = require("@nestjs/throttler");
const bullmq_1 = require("@nestjs/bullmq");
const core_2 = require("@nestjs/core");
const path = require("node:path");
const env_validation_1 = require("./config/env.validation");
const database_module_1 = require("./database/database.module");
const redis_module_1 = require("./common/redis/redis.module");
const http_exception_filter_1 = require("./common/filters/http-exception.filter");
const health_module_1 = require("./modules/health/health.module");
const auth_module_1 = require("./modules/auth/auth.module");
const campus_module_1 = require("./modules/campus/campus.module");
const storage_module_1 = require("./common/storage/storage.module");
const vendor_module_1 = require("./modules/vendors/vendor.module");
const catalog_module_1 = require("./modules/catalog/catalog.module");
const runner_module_1 = require("./modules/runners/runner.module");
const order_module_1 = require("./modules/orders/order.module");
const dispatch_module_1 = require("./modules/dispatch/dispatch.module");
const chat_module_1 = require("./modules/chat/chat.module");
const admin_module_1 = require("./modules/admin/admin.module");
const worker_module_1 = require("./modules/workers/worker.module");
const ledger_module_1 = require("./modules/ledger/ledger.module");
const inquiry_module_1 = require("./modules/inquiries/inquiry.module");
const payments_module_1 = require("./modules/payments/payments.module");
const notification_module_1 = require("./modules/notifications/notification.module");
const support_module_1 = require("./modules/support/support.module");
let AppModule = class AppModule {
};
exports.AppModule = AppModule;
exports.AppModule = AppModule = __decorate([
    (0, common_1.Module)({
        imports: [
            config_1.ConfigModule.forRoot({
                isGlobal: true,
                envFilePath: [
                    path.resolve(process.cwd(), ".env"),
                    path.resolve(process.cwd(), "apps/api/.env"),
                    path.resolve(process.cwd(), "../.env"),
                    path.resolve(__dirname, "../../.env"),
                    path.resolve(__dirname, "../../../.env"),
                ],
                validate: env_validation_1.validateConfig,
            }),
            database_module_1.DatabaseModule,
            redis_module_1.RedisModule,
            health_module_1.HealthModule,
            auth_module_1.AuthModule,
            campus_module_1.CampusModule,
            storage_module_1.StorageModule,
            vendor_module_1.VendorModule,
            catalog_module_1.CatalogModule,
            runner_module_1.RunnerModule,
            order_module_1.OrderModule,
            dispatch_module_1.DispatchModule,
            chat_module_1.ChatModule,
            admin_module_1.AdminModule,
            worker_module_1.WorkerModule,
            ledger_module_1.LedgerModule,
            inquiry_module_1.InquiryModule,
            payments_module_1.PaymentsModule,
            notification_module_1.NotificationModule,
            support_module_1.SupportModule,
            bullmq_1.BullModule.forRootAsync({
                imports: [config_1.ConfigModule],
                inject: [config_1.ConfigService],
                useFactory: (config) => ({
                    connection: {
                        host: config.get("REDIS_HOST", "localhost"),
                        port: config.get("REDIS_PORT", 6379),
                    },
                }),
            }),
            throttler_1.ThrottlerModule.forRootAsync({
                imports: [config_1.ConfigModule],
                inject: [config_1.ConfigService],
                useFactory: () => [
                    {
                        ttl: 60000,
                        limit: 300,
                    },
                ],
            }),
        ],
        providers: [
            {
                provide: core_1.APP_FILTER,
                useClass: http_exception_filter_1.GlobalExceptionFilter,
            },
            {
                provide: core_1.APP_PIPE,
                useValue: new common_2.ValidationPipe({
                    whitelist: true,
                    forbidNonWhitelisted: true,
                    transform: true,
                }),
            },
            {
                provide: core_2.APP_GUARD,
                useClass: throttler_1.ThrottlerGuard,
            },
        ],
    })
], AppModule);
//# sourceMappingURL=app.module.js.map