import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { ConfigModule, ConfigService } from "@nestjs/config";

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const dbUrl = configService.get<string>("DATABASE_URL");
        const isSsl = configService.get<string>("DB_SSL") === "true";
        return {
          type: "postgres",
          ...(dbUrl
            ? { url: dbUrl }
            : {
                host: configService.get<string>("DB_HOST", "localhost"),
                port: configService.get<number>("DB_PORT", 5432),
                username: configService.get<string>("DB_USER", "postgres"),
                password: configService.get<string>("DB_PASSWORD", "postgres"),
                database: configService.get<string>("DB_NAME", "quickerrand"),
              }),
          ssl: isSsl ? { rejectUnauthorized: false } : false,
          autoLoadEntities: true,
          synchronize: false, // In production and standard dev, always rely on reviewed migrations
        };
      },
    }),
  ],
})
export class DatabaseModule {}
