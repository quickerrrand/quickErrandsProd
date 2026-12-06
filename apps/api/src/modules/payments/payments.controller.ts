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

  @Post("initialize/:orderId")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Initialize live Paystack transaction for an order" })
  @ApiResponse({
    status: 200,
    description: "Transaction initialized with authorization URL",
    type: PaymentInitializationResponseDto,
  })
  async initializePayment(
    @CurrentUser("id") buyerId: string,
    @Param("orderId") orderId: string,
    @Body() dto: InitializePaymentDto,
  ): Promise<PaymentInitializationResponseDto> {
    return this.paymentsService.initializeOrderPayment(buyerId, orderId, dto);
  }

  @Get("verify/:reference")
  @Public()
  @ApiOperation({ summary: "Verify transaction by reference and settle order" })
  @ApiResponse({
    status: 200,
    description: "Transaction verified and order settled",
    type: PaymentVerificationResponseDto,
  })
  async verifyPayment(
    @Param("reference") reference: string,
  ): Promise<PaymentVerificationResponseDto> {
    const result = await this.paymentsService.settleOrderPayment(reference);
    return {
      orderId: result.order.id,
      status: result.paymentIntent.status,
      reference,
      amountKobo: result.order.totalKobo,
      currency: "NGN",
      alreadySettled: result.alreadySettled,
    };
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
    const rawBody = req.rawBody || JSON.stringify(body);
    return this.paymentsService.handleWebhook(rawBody, signature, body);
  }
}
