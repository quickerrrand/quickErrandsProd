import {
  Controller,
  Post,
  Delete,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from "@nestjs/swagger";
import { NotificationService } from "./notification.service";
import { SubscribePushDto, UnsubscribePushDto, SendNotificationDto } from "./dto/notification.dto";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";

@ApiTags("Notifications & Runner Alerting")
@Controller("notifications")
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  @Post("subscribe")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Register or update browser Web Push subscription for authenticated user" })
  @ApiResponse({ status: 200, description: "Subscription saved successfully" })
  async subscribePush(
    @CurrentUser("id") userId: string,
    @Body() dto: SubscribePushDto,
  ): Promise<{ success: boolean }> {
    await this.notificationService.saveSubscription(userId, dto);
    return { success: true };
  }

  @Delete("unsubscribe")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Deactivate browser Web Push subscription for authenticated user" })
  @ApiResponse({ status: 200, description: "Subscription deactivated" })
  async unsubscribePush(
    @CurrentUser("id") userId: string,
    @Body() dto: UnsubscribePushDto,
  ): Promise<{ success: boolean }> {
    await this.notificationService.deactivateSubscription(userId, dto.endpoint);
    return { success: true };
  }

  @Post("test-alert")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Send a test notification alert to authenticated user" })
  async sendTestAlert(
    @CurrentUser("id") userId: string,
    @Body() dto: Partial<SendNotificationDto>,
  ): Promise<{ success: boolean }> {
    await this.notificationService.sendOrderStatusAlert(
      userId,
      "TEST-001",
      dto.title || "QuickErrand Test Alert",
      dto.body || "This is a test notification verifying Web Push and WebSocket delivery.",
      dto.data,
    );
    return { success: true };
  }
}
