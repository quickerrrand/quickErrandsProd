import { Module, Global } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import Redis from "ioredis";
import { RedisService } from "./redis.service";

@Global()
@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: "REDIS_CLIENT",
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const redisUrl = config.get<string>("REDIS_URL");
        if (redisUrl) {
          return new Redis(redisUrl, {
            maxRetriesPerRequest: null,
          });
        }
        return new Redis({
          host: config.get<string>("REDIS_HOST", "localhost"),
          port: config.get<number>("REDIS_PORT", 6379),
          password: config.get<string>("REDIS_PASSWORD") || undefined,
          maxRetriesPerRequest: null, // Required by BullMQ
        });
      },
    },
    {
      provide: RedisService,
      inject: ["REDIS_CLIENT"],
      useFactory: (redisClient: Redis) => new RedisService(redisClient),
    },
  ],
  exports: ["REDIS_CLIENT", RedisService],
})
export class RedisModule {}
