import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { databaseSsl } from "./tls";

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const dbUrl = configService.get<string>("DATABASE_URL");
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
          ssl: databaseSsl(configService.get<string>("DB_SSL"), configService.get<string>("DB_SSL_CA")),
          autoLoadEntities: true,
          synchronize: false, // In production and standard dev, always rely on reviewed migrations
        };
      },
    }),
  ],
})
export class DatabaseModule {}
