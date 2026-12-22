import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
  Logger,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository, DataSource } from "typeorm";
import { Order, OrderStatus, CheckoutMode } from "../orders/entities/order.entity";
import { PaymentIntent, PaymentStatus } from "../orders/entities/payment-intent.entity";
import {
  InventoryReservation,
  ReservationStatus,
} from "../orders/entities/inventory-reservation.entity";
import { CatalogItem } from "../catalog/entities/catalog-item.entity";
import { Account } from "../auth/entities/account.entity";
import { LedgerService } from "../ledger/ledger.service";
import { DispatchService } from "../dispatch/dispatch.service";
import { PaystackService, PaystackVerifyResponse } from "./paystack.service";
import { InitializePaymentDto, PaymentInitializationResponseDto } from "./dto/payment.dto";

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    @InjectRepository(Order)
    private readonly orderRepo: Repository<Order>,
    @InjectRepository(PaymentIntent)
    private readonly paymentRepo: Repository<PaymentIntent>,
    @InjectRepository(Account)
    private readonly accountRepo: Repository<Account>,
    @InjectRepository(InventoryReservation)
    private readonly reservationRepo: Repository<InventoryReservation>,
    @InjectRepository(CatalogItem)
    private readonly catalogRepo: Repository<CatalogItem>,
    private readonly paystackService: PaystackService,
    private readonly ledgerService: LedgerService,
    private readonly dispatchService: DispatchService,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Initializes live payment for an order via Paystack.
   * Enforces buyer ownership, payable order status, and authoritative server amounts.
   */
  async initializeOrderPayment(
    buyerId: string,
    orderId: string,
    dto: InitializePaymentDto,
  ): Promise<PaymentInitializationResponseDto> {
    const order = await this.orderRepo.findOne({
      where: { id: orderId },
      relations: ["paymentIntent"],
    });

    if (!order) {
      throw new NotFoundException(`Order ${orderId} not found`);
    }

    if (order.buyerId !== buyerId) {
      throw new ForbiddenException("You are not authorized to pay for this order");
    }

    const payableStatuses = [
      OrderStatus.AWAITING_PAYMENT,
      OrderStatus.PAYMENT_REQUIRED,
      OrderStatus.SUBMITTED,
    ];

    if (!payableStatuses.includes(order.status)) {
      // Idempotency: if already paid, inform buyer
      if (
        [
          OrderStatus.CONFIRMED,
          OrderStatus.PAYMENT_CONFIRMED,
          OrderStatus.PREPARING,
          OrderStatus.PACKING,
          OrderStatus.READY_FOR_PICKUP,
          OrderStatus.RUNNER_ASSIGNED,
          OrderStatus.IN_TRANSIT,
          OrderStatus.DELIVERED,
        ].includes(order.status)
      ) {
        throw new ConflictException("Order has already been paid and confirmed");
      }
      throw new BadRequestException(
        `Order is in status ${order.status} and cannot accept payment at this time`,
      );
    }

    const buyer = await this.accountRepo.findOne({ where: { id: buyerId } });
    if (!buyer || !buyer.email) {
      throw new BadRequestException("Buyer account email is required to process payment");
    }

    // Generate unique, collision-resistant payment reference
    const timestamp = Date.now();
    const reference = `QE-${order.orderNumber}-${timestamp.toString().slice(-4)}`;

    // Create or update PaymentIntent record
    let paymentIntent = await this.paymentRepo.findOne({ where: { orderId } });
    if (!paymentIntent) {
      paymentIntent = this.paymentRepo.create({
        orderId,
        amountKobo: order.totalKobo,
        currency: "NGN",
        status: PaymentStatus.PENDING,
        provider: "PAYSTACK",
        providerReference: reference,
        simulationMode: false,
        idempotencyKey: `pi_paystack_${orderId}_${timestamp}`,
      });
    } else {
      paymentIntent.provider = "PAYSTACK";
      paymentIntent.providerReference = reference;
      paymentIntent.amountKobo = order.totalKobo;
      paymentIntent.status = PaymentStatus.PENDING;
    }
    await this.paymentRepo.save(paymentIntent);

    // Call Paystack Gateway
    const initResult = await this.paystackService.initializeTransaction({
      email: buyer.email,
      amountKobo: order.totalKobo,
      reference,
      callbackUrl: dto.callbackUrl,
      metadata: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        buyerId: order.buyerId,
        serviceType: order.serviceType,
      },
    });

    return {
      authorizationUrl: initResult.authorizationUrl,
      reference: initResult.reference,
      accessCode: initResult.accessCode,
      amountKobo: order.totalKobo,
      currency: "NGN",
    };
  }

  /**
   * Authoritative transaction verification and settlement.
   * Can be triggered by buyer redirect or webhook.
   * Strictly idempotent: executing multiple times produces the same outcome without duplicate ledger entries.
   */
  async settleOrderPayment(
    reference: string,
    preVerified?: PaystackVerifyResponse,
  ): Promise<{ order: Order; paymentIntent: PaymentIntent; alreadySettled: boolean }> {
    // 1. Authoritative Gateway Verification
    const verification = preVerified || (await this.paystackService.verifyTransaction(reference));

    if (verification.status !== "success") {
      this.logger.warn(
        `Attempted settlement for non-successful transaction ${reference}: status=${verification.status}`,
      );
      throw new BadRequestException(
        `Payment was not completed successfully. Gateway status: ${verification.status}`,
      );
    }

    // 2. Identify the order by payment reference or metadata
    let paymentIntent = await this.paymentRepo.findOne({
      where: { providerReference: reference },
      relations: ["order"],
    });

    let orderId = paymentIntent?.orderId || verification.metadata?.orderId;
    if (!orderId && reference.startsWith("QE-")) {
      const parts = reference.split("-");
      if (parts.length >= 3) {
        const orderNumber = `${parts[0]}-${parts[1]}-${parts[2]}`;
        const foundOrder = await this.orderRepo.findOne({ where: { orderNumber } });
        if (foundOrder) orderId = foundOrder.id;
      }
    }

    if (!orderId) {
      throw new NotFoundException(`Could not match payment reference ${reference} to an active order`);
    }

    const order = await this.orderRepo.findOne({
      where: { id: orderId },
      relations: ["lineSnapshots", "paymentIntent"],
    });

    if (!order) {
      throw new NotFoundException(`Order ${orderId} not found`);
    }

    // 3. Idempotency Check: if already settled and paid, return gracefully
    if (order.paymentIntent && order.paymentIntent.status === PaymentStatus.PAID) {
      this.logger.log(`Payment for order ${order.id} (ref ${reference}) was already settled.`);
      return {
        order,
        paymentIntent: order.paymentIntent,
        alreadySettled: true,
      };
    }

    // 4. Invariant Verification: Amount and Currency must match exactly
    if (verification.amountKobo !== order.totalKobo) {
      this.logger.error(
        `Payment amount mismatch for order ${order.id}: expected ${order.totalKobo} kobo, received ${verification.amountKobo} kobo`,
      );
      throw new BadRequestException(
        `Payment amount mismatch: expected ${order.totalKobo} kobo, received ${verification.amountKobo} kobo`,
      );
    }

    if (verification.currency?.toUpperCase() !== "NGN") {
      throw new BadRequestException(`Invalid currency: ${verification.currency}. Expected NGN.`);
    }

    // 5. Atomic Transaction: Settle Payment, Update Order, Commit Inventory, Post to Ledger
    return this.dataSource.transaction(async (em) => {
      // Refresh PaymentIntent with lock or create
      paymentIntent = await em.findOne(PaymentIntent, {
        where: { orderId: order.id },
        lock: { mode: "pessimistic_write" },
      });

      // A concurrent gateway callback can arrive after the initial check above.
      // Re-check under the payment-intent lock before creating ledger postings.
      if (paymentIntent?.status === PaymentStatus.PAID) {
        return {
          order,
          paymentIntent,
          alreadySettled: true,
        };
      }

      if (!paymentIntent) {
        paymentIntent = em.create(PaymentIntent, {
          orderId: order.id,
          amountKobo: order.totalKobo,
          currency: "NGN",
          idempotencyKey: `pi_paystack_${order.id}_${Date.now()}`,
        });
      }

      paymentIntent.status = PaymentStatus.PAID;
      paymentIntent.provider = "PAYSTACK";
      paymentIntent.providerReference = reference;
      paymentIntent.simulationMode = false;
      await em.save(PaymentIntent, paymentIntent);

      // Commit inventory reservations permanently
      const reservations = await em.find(InventoryReservation, {
        where: { orderId: order.id, status: ReservationStatus.ACTIVE },
      });

      for (const res of reservations) {
        const item = await em.findOne(CatalogItem, {
          where: { id: res.catalogItemId },
          lock: { mode: "pessimistic_write" },
        });
        if (item) {
          if (item.stock !== undefined && item.stock !== null) {
            item.stock = Math.max(0, item.stock - res.quantity);
          }
          item.reservedStock = Math.max(0, (item.reservedStock || 0) - res.quantity);
          await em.save(CatalogItem, item);
        }
        res.status = ReservationStatus.CONFIRMED;
        await em.save(InventoryReservation, res);
      }

      // Update Order Status
      const isNonVendorDelivery =
        !order.vendorId && order.fulfillmentMode?.toUpperCase() === "DELIVERY";

      if (isNonVendorDelivery) {
        order.status = OrderStatus.READY_FOR_PICKUP;
      } else {
        order.status = OrderStatus.CONFIRMED;
      }

      const savedOrder = await em.save(Order, order);

      // Record double-entry financial ledger transaction
      try {
        await this.ledgerService.recordOrderPayment({
          orderId: order.id,
          subtotalKobo: order.subtotalKobo,
          deliveryFeeKobo: order.deliveryFeeKobo,
          serviceFeeKobo: order.serviceFeeKobo,
          packagingFeeKobo: order.packagingFeeKobo,
          tipKobo: order.tipKobo,
          totalKobo: order.totalKobo,
          vendorId: order.vendorId,
          runnerId: undefined, // Runner cut assigned once dispatched/accepted
        }, em);
        this.logger.log(`Balanced double-entry ledger postings recorded for order ${order.id}`);
      } catch (ledgerErr: any) {
        this.logger.error(`Failed to record ledger postings for order ${order.id}: ${ledgerErr.message}`);
        // In strict mode, transaction rollback ensures no un-ledgered payments exist
        throw ledgerErr;
      }

      // If non-vendor order is ready for pickup, initiate dispatch runner search
      if (isNonVendorDelivery) {
        try {
          await this.dispatchService.initiateDispatch(savedOrder.id, undefined, em);
        } catch (dispatchErr: any) {
          this.logger.warn(`Auto-dispatch initiation notice for order ${savedOrder.id}: ${dispatchErr.message}`);
        }
      }

      return {
        order: savedOrder,
        paymentIntent,
        alreadySettled: false,
      };
    });
  }

  /**
   * Ingests and verifies incoming Paystack Webhook events.
   */
  async handleWebhook(rawBody: Buffer | string, signature: string, eventPayload: any): Promise<{ received: boolean }> {
    const isValid = this.paystackService.verifyWebhookSignature(rawBody, signature);
    if (!isValid) {
      this.logger.warn("Received Paystack webhook with invalid signature");
      throw new BadRequestException("Invalid webhook signature");
    }

    const event = eventPayload?.event;
    const data = eventPayload?.data;

    this.logger.log(`Processing verified Paystack webhook: event=${event}, ref=${data?.reference}`);

    switch (event) {
      case "charge.success": {
        const reference = data?.reference;
        if (reference) {
          await this.settleOrderPayment(reference, {
            status: "success",
            amountKobo: data.amount,
            currency: data.currency,
            reference: data.reference,
            channel: data.channel,
            paidAt: data.paid_at,
            metadata: data.metadata,
          });
        }
        break;
      }

      case "charge.failed": {
        const reference = data?.reference;
        if (reference) {
          const paymentIntent = await this.paymentRepo.findOne({
            where: { providerReference: reference },
          });
          if (paymentIntent && paymentIntent.status !== PaymentStatus.PAID) {
            paymentIntent.status = PaymentStatus.FAILED;
            await this.paymentRepo.save(paymentIntent);
            this.logger.log(`Marked payment intent for ref ${reference} as FAILED`);
          }
        }
        break;
      }

      default:
        this.logger.log(`Ignored unhandled Paystack webhook event: ${event}`);
        break;
    }

    return { received: true };
  }
}
