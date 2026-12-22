import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  Headers,
  UseGuards,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiHeader } from "@nestjs/swagger";
import { OrderService, OrderView } from "./order.service";
import { PricingService } from "./pricing.service";
import { serviceAvailability, ServiceAvailability } from "./service-availability";
import {
  AdminCancelOrderDto,
  AdminOrdersQueryDto,
  CancelOrderDto,
  ConfirmPriceRevisionDto,
  CreateOrderDto,
  CreatePricingPolicyDto,
  PricingReasonDto,
  HandoverPinDto,
  OrderQuoteRequestDto,
  OrderQuoteResponseDto,
  PaginationQueryDto,
  RevisePriceDto,
  UpdateOrderStatusDto,
} from "./dto/order.dto";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { Public } from "../../common/decorators/public.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { AccountRoleType } from "../auth/entities/account-role.entity";

@ApiTags("Orders & Checkout")
@Controller("orders")
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class OrderController {
  constructor(private readonly orderService: OrderService) {}

  @Post("quote")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Server-authoritative price quote (stored ~10 min) and Express eligibility" })
  @ApiResponse({ status: 200, type: OrderQuoteResponseDto })
  async getOrderQuote(@CurrentUser("id") buyerId: string, @Body() dto: OrderQuoteRequestDto): Promise<OrderQuoteResponseDto> {
    return this.orderService.calculateOrderQuote(buyerId, dto);
  }

  @Post()
  @ApiHeader({ name: "Idempotency-Key", required: true, description: "Unique per checkout attempt; replays return the same order" })
  @ApiOperation({ summary: "Create an order from a quote" })
  async createOrder(
    @CurrentUser("id") buyerId: string,
    @Headers("idempotency-key") idempotencyKey: string | undefined,
    @Body() dto: CreateOrderDto,
  ): Promise<OrderView> {
    return this.orderService.createOrder(buyerId, idempotencyKey, dto);
  }

  @Get("me")
  @ApiOperation({ summary: "Current buyer's orders (paginated, max 50)" })
  async listMyOrders(@CurrentUser("id") buyerId: string, @Query() q: PaginationQueryDto): Promise<OrderView[]> {
    return this.orderService.listBuyerOrders(buyerId, q.page, q.limit);
  }

  @Get(":id")
  @ApiOperation({ summary: "Get order details by ID" })
  async getOrder(
    @Param("id", ParseUUIDPipe) orderId: string,
    @CurrentUser("id") actorId: string,
    @CurrentUser("roles") roles: string[] | undefined,
  ): Promise<OrderView> {
    return this.orderService.getOrderById(orderId, actorId, roles?.includes("SUPER_ADMIN") ? "SUPER_ADMIN" : undefined);
  }

  @Post(":id/cancel")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Cancel an unpaid order as its buyer" })
  async cancelOrder(
    @Param("id", ParseUUIDPipe) orderId: string,
    @CurrentUser("id") buyerId: string,
    @Body() dto: CancelOrderDto,
  ): Promise<OrderView> {
    return this.orderService.cancelOrderByBuyer(buyerId, orderId, dto.cancelReason);
  }

  @Post(":id/confirm-price")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Buyer approves or rejects a vendor price revision" })
  async confirmPriceRevision(
    @Param("id", ParseUUIDPipe) orderId: string,
    @CurrentUser("id") buyerId: string,
    @Body() dto: ConfirmPriceRevisionDto,
  ): Promise<OrderView> {
    return this.orderService.confirmPriceRevision(buyerId, orderId, dto);
  }

  @Post(":id/simulate-payment")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "DEV ONLY (ENABLE_PAYMENT_SIMULATION=true, non-production): simulate the buyer's payment; 404 otherwise" })
  async simulatePayment(@Param("id", ParseUUIDPipe) orderId: string, @CurrentUser("id") buyerId: string): Promise<OrderView> {
    return this.orderService.simulatePayment(buyerId, orderId);
  }
}

