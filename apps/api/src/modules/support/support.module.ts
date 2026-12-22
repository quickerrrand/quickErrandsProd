import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { NotificationModule } from "../notifications/notification.module";
import { Order } from "../orders/entities/order.entity";
import { SupportController } from "./support.controller";
import { SupportTicket } from "./entities/support-ticket.entity";
import { SupportService } from "./support.service";

@Module({
  imports: [TypeOrmModule.forFeature([SupportTicket, Order]), NotificationModule],
  controllers: [SupportController],
  providers: [SupportService],
})
export class SupportModule {}
