import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { APP_FILTER, APP_PIPE } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import { ThrottlerModule, ThrottlerGuard } from "@nestjs/throttler";
import { BullModule } from "@nestjs/bullmq";
import { APP_GUARD } from "@nestjs/core";
import * as path from "node:path";
import type Redis from "ioredis";

import { validateConfig } from "./config/env.validation";
import { DatabaseModule } from "./database/database.module";
import { RedisModule } from "./common/redis/redis.module";
import { RedisThrottlerStorage } from "./common/throttler/redis-throttler.storage";
import { GlobalExceptionFilter } from "./common/filters/http-exception.filter";
import { HealthModule } from "./modules/health/health.module";
import { AuthModule } from "./modules/auth/auth.module";
import { CampusModule } from "./modules/campus/campus.module";
import { StorageModule } from "./common/storage/storage.module";
import { VendorModule } from "./modules/vendors/vendor.module";
import { CatalogModule } from "./modules/catalog/catalog.module";
import { RunnerModule } from "./modules/runners/runner.module";
import { OrderModule } from "./modules/orders/order.module";
import { DispatchModule } from "./modules/dispatch/dispatch.module";
import { ChatModule } from "./modules/chat/chat.module";
import { AdminModule } from "./modules/admin/admin.module";
import { WorkerModule } from "./modules/workers/worker.module";
import { LedgerModule } from "./modules/ledger/ledger.module";
import { InquiryModule } from "./modules/inquiries/inquiry.module";
import { PaymentsModule } from "./modules/payments/payments.module";
import { PayoutsModule } from "./modules/payouts/payouts.module";
import { NotificationModule } from "./modules/notifications/notification.module";
import { SupportModule } from "./modules/support/support.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        path.resolve(process.cwd(), ".env"),
        path.resolve(process.cwd(), "apps/api/.env"),
        path.resolve(process.cwd(), "../.env"),
        path.resolve(__dirname, "../../.env"),
        path.resolve(__dirname, "../../../.env"),
      ],
      validate: validateConfig,
    }),
    DatabaseModule,
    RedisModule,
    HealthModule,
    AuthModule,
    CampusModule,
    StorageModule,
    VendorModule,
    CatalogModule,
    RunnerModule,
    OrderModule,
    DispatchModule,
    ChatModule,
    AdminModule,
    WorkerModule,
    LedgerModule,
    InquiryModule,
    PaymentsModule,
    PayoutsModule,
    NotificationModule,
    SupportModule,
    BullModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get<string>("REDIS_HOST", "localhost"),
          port: config.get<number>("REDIS_PORT", 6379),
          password: config.get<string>("REDIS_PASSWORD") || undefined,
        },
      }),
    }),
    ThrottlerModule.forRootAsync({
      inject: ["REDIS_CLIENT"],
      useFactory: (redis: Redis) => ({
        throttlers: [{ name: "default", ttl: 60_000, limit: 300 }],
        storage: new RedisThrottlerStorage(redis),
        // The e2e suites register many accounts from one IP; limits are covered by unit tests instead.
        skipIf: () => process.env.NODE_ENV === "test",
      }),
    }),
  ],
  providers: [
    {
      provide: APP_FILTER,
      useClass: GlobalExceptionFilter,
    },
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    },
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
