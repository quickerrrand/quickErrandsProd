import {
  Controller,
  Post,
  Delete,
  Body,
  Get,
  Patch,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from "@nestjs/swagger";
import { NotificationService, NotificationView } from "./notification.service";
import { ListNotificationsDto, SubscribePushDto, UnsubscribePushDto } from "./dto/notification.dto";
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

  @Get()
  @ApiOperation({ summary: "List the authenticated user's notifications" })
  async listNotifications(
    @CurrentUser("id") userId: string,
    @Query() query: ListNotificationsDto,
  ): Promise<{ data: NotificationView[]; unreadCount: number }> {
    return this.notificationService.listForUser(userId, query.limit);
  }

  @Patch("read-all")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Mark all authenticated-user notifications as read" })
  async markAllRead(@CurrentUser("id") userId: string): Promise<void> {
    await this.notificationService.markAllRead(userId);
  }

  @Patch(":id/read")
  @ApiOperation({ summary: "Mark one of the authenticated user's notifications as read" })
  async markRead(
    @CurrentUser("id") userId: string,
    @Param("id", ParseUUIDPipe) notificationId: string,
  ): Promise<NotificationView> {
    return this.notificationService.markRead(userId, notificationId);
  }
}
