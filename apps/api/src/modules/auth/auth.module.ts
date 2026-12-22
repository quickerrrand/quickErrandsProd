import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { ConfigModule, ConfigService } from "@nestjs/config";

import { Account } from "./entities/account.entity";
import { AccountRole } from "./entities/account-role.entity";
import { AuthService } from "./auth.service";
import { AuthController } from "./auth.controller";
import { PasswordService } from "./password.service";
import { JwtStrategy } from "./jwt.strategy";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { OtpService } from "./otp.service";
import { SmsService } from "../notifications/services/sms.service";
import { EmailService } from "../notifications/services/email.service";
import { PushSubscription } from "../notifications/entities/push-subscription.entity";
import { parseDurationSeconds } from "../../config/duration";

@Module({
  imports: [
    TypeOrmModule.forFeature([Account, AccountRole, PushSubscription]),
    PassportModule.register({ defaultStrategy: "jwt" }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>("JWT_SECRET"),
        signOptions: { expiresIn: parseDurationSeconds(config.get<string>("JWT_EXPIRES_IN") || "15m") },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, PasswordService, OtpService, SmsService, EmailService, JwtStrategy, JwtAuthGuard, RolesGuard],
  exports: [AuthService, JwtAuthGuard, RolesGuard, PassportModule, JwtModule],
})
export class AuthModule {}
