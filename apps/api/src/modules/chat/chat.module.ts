import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { ChatMessage } from "./entities/chat-message.entity";
import { Order } from "../orders/entities/order.entity";
import { RunnerAssignment } from "../dispatch/entities/runner-assignment.entity";
import { ChatService } from "./chat.service";
import { ChatController } from "./chat.controller";
import { StorageModule } from "../../common/storage/storage.module";
import { DispatchModule } from "../dispatch/dispatch.module";

@Module({
  imports: [TypeOrmModule.forFeature([ChatMessage, Order, RunnerAssignment]), StorageModule, DispatchModule],
  controllers: [ChatController],
  providers: [ChatService],
  exports: [ChatService],
})
export class ChatModule {}
