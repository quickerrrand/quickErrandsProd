import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { ConfigModule } from "@nestjs/config";
import { PushSubscription } from "./entities/push-subscription.entity";
import { Notification } from "./entities/notification.entity";
import { Account } from "../auth/entities/account.entity";
import { OutboxMessage } from "../../common/outbox/entities/outbox-message.entity";
import { DispatchModule } from "../dispatch/dispatch.module";
import { WebPushService } from "./services/web-push.service";
import { SmsService } from "./services/sms.service";
import { EmailService } from "./services/email.service";
import { NotificationService } from "./notification.service";
import { NotificationController } from "./notification.controller";

@Module({
  imports: [
    TypeOrmModule.forFeature([PushSubscription, Notification, Account, OutboxMessage]),
    ConfigModule,
    DispatchModule,
  ],
  controllers: [NotificationController],
  providers: [WebPushService, SmsService, EmailService, NotificationService],
  exports: [NotificationService, WebPushService, SmsService, EmailService],
})
export class NotificationModule {}
