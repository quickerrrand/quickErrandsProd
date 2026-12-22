import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  UseGuards,
  ParseUUIDPipe,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from "@nestjs/swagger";
import { ChatService, ChatMessageView } from "./chat.service";
import { SendMessageDto } from "./dto/chat.dto";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";

@ApiTags("Order In-App Messaging")
@Controller("orders/:orderId/messages")
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Post()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: "Send a message within an order's secure channel" })
  @ApiResponse({ status: 201, description: "Message sent" })
  async sendMessage(
    @CurrentUser("id") senderId: string,
    @Param("orderId", ParseUUIDPipe) orderId: string,
    @Body() dto: SendMessageDto,
  ): Promise<ChatMessageView> {
    return this.chatService.sendMessage(senderId, orderId, dto.messageText, dto.attachmentKey);
  }

  @Get()
  @ApiOperation({ summary: "Get order conversation message history" })
  async getMessages(
    @CurrentUser("id") actorId: string,
    @Param("orderId", ParseUUIDPipe) orderId: string,
  ): Promise<ChatMessageView[]> {
    return this.chatService.getMessages(actorId, orderId);
  }
}