/** Vendor routes check membership role in the service (owner/manager/staff), not owner-only. */
@ApiTags("Vendor Order Management")
@Controller("vendors/:vendorId/orders")
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class VendorOrderController {
  constructor(private readonly orderService: OrderService) {}

  @Get()
  @ApiOperation({ summary: "Vendor's orders (paginated, max 50)" })
  async listVendorOrders(
    @Param("vendorId", ParseUUIDPipe) vendorId: string,
    @CurrentUser("id") accountId: string,
    @Query() q: PaginationQueryDto,
  ): Promise<OrderView[]> {
    return this.orderService.listVendorOrders(accountId, vendorId, q.page, q.limit);
  }

  @Post(":id/revise-price")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Propose line-by-line price/quantity revision (buyer must approve)" })
  async reviseOrderPrice(
    @Param("vendorId", ParseUUIDPipe) vendorId: string,
    @Param("id", ParseUUIDPipe) orderId: string,
    @CurrentUser("id") accountId: string,
    @Body() dto: RevisePriceDto,
  ): Promise<OrderView> {
    return this.orderService.reviseOrderPrice(accountId, vendorId, orderId, dto);
  }

  @Patch(":id/status")
  @ApiOperation({ summary: "Update fulfilment status (vendor transitions only)" })
  async updateVendorOrderStatus(
    @Param("vendorId", ParseUUIDPipe) vendorId: string,
    @Param("id", ParseUUIDPipe) orderId: string,
    @CurrentUser("id") accountId: string,
    @Body() dto: UpdateOrderStatusDto,
  ): Promise<OrderView> {
    return this.orderService.updateVendorOrderStatus(accountId, vendorId, orderId, dto.status, dto.reasonCode, dto.cancelReason);
  }

  @Post(":id/handover")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Counter handover: enter the buyer's PIN (pickup orders) or the runner's pickup PIN (delivery)" })
  async confirmHandover(
    @Param("vendorId", ParseUUIDPipe) vendorId: string,
    @Param("id", ParseUUIDPipe) orderId: string,
    @CurrentUser("id") accountId: string,
    @Body() dto: HandoverPinDto,
  ): Promise<OrderView> {
    return this.orderService.confirmHandover(accountId, vendorId, orderId, dto.pin);
  }
}

@ApiTags("Services")
@Controller("services")
export class ServiceAvailabilityController {
  @Public()
  @Get("availability")
  @ApiOperation({ summary: "Which services can be ordered right now" })
  availability(): ServiceAvailability[] {
    return serviceAvailability();
  }
}

@ApiTags("Super Admin Operations")
@Controller("admin")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(AccountRoleType.SUPER_ADMIN)
@ApiBearerAuth()
export class AdminOrderController {
  constructor(
    private readonly orderService: OrderService,
    private readonly pricingService: PricingService,
  ) {}

  @Get("orders")
  async listOrders(@Query() q: AdminOrdersQueryDto) {
    return this.orderService.listOrdersForAdmin(q.status, q.page, q.limit);
  }

  @Post("orders/:id/cancel")
  @HttpCode(HttpStatus.OK)
  async cancelOrder(
    @Param("id", ParseUUIDPipe) orderId: string,
    @CurrentUser("id") adminId: string,
    @Body() dto: AdminCancelOrderDto,
  ): Promise<OrderView> {
    return this.orderService.cancelOrderByAdmin(adminId, orderId, dto);
  }

  @Get("pricing-policies")
  async listPolicies() {
    return this.pricingService.listPolicies();
  }

  @Post("pricing-policies")
  async createPolicy(@CurrentUser("id") adminId: string, @Body() dto: CreatePricingPolicyDto) {
    const { reasonCode, note, ...input } = dto;
    return this.pricingService.createDraft(adminId, input, { reasonCode, note });
  }

  @Post("pricing-policies/:id/approve")
  @HttpCode(HttpStatus.OK)
  async approvePolicy(
    @CurrentUser("id") adminId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() reason: PricingReasonDto,
  ) {
    return this.pricingService.approve(adminId, id, reason);
  }
}
