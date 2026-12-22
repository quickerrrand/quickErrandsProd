import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  Headers,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from "@nestjs/swagger";
import { PaymentsService } from "./payments.service";
import {
  InitializePaymentDto,
  PaymentInitializationResponseDto,
  PaymentVerificationResponseDto,
} from "./dto/payment.dto";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Public } from "../../common/decorators/public.decorator";

@ApiTags("Payments & Checkout")
@Controller("payments")
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post(["orders/:orderId/initialize", "initialize/:orderId"])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Initialize live Paystack transaction for an order" })
  @ApiResponse({
    status: 200,
    description: "Transaction initialized with authorization URL",
    type: PaymentInitializationResponseDto,
  })
  async initializePayment(
    @CurrentUser("id") buyerId: string,
    @Param("orderId", new ParseUUIDPipe()) orderId: string,
    @Body() dto: InitializePaymentDto,
  ): Promise<PaymentInitializationResponseDto> {
    return this.paymentsService.initializeOrderPayment(buyerId, orderId, dto);
  }

  @Get("verify/:reference")
  @ApiOperation({ summary: "Verify the caller's own transaction by reference and settle the order" })
  @ApiResponse({
    status: 200,
    description: "Authoritative payment status for this reference",
    type: PaymentVerificationResponseDto,
  })
  async verifyPayment(
    @CurrentUser("id") buyerId: string,
    @Param("reference") reference: string,
  ): Promise<PaymentVerificationResponseDto> {
    return this.paymentsService.verifyForBuyer(buyerId, reference);
  }

  @Post("webhook")
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Paystack webhook endpoint for asynchronous payment event settlement" })
  async handleWebhook(
    @Req() req: any,
    @Headers("x-paystack-signature") signature: string,
    @Body() body: any,
  ): Promise<{ received: boolean }> {
    // The signature covers the exact bytes Paystack sent (main.ts enables rawBody).
    const rawBody = req.rawBody || JSON.stringify(body);
    return this.paymentsService.handleWebhook(rawBody, signature, body);
  }
}
