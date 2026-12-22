import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from "@nestjs/swagger";
import { OrderService } from "./order.service";
import { Order } from "./entities/order.entity";
import { PaymentIntent } from "./entities/payment-intent.entity";
import {
  CreateOrderDto,
  UpdateOrderStatusDto,
  CancelOrderDto,
  OrderQuoteRequestDto,
  OrderQuoteResponseDto,
  RevisePriceDto,
  ConfirmPriceRevisionDto,
} from "./dto/order.dto";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { VendorMembershipGuard } from "../../common/guards/vendor-membership.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";

@ApiTags("Orders & Checkout")
@Controller("orders")
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class OrderController {
  constructor(private readonly orderService: OrderService) {}

  @Post("quote")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Get server-authoritative price quote and determine Express Checkout eligibility" })
  @ApiResponse({ status: 200, description: "Authoritative order quote with eligibility determination", type: OrderQuoteResponseDto })
  async getOrderQuote(
    @CurrentUser("id") buyerId: string,
    @Body() dto: OrderQuoteRequestDto,
  ): Promise<OrderQuoteResponseDto> {
    return this.orderService.calculateOrderQuote(buyerId, dto);
  }

  @Post()
  @ApiOperation({ summary: "Create and submit an order (AWAITING_PAYMENT for Express, AWAITING_VENDOR_CONFIRMATION for Manual)" })
  @ApiResponse({ status: 201, description: "Order created successfully" })
  async createOrder(
    @CurrentUser("id") buyerId: string,
    @Body() dto: CreateOrderDto,
  ): Promise<Order> {
    return this.orderService.createOrder(buyerId, dto);
  }

  @Get("me")
  @ApiOperation({ summary: "Get current buyer order history" })
  async listMyOrders(@CurrentUser("id") buyerId: string): Promise<Order[]> {
    return this.orderService.listBuyerOrders(buyerId);
  }

  @Get(":id")
  @ApiOperation({ summary: "Get order details by ID" })
  async getOrder(
    @Param("id") orderId: string,
    @CurrentUser("id") actorId: string,
    @CurrentUser("activeRole") role: string,
  ): Promise<Order> {
    return this.orderService.getOrderById(orderId, actorId, role);
  }

  @Post(":id/cancel")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Cancel an eligible order as its buyer" })
  async cancelOrder(
    @Param("id") orderId: string,
    @CurrentUser("id") buyerId: string,
    @Body() dto: CancelOrderDto,
  ): Promise<Order> {
    return this.orderService.cancelOrderByBuyer(buyerId, orderId, dto.cancelReason);
  }

  @Post(":id/confirm-price")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Buyer approves or rejects proposed price revision" })
  async confirmPriceRevision(
    @Param("id") orderId: string,
    @CurrentUser("id") buyerId: string,
    @Body() dto: ConfirmPriceRevisionDto,
  ): Promise<Order> {
    return this.orderService.confirmPriceRevision(buyerId, orderId, dto);
  }

  @Post(":id/simulate-payment")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Simulate successful payment (Test & Dev only; 403 in Production)" })
  async simulatePayment(
    @Param("id") orderId: string,
  ): Promise<{ order: Order; paymentIntent: PaymentIntent }> {
    return this.orderService.simulatePayment(orderId);
  }
}

@ApiTags("Vendor Order Management")
@Controller("vendors/:vendorId/orders")
@UseGuards(JwtAuthGuard, VendorMembershipGuard)
@ApiBearerAuth()
export class VendorOrderController {
  constructor(private readonly orderService: OrderService) {}

  @Get()
  @ApiOperation({ summary: "Get vendor's incoming and active orders" })
  async listVendorOrders(@Param("vendorId") vendorId: string): Promise<Order[]> {
    return this.orderService.listVendorOrders(vendorId);
  }

  @Post(":id/revise-price")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Vendor proposes price or substitution revision" })
  async reviseOrderPrice(
    @Param("vendorId") vendorId: string,
    @Param("id") orderId: string,
    @CurrentUser("id") vendorOwnerId: string,
    @Body() dto: RevisePriceDto,
  ): Promise<Order> {
    return this.orderService.reviseOrderPrice(vendorOwnerId, vendorId, orderId, dto);
  }

  @Patch(":id/status")
  @ApiOperation({ summary: "Update a vendor-owned order's fulfillment status" })
  async updateVendorOrderStatus(
    @Param("vendorId") vendorId: string,
    @Param("id") orderId: string,
    @CurrentUser("id") vendorOwnerId: string,
    @Body() dto: UpdateOrderStatusDto,
  ): Promise<Order> {
    return this.orderService.updateVendorOrderStatus(
      vendorOwnerId,
      vendorId,
      orderId,
      dto.status,
      dto.cancelReason,
    );
  }
}
