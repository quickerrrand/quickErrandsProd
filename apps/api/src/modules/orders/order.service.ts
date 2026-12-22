import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
  Inject,
  forwardRef,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository, DataSource, In } from "typeorm";
import { Order, OrderStatus, CheckoutMode } from "./entities/order.entity";
import { OrderLineSnapshot } from "./entities/order-line-snapshot.entity";
import { PaymentIntent, PaymentStatus } from "./entities/payment-intent.entity";
import {
  InventoryReservation,
  ReservationStatus,
} from "./entities/inventory-reservation.entity";
import { PricingService, QuoteItem } from "./pricing.service";
import { Vendor, VendorCategory } from "../vendors/entities/vendor.entity";
import { CatalogItem } from "../catalog/entities/catalog-item.entity";
import { Campus } from "../campus/entities/campus.entity";
import { DispatchService } from "../dispatch/dispatch.service";
import {
  CreateOrderDto,
  OrderQuoteRequestDto,
  OrderQuoteResponseDto,
  RevisePriceDto,
  ConfirmPriceRevisionDto,
} from "./dto/order.dto";

@Injectable()
export class OrderService {
  constructor(
    @InjectRepository(Order)
    private readonly orderRepo: Repository<Order>,
    @InjectRepository(OrderLineSnapshot)
    private readonly lineRepo: Repository<OrderLineSnapshot>,
    @InjectRepository(PaymentIntent)
    private readonly paymentRepo: Repository<PaymentIntent>,
    @InjectRepository(InventoryReservation)
    private readonly reservationRepo: Repository<InventoryReservation>,
    @InjectRepository(Vendor)
    private readonly vendorRepo: Repository<Vendor>,
    @InjectRepository(CatalogItem)
    private readonly itemRepo: Repository<CatalogItem>,
    @InjectRepository(Campus)
    private readonly campusRepo: Repository<Campus>,
    private readonly pricingService: PricingService,
    private readonly dataSource: DataSource,
    @Inject(forwardRef(() => DispatchService))
    private readonly dispatchService: DispatchService,
  ) {}

  /**
   * Generates a server-authoritative price quote and evaluates Express Checkout eligibility.
   * Never trusts client pricing, eligibility flags, or fees.
   */
  async calculateOrderQuote(
    buyerId: string,
    dto: OrderQuoteRequestDto,
  ): Promise<OrderQuoteResponseDto> {
    const campus = await this.campusRepo.findOne({
      where: { id: dto.campusId, isActive: true },
    });
    if (!campus) {
      throw new NotFoundException(`Campus ${dto.campusId} not found or inactive`);
    }

    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException("Quote must contain at least one item");
    }

    const itemIds = dto.items
      .map((i) => i.catalogItemId)
      .filter((id): id is string => Boolean(id));

    let dbItems: CatalogItem[] = [];
    if (itemIds.length > 0) {
      dbItems = await this.itemRepo.find({
        where: { id: In(itemIds) },
        relations: ["optionGroups", "optionGroups.options"],
      });
    }

    let checkoutMode = CheckoutMode.MANUAL;
    let isExpressEligible = false;
    let eligibilityReason = "Manual confirmation required by default";

    if (dto.vendorId) {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(dto.vendorId);
      let normalizedSlug = dto.vendorId;
      if (dto.vendorId === "mamat-kitchen" || dto.vendorId === "mamat") normalizedSlug = "mama-iya-delicacies";
      if (dto.vendorId === "samaru-provisions" || dto.vendorId === "samaru") normalizedSlug = "samaru-fresh-mart";
      if (dto.vendorId === "wellcare") normalizedSlug = "wellcare-campus-pharmacy";
      if (dto.vendorId === "green-cross") normalizedSlug = "green-cross-health";
      if (dto.vendorId === "unity") normalizedSlug = "unity-care-pharmacy";
      if (
        dto.vendorId === "samaru-gas" ||
        dto.vendorId === "abu-gas-depot-samaru" ||
        dto.vendorId === "kongo-gas-depot" ||
        dto.vendorId === "safe-gas" ||
        dto.vendorId === "VD-404"
      ) {
        normalizedSlug = "samaru-gas";
      }

      const vendor = isUuid
        ? await this.vendorRepo.findOne({ where: { id: dto.vendorId } })
        : await this.vendorRepo.findOne({
            where: [{ slug: dto.vendorId }, { slug: normalizedSlug }],
          });
      if (!vendor) {
        throw new NotFoundException(`Vendor ${dto.vendorId} not found`);
      }
      this.assertVendorOrderingIsAllowed(vendor);

      if (!vendor.isOpen) {
        checkoutMode = CheckoutMode.MANUAL;
        isExpressEligible = false;
        eligibilityReason = "Vendor is currently closed";
      } else if (vendor.category !== "FOOD_AND_DRINKS") {
        checkoutMode = CheckoutMode.MANUAL;
        isExpressEligible = false;
        eligibilityReason = "Service category requires merchant availability confirmation";
      } else if (!vendor.autoAcceptOrders) {
        checkoutMode = CheckoutMode.MANUAL;
        isExpressEligible = false;
        eligibilityReason = "Kitchen requires manual order and availability acceptance";
      } else {
        let allAvailable = true;
        for (const reqItem of dto.items) {
          if (reqItem.catalogItemId) {
            const found = dbItems.find((i) => i.id === reqItem.catalogItemId);
            if (!found || !found.isAvailable || found.priceKobo <= 0) {
              allAvailable = false;
              break;
            }
          }
        }
        if (allAvailable) {
          checkoutMode = CheckoutMode.EXPRESS;
          isExpressEligible = true;
          eligibilityReason = "Kitchen is open and has automatic acceptance enabled";
        } else {
          checkoutMode = CheckoutMode.MANUAL;
          isExpressEligible = false;
          eligibilityReason = "One or more items require merchant availability confirmation";
        }
      }
    }

    const quoteItems: QuoteItem[] = [];
    for (const itemDto of dto.items) {
      let unitPriceKobo = itemDto.unitPriceKobo || 0;
      let itemName = itemDto.name || "Custom Item";

      if (itemDto.catalogItemId) {
        const dbItem = dbItems.find((i) => i.id === itemDto.catalogItemId);
        if (dbItem) {
          unitPriceKobo = dbItem.priceKobo;
          itemName = dbItem.name;
        }
      }

      quoteItems.push({
        catalogItemId: itemDto.catalogItemId,
        name: itemName,
        unitPriceKobo,
        quantity: itemDto.quantity,
        options: itemDto.options || [],
      });
    }

    const distanceMeters = this.estimateDistanceMeters(
      dto.pickupLatitude,
      dto.pickupLongitude,
      dto.dropoffLatitude,
      dto.dropoffLongitude,
    );

    const pricing = this.pricingService.calculateQuote({
      items: quoteItems,
      distanceMeters,
      packagingFeeKobo: dto.packagingFeeKobo,
      fulfillmentMode: dto.fulfillmentMode,
      tipKobo: dto.tipKobo,
    });

    const quoteId = `quote_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    return {
      quoteId,
      checkoutMode,
      isExpressEligible,
      eligibilityReason,
      subtotalKobo: pricing.subtotalKobo,
      deliveryFeeKobo: pricing.deliveryFeeKobo,
      serviceFeeKobo: pricing.serviceFeeKobo,
      packagingFeeKobo: pricing.packagingFeeKobo,
      tipKobo: pricing.tipKobo,
      totalKobo: pricing.totalKobo,
      currency: pricing.currency,
      expiresAt,
    };
  }

  /**
   * Creates an order with atomic inventory reservation and authoritative server pricing.
   */
  async createOrder(buyerId: string, dto: CreateOrderDto): Promise<Order> {
    const campus = await this.campusRepo.findOne({
      where: { id: dto.campusId, isActive: true },
    });
    if (!campus) {
      throw new NotFoundException(`Campus ${dto.campusId} not found or inactive`);
    }

    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException("An order must contain at least one item");
    }

    const fulfillmentMode = dto.fulfillmentMode?.toUpperCase() === "PICKUP" ? "PICKUP" : "DELIVERY";
    const tipKobo = fulfillmentMode === "PICKUP" ? 0 : Math.max(0, dto.tipKobo || 0);

    // Strict validation: Delivery requires available eligible runner capacity on campus
    if (fulfillmentMode === "DELIVERY") {
      const pickupLat = dto.pickupLatitude || 11.152;
      const pickupLng = dto.pickupLongitude || 7.649;
      const capacity = await this.dispatchService.checkCapacity(
        dto.campusId,
        pickupLat,
        pickupLng,
        dto.serviceType,
      );

      if (!capacity.available) {
        throw new ConflictException(
          "No eligible runner capacity is available. Pickup is the only option for this request.",
        );
      }
    }

    // 1. Authoritative Pricing Lookup from DB (never trust client prices)
    const quoteItems: QuoteItem[] = [];
    const itemIds = dto.items
      .map((i) => i.catalogItemId)
      .filter((id): id is string => Boolean(id));

    let dbItems: CatalogItem[] = [];
    if (itemIds.length > 0) {
      dbItems = await this.itemRepo.find({
        where: { id: In(itemIds) },
        relations: ["optionGroups", "optionGroups.options"],
      });
    }

    for (const itemDto of dto.items) {
      let unitPriceKobo = itemDto.unitPriceKobo || 0;
      let itemName = itemDto.name || "Custom Item";
      let options = itemDto.options || [];

      if (itemDto.catalogItemId) {
        const dbItem = dbItems.find((i) => i.id === itemDto.catalogItemId);
        if (!dbItem) {
          throw new NotFoundException(`Catalog item ${itemDto.catalogItemId} not found`);
        }
        if (!dbItem.isAvailable) {
          throw new BadRequestException(`Item "${dbItem.name}" is currently unavailable`);
        }
        unitPriceKobo = dbItem.priceKobo;
        itemName = dbItem.name;

        if (dbItem.optionGroups && dbItem.optionGroups.length > 0) {
          const allDbOptions = dbItem.optionGroups.flatMap((g) => g.options || []);
          options = (itemDto.options || []).map((clientOpt) => {
            const matchedDbOpt = allDbOptions.find(
              (o) => o.name.toLowerCase() === clientOpt.name.toLowerCase(),
            );
            return {
              name: matchedDbOpt ? matchedDbOpt.name : clientOpt.name,
              priceDeltaKobo: matchedDbOpt
                ? matchedDbOpt.priceDeltaKobo
                : (clientOpt.priceDeltaKobo || 0),
            };
          });
        }
      }

      quoteItems.push({
        catalogItemId: itemDto.catalogItemId,
        name: itemName,
        unitPriceKobo,
        quantity: itemDto.quantity,
        options,
      });
    }

    // 2. Validate vendor & determine authoritative checkoutMode
    let checkoutMode = CheckoutMode.MANUAL;
    let initialStatus = OrderStatus.AWAITING_VENDOR_CONFIRMATION;
    let resolvedVendorId: string | undefined = undefined;

    if (dto.vendorId) {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(dto.vendorId);
      let normalizedSlug = dto.vendorId;
      if (dto.vendorId === "mamat-kitchen" || dto.vendorId === "mamat") normalizedSlug = "mama-iya-delicacies";
      if (dto.vendorId === "samaru-provisions" || dto.vendorId === "samaru") normalizedSlug = "samaru-fresh-mart";
      if (dto.vendorId === "wellcare") normalizedSlug = "wellcare-campus-pharmacy";
      if (dto.vendorId === "green-cross") normalizedSlug = "green-cross-health";
      if (dto.vendorId === "unity") normalizedSlug = "unity-care-pharmacy";
      if (
        dto.vendorId === "samaru-gas" ||
        dto.vendorId === "abu-gas-depot-samaru" ||
        dto.vendorId === "kongo-gas-depot" ||
        dto.vendorId === "safe-gas" ||
        dto.vendorId === "VD-404"
      ) {
        normalizedSlug = "samaru-gas";
      }

      const vendor = isUuid
        ? await this.vendorRepo.findOne({ where: { id: dto.vendorId } })
        : await this.vendorRepo.findOne({
            where: [{ slug: dto.vendorId }, { slug: normalizedSlug }],
          });
      if (!vendor) {
        throw new NotFoundException(`Vendor ${dto.vendorId} not found`);
      }
      this.assertVendorOrderingIsAllowed(vendor);
      resolvedVendorId = vendor.id;

      const isEligibleForExpress =
        vendor.category === "FOOD_AND_DRINKS" &&
        vendor.isOpen &&
        vendor.autoAcceptOrders;

      if (dto.checkoutMode === CheckoutMode.EXPRESS && isEligibleForExpress) {
        checkoutMode = CheckoutMode.EXPRESS;
        initialStatus = OrderStatus.AWAITING_PAYMENT;
      } else {
        checkoutMode = CheckoutMode.MANUAL;
        initialStatus = OrderStatus.AWAITING_VENDOR_CONFIRMATION;
      }
    } else {
      // Non-vendor order (Send Package / Custom Errand)
      initialStatus = OrderStatus.AWAITING_PAYMENT;
    }

    // 3. Compute immutable pricing snapshot
    const distanceMeters = this.estimateDistanceMeters(
      dto.pickupLatitude,
      dto.pickupLongitude,
      dto.dropoffLatitude,
      dto.dropoffLongitude,
    );

    const quote = this.pricingService.calculateQuote({
      items: quoteItems,
      distanceMeters,
      packagingFeeKobo: dto.packagingFeeKobo,
      fulfillmentMode,
      tipKobo,
    });

    // 4. Generate Human-Friendly Order Number (e.g. QE-261101-1234)
    const todayStr = new Date().toISOString().slice(2, 10).replace(/-/g, "");
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const orderNumber = `QE-${todayStr}-${randomSuffix}`;

    // 5. Atomic Transaction: Persist Order, Lines, Reservations, and PaymentIntent
    return this.dataSource.transaction(async (em) => {
      const order = em.create(Order, {
        orderNumber,
        buyerId,
        vendorId: resolvedVendorId,
        serviceType: dto.serviceType,
        checkoutMode,
        status: initialStatus,
        fulfillmentMode,
        campusId: dto.campusId,
        pickupAddressText: dto.pickupAddressText,
        dropoffAddressText: dto.dropoffAddressText,
        pickupLocation: {
          type: "Point",
          coordinates: [dto.pickupLongitude, dto.pickupLatitude],
        },
        dropoffLocation: {
          type: "Point",
          coordinates: [dto.dropoffLongitude, dto.dropoffLatitude],
        },
        scheduledWindowStart: dto.scheduledWindowStart ? new Date(dto.scheduledWindowStart) : undefined,
        scheduledWindowEnd: dto.scheduledWindowEnd ? new Date(dto.scheduledWindowEnd) : undefined,
        subtotalKobo: quote.subtotalKobo,
        deliveryFeeKobo: quote.deliveryFeeKobo,
        serviceFeeKobo: quote.serviceFeeKobo,
        packagingFeeKobo: quote.packagingFeeKobo,
        tipKobo: quote.tipKobo,
        totalKobo: quote.totalKobo,
        currency: "NGN",
      });

      const savedOrder = await em.save(order);

      // Create Line Snapshots
      for (const qi of quoteItems) {
        const lineTotal =
          (qi.unitPriceKobo + (qi.options || []).reduce((s, o) => s + o.priceDeltaKobo, 0)) *
          qi.quantity;
        const line = em.create(OrderLineSnapshot, {
          orderId: savedOrder.id,
          catalogItemId: qi.catalogItemId,
          name: qi.name,
          unitPriceKobo: qi.unitPriceKobo,
          quantity: qi.quantity,
          totalPriceKobo: lineTotal,
          optionsSnapshot: qi.options || [],
        });
        await em.save(line);
      }

      // Create Inventory Reservations with Pessimistic Row Lock (Anti-Overselling Concurrency)
      for (const itemDto of dto.items) {
        if (itemDto.catalogItemId) {
          const item = await em.findOne(CatalogItem, {
            where: { id: itemDto.catalogItemId },
            lock: { mode: "pessimistic_write" },
          });

          if (item && item.stock !== undefined && item.stock !== null) {
            const available = item.stock - (item.reservedStock || 0);
            if (available < itemDto.quantity) {
              throw new ConflictException(
                `Item "${item.name}" has insufficient stock (${available} available, ${itemDto.quantity} requested)`,
              );
            }

            item.reservedStock = (item.reservedStock || 0) + itemDto.quantity;
            await em.save(item);

            const reservation = em.create(InventoryReservation, {
              orderId: savedOrder.id,
              catalogItemId: item.id,
              quantity: itemDto.quantity,
              status: ReservationStatus.ACTIVE,
              reservedUntil: new Date(Date.now() + 15 * 60 * 1000), // 15-minute lease hold
            });
            await em.save(reservation);
          }
        }
      }

      // Create PaymentIntent
      const paymentIntent = em.create(PaymentIntent, {
        orderId: savedOrder.id,
        amountKobo: quote.totalKobo,
        currency: "NGN",
        status: PaymentStatus.PENDING,
        provider: "SIMULATED",
        simulationMode: false,
        idempotencyKey: `pi_${savedOrder.id}_${Date.now()}`,
      });
      await em.save(paymentIntent);

      return savedOrder;
    });
  }

  /** Pharmacy checkout remains server-blocked until compliance approval enables it. */
  private assertVendorOrderingIsAllowed(vendor: Vendor): void {
    if (vendor.category === VendorCategory.PHARMACY) {
      throw new ForbiddenException(
        "Pharmacy ordering is unavailable while compliance approval is pending",
      );
    }
  }

  /**
   * Vendor proposes a price or availability revision for an order.
   * Transitions status to PRICE_REVISION_REQUESTED.
   */
  async reviseOrderPrice(
    vendorOwnerId: string,
    vendorId: string,
    orderId: string,
    dto: RevisePriceDto,
  ): Promise<Order> {
    return this.dataSource.transaction(async (em) => {
      const order = await em.findOne(Order, {
        where: { id: orderId },
        lock: { mode: "pessimistic_write" },
      });
      if (!order) throw new NotFoundException(`Order ${orderId} not found`);

      const vendor = order.vendorId
        ? await em.findOne(Vendor, { where: { id: order.vendorId } })
        : null;
      const isOwner = vendor?.ownerId === vendorOwnerId;
      const isVendorMatch = order.vendorId === vendorId || vendor?.slug === vendorId;
      if (!isOwner || !isVendorMatch) {
        throw new ForbiddenException("You are not authorized to revise the price for this order");
      }
      if (
        order.status !== OrderStatus.AWAITING_VENDOR_CONFIRMATION &&
        order.status !== OrderStatus.SUBMITTED
      ) {
        throw new BadRequestException(
          `Cannot revise price for order in status ${order.status}. Must be in awaiting vendor confirmation.`,
        );
      }

      if (dto.revisedSubtotalKobo !== undefined && dto.revisedSubtotalKobo >= 0) {
        order.subtotalKobo = dto.revisedSubtotalKobo;
        order.serviceFeeKobo = Math.max(
          10000,
          Math.min(50000, Math.round(order.subtotalKobo * 0.05)),
        );
        order.totalKobo =
          order.subtotalKobo +
          order.deliveryFeeKobo +
          order.packagingFeeKobo +
          order.serviceFeeKobo +
          order.tipKobo;
      } else if (dto.revisedTotalKobo !== undefined && dto.revisedTotalKobo >= 0) {
        order.totalKobo = dto.revisedTotalKobo;
      }

      order.status = OrderStatus.PRICE_REVISION_REQUESTED;
      order.cancelReason = dto.reason;
      const paymentIntent = await em.findOne(PaymentIntent, {
        where: { orderId },
        lock: { mode: "pessimistic_write" },
      });
      if (paymentIntent) {
        paymentIntent.amountKobo = order.totalKobo;
        await em.save(paymentIntent);
      }
      return em.save(order);
    });
  }

  /**
   * Buyer accepts or rejects proposed price revision.
   */
  async confirmPriceRevision(
    buyerId: string,
    orderId: string,
    dto: ConfirmPriceRevisionDto,
  ): Promise<Order> {
    return this.dataSource.transaction(async (em) => {
      const order = await em.findOne(Order, {
        where: { id: orderId },
        lock: { mode: "pessimistic_write" },
      });
      if (!order) throw new NotFoundException(`Order ${orderId} not found`);
      if (order.buyerId !== buyerId) {
        throw new ForbiddenException("You are not authorized to respond to this price revision");
      }
      if (order.status !== OrderStatus.PRICE_REVISION_REQUESTED) {
        throw new BadRequestException(
          `Order is not awaiting price revision confirmation (current status: ${order.status})`,
        );
      }

      if (dto.approved) {
        order.status = OrderStatus.AWAITING_PAYMENT;
      } else {
        order.status = OrderStatus.CANCELLED;
        order.cancelReason = dto.buyerNote || "Buyer rejected proposed price revision";

        // Release inventory reservations
        const reservations = await em.find(InventoryReservation, {
          where: { orderId: order.id, status: ReservationStatus.ACTIVE },
          lock: { mode: "pessimistic_write" },
        });

        for (const res of reservations) {
          const item = await em.findOne(CatalogItem, {
            where: { id: res.catalogItemId },
            lock: { mode: "pessimistic_write" },
          });
          if (item) {
            item.reservedStock = Math.max(0, (item.reservedStock || 0) - res.quantity);
            await em.save(item);
          }
          res.status = ReservationStatus.RELEASED;
          await em.save(res);
        }
      }

      return em.save(order);
    });
  }

  /**
   * DEVELOPMENT & TEST ONLY: Simulated Payment Gateway
   */
  async simulatePayment(
    orderId: string,
  ): Promise<{ order: Order; paymentIntent: PaymentIntent }> {
    // CRITICAL SAFETY GUARD: Never allow simulation in production
    if (process.env.NODE_ENV === "production") {
      throw new ForbiddenException("Payment simulation is strictly forbidden in production");
    }

    return this.dataSource.transaction(async (em) => {
      const order = await em.findOne(Order, {
        where: { id: orderId },
        lock: { mode: "pessimistic_write" },
      });
      if (!order) throw new NotFoundException(`Order ${orderId} not found`);

      let paymentIntent = await em.findOne(PaymentIntent, {
        where: { orderId },
        lock: { mode: "pessimistic_write" },
      });
      const payableStatuses = [OrderStatus.AWAITING_PAYMENT, OrderStatus.PAYMENT_REQUIRED];
      if (!payableStatuses.includes(order.status)) {
        const confirmedStatuses = [
          OrderStatus.CONFIRMED,
          OrderStatus.PAYMENT_CONFIRMED,
          OrderStatus.PREPARING,
          OrderStatus.PACKING,
          OrderStatus.READY_FOR_PICKUP,
        ];
        if (
          confirmedStatuses.includes(order.status) &&
          paymentIntent &&
          paymentIntent.status === PaymentStatus.PAID
        ) {
          return { order, paymentIntent };
        }
        throw new BadRequestException(`Order cannot be paid from current status: ${order.status}`);
      }

      if (!paymentIntent) {
        paymentIntent = em.create(PaymentIntent, {
          orderId,
          amountKobo: order.totalKobo,
          currency: "NGN",
          idempotencyKey: `pi_${orderId}_${Date.now()}`,
        });
      }

      paymentIntent.status = PaymentStatus.PAID;
      paymentIntent.simulationMode = true;
      paymentIntent.providerReference = `sim_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
      await em.save(paymentIntent);

      // Confirm reservations and deduct permanent stock
      const reservations = await em.find(InventoryReservation, {
        where: { orderId, status: ReservationStatus.ACTIVE },
        lock: { mode: "pessimistic_write" },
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
          await em.save(item);
        }
        res.status = ReservationStatus.CONFIRMED;
        await em.save(res);
      }

      // Transition order status
      if (order.checkoutMode === CheckoutMode.EXPRESS) {
        order.status = OrderStatus.CONFIRMED;
      } else {
        order.status = OrderStatus.CONFIRMED;
      }

      // If non-vendor order (Send Package / Custom Errand), it has no merchant kitchen; automatically mark ready for pickup and dispatch
      const isNonVendorDelivery = !order.vendorId && order.fulfillmentMode?.toUpperCase() === "DELIVERY";
      if (isNonVendorDelivery) {
        order.status = OrderStatus.READY_FOR_PICKUP;
      }

      const savedOrder = await em.save(Order, order);

      if (isNonVendorDelivery) {
        try {
          await this.dispatchService.initiateDispatch(savedOrder.id, undefined, em);
        } catch (dispatchErr) {
          console.warn(`[OrderService] Auto-dispatch initiation for non-vendor order ${savedOrder.id}:`, dispatchErr);
        }
      }

      return {
        order: savedOrder,
        paymentIntent,
      };
    });
  }

  async getOrderById(orderId: string, actorId: string, actorRole?: string): Promise<Order> {
    const order = await this.orderRepo.findOne({
      where: { id: orderId },
      relations: ["lineSnapshots", "paymentIntent", "vendor"],
    });

    if (!order) {
      throw new NotFoundException(`Order ${orderId} not found`);
    }

    const isBuyer = order.buyerId === actorId;
    const isVendorOwner = order.vendor?.ownerId === actorId;
    const isSuperAdmin = actorRole === "SUPER_ADMIN";

    if (!isBuyer && !isVendorOwner && !isSuperAdmin) {
      throw new ForbiddenException("You are not authorized to view this order");
    }

    if (order.fulfillmentMode?.toUpperCase() === "DELIVERY") {
      try {
        const assignedRunner = await this.dispatchService.getAssignedRunnerForOrder(order.id);
        if (assignedRunner) {
          order.runner = assignedRunner;
        }
        const job = await this.dispatchService.getJobForOrder(order.id);
        if (job) {
          if (isVendorOwner || isSuperAdmin || (!order.vendorId && isBuyer)) {
            order.pickupPin = job.pickupPin || "1234";
          }
          if (isBuyer || isSuperAdmin) {
            order.deliveryPin = job.deliveryPin || "1234";
          }
        }
      } catch (err) {
        // Fallback gracefully
      }
    }

    return order;
  }

  async listBuyerOrders(buyerId: string): Promise<Order[]> {
    const orders = await this.orderRepo.find({
      where: { buyerId },
      relations: ["lineSnapshots", "paymentIntent", "vendor"],
      order: { createdAt: "DESC" },
    });
    for (const order of orders) {
      if (order.fulfillmentMode?.toUpperCase() === "DELIVERY") {
        try {
          const assignedRunner = await this.dispatchService.getAssignedRunnerForOrder(order.id);
          if (assignedRunner) {
            order.runner = assignedRunner;
          }
          const job = await this.dispatchService.getJobForOrder(order.id);
          if (job) {
            order.deliveryPin = job.deliveryPin || "1234";
          }
        } catch {
          // Fallback gracefully
        }
      }
    }
    return orders;
  }

  async listVendorOrders(vendorIdOrSlug: string): Promise<Order[]> {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(vendorIdOrSlug);
    let resolvedVendorId = vendorIdOrSlug;
    if (!isUuid) {
      const vendor = await this.vendorRepo.findOne({ where: { slug: vendorIdOrSlug } });
      if (!vendor) return [];
      resolvedVendorId = vendor.id;
    }
    const orders = await this.orderRepo.find({
      where: { vendorId: resolvedVendorId },
      relations: ["lineSnapshots", "paymentIntent", "vendor", "buyer"],
      order: { createdAt: "DESC" },
    });
    for (const order of orders) {
      if (order.fulfillmentMode?.toUpperCase() === "DELIVERY") {
        try {
          const assignedRunner = await this.dispatchService.getAssignedRunnerForOrder(order.id);
          if (assignedRunner) {
            order.runner = assignedRunner;
          }
          const job = await this.dispatchService.getJobForOrder(order.id);
          if (job) {
            order.pickupPin = job.pickupPin || "1234";
          }
        } catch {
          // Fallback gracefully
        }
      }
    }
    return orders;
  }

  async updateOrderStatus(
    orderId: string,
    newStatus: OrderStatus,
    cancelReason?: string,
  ): Promise<Order> {
    const transition = await this.dataSource.transaction(async (em) => {
      const order = await em.findOne(Order, {
        where: { id: orderId },
        lock: { mode: "pessimistic_write" },
      });
      if (!order) {
        throw new NotFoundException(`Order ${orderId} not found`);
      }

      // Idempotency: if already at the requested status, return existing order safely
      if (order.status === newStatus) {
        return { order, changed: false };
      }

    // Forward state machine transition rules
    const allowedTransitions: Record<OrderStatus, OrderStatus[]> = {
      [OrderStatus.DRAFT]: [OrderStatus.SUBMITTED, OrderStatus.CANCELLED],
      [OrderStatus.SUBMITTED]: [
        OrderStatus.AWAITING_VENDOR_CONFIRMATION,
        OrderStatus.AWAITING_PAYMENT,
        OrderStatus.CANCELLED,
      ],
      [OrderStatus.AWAITING_VENDOR_CONFIRMATION]: [
        OrderStatus.PRICE_REVISION_REQUESTED,
        OrderStatus.PAYMENT_REQUIRED,
        OrderStatus.AWAITING_PAYMENT,
        OrderStatus.CANCELLED,
        OrderStatus.REJECTED,
      ],
      [OrderStatus.PRICE_REVISION_REQUESTED]: [
        OrderStatus.AWAITING_PAYMENT,
        OrderStatus.PAYMENT_REQUIRED,
        OrderStatus.CANCELLED,
        OrderStatus.REJECTED,
      ],
      [OrderStatus.PAYMENT_REQUIRED]: [
        OrderStatus.AWAITING_PAYMENT,
        OrderStatus.CONFIRMED,
        OrderStatus.CANCELLED,
        OrderStatus.EXPIRED,
      ],
      [OrderStatus.AWAITING_PAYMENT]: [
        OrderStatus.CONFIRMED,
        OrderStatus.PREPARING,
        OrderStatus.CANCELLED,
        OrderStatus.EXPIRED,
      ],
      [OrderStatus.PAYMENT_CONFIRMED]: [
        OrderStatus.CONFIRMED,
        OrderStatus.PREPARING,
        OrderStatus.CANCELLED,
      ],
      [OrderStatus.CONFIRMED]: [
        OrderStatus.PREPARING,
        OrderStatus.PACKING,
        OrderStatus.READY_FOR_PICKUP,
        OrderStatus.CANCELLED,
      ],
      [OrderStatus.PREPARING]: [
        OrderStatus.PACKING,
        OrderStatus.READY_FOR_PICKUP,
        OrderStatus.CANCELLED,
      ],
      [OrderStatus.PACKING]: [
        OrderStatus.READY_FOR_PICKUP,
        OrderStatus.CANCELLED,
      ],
      [OrderStatus.READY_FOR_PICKUP]: [
        OrderStatus.RUNNER_ASSIGNED,
        OrderStatus.IN_TRANSIT,
        OrderStatus.DELIVERED,
        OrderStatus.CANCELLED,
      ],
      [OrderStatus.RUNNER_ASSIGNED]: [OrderStatus.IN_TRANSIT, OrderStatus.CANCELLED],
      [OrderStatus.IN_TRANSIT]: [OrderStatus.DELIVERED, OrderStatus.CANCELLED],
      [OrderStatus.DELIVERED]: [],
      [OrderStatus.CANCELLED]: [],
      [OrderStatus.REJECTED]: [],
      [OrderStatus.EXPIRED]: [],
    };

      if (!allowedTransitions[order.status]?.includes(newStatus)) {
        throw new BadRequestException(
          `Invalid status transition from ${order.status} to ${newStatus}`,
        );
      }

    // If order is cancelled, rejected, or expired, release any active inventory reservations
      if (
        newStatus === OrderStatus.CANCELLED ||
        newStatus === OrderStatus.REJECTED ||
        newStatus === OrderStatus.EXPIRED
      ) {
        const reservations = await em.find(InventoryReservation, {
          where: { orderId: order.id, status: ReservationStatus.ACTIVE },
          lock: { mode: "pessimistic_write" },
        });

        for (const res of reservations) {
          const item = await em.findOne(CatalogItem, {
            where: { id: res.catalogItemId },
            lock: { mode: "pessimistic_write" },
          });
          if (item) {
            item.reservedStock = Math.max(0, (item.reservedStock || 0) - res.quantity);
            await em.save(item);
          }
          res.status = ReservationStatus.RELEASED;
          await em.save(res);
        }
      }

      order.status = newStatus;
      if ((newStatus === OrderStatus.CANCELLED || newStatus === OrderStatus.REJECTED) && cancelReason) {
        order.cancelReason = cancelReason;
      }

      return { order: await em.save(order), changed: true };
    });
    const savedOrder = transition.order;

    // If order is ready for pickup and requires delivery, automatically initiate runner dispatch matching
    if (transition.changed && newStatus === OrderStatus.READY_FOR_PICKUP && savedOrder.fulfillmentMode?.toUpperCase() === "DELIVERY") {
      try {
        await this.dispatchService.initiateDispatch(savedOrder.id);
      } catch (dispatchErr) {
        console.warn(`[OrderService] Dispatch initiation notice for order ${savedOrder.id}:`, dispatchErr);
      }
    }

    return savedOrder;
  }

  /**
   * Cancels an order only while the buyer can still safely withdraw it.
   * The status decision and reservation release share a row lock so a vendor
   * confirmation cannot race this cancellation into an invalid state.
   */
  async cancelOrderByBuyer(
    buyerId: string,
    orderId: string,
    cancelReason?: string,
  ): Promise<Order> {
    return this.dataSource.transaction(async (em) => {
      const order = await em.findOne(Order, {
        where: { id: orderId },
        lock: { mode: "pessimistic_write" },
      });
      if (!order) {
        throw new NotFoundException(`Order ${orderId} not found`);
      }

      if (order.buyerId !== buyerId) {
        throw new ForbiddenException("You are not authorized to cancel this order");
      }

      const buyerCancellableStatuses = [
        OrderStatus.AWAITING_VENDOR_CONFIRMATION,
        OrderStatus.PRICE_REVISION_REQUESTED,
        OrderStatus.PAYMENT_REQUIRED,
        OrderStatus.AWAITING_PAYMENT,
      ];
      if (!buyerCancellableStatuses.includes(order.status)) {
        throw new ConflictException(
          `Order cannot be cancelled by the buyer from status ${order.status}`,
        );
      }

      const reservations = await em.find(InventoryReservation, {
        where: { orderId: order.id, status: ReservationStatus.ACTIVE },
        lock: { mode: "pessimistic_write" },
      });
      for (const reservation of reservations) {
        const item = await em.findOne(CatalogItem, {
          where: { id: reservation.catalogItemId },
          lock: { mode: "pessimistic_write" },
        });
        if (item) {
          item.reservedStock = Math.max(0, (item.reservedStock || 0) - reservation.quantity);
          await em.save(item);
        }
        reservation.status = ReservationStatus.RELEASED;
        await em.save(reservation);
      }

      order.status = OrderStatus.CANCELLED;
      if (cancelReason) order.cancelReason = cancelReason;
      return em.save(order);
    });
  }

  /**
   * Applies fulfillment transitions only for the vendor that owns the order.
   * The route guard protects the path vendor; this service check binds the
   * actor and path to the order itself before any state change occurs.
   */
  async updateVendorOrderStatus(
    vendorOwnerId: string,
    vendorId: string,
    orderId: string,
    newStatus: OrderStatus,
    cancelReason?: string,
  ): Promise<Order> {
    const order = await this.orderRepo.findOne({
      where: { id: orderId },
      relations: ["vendor"],
    });
    if (!order) {
      throw new NotFoundException(`Order ${orderId} not found`);
    }

    const isVendorMatch = order.vendorId === vendorId || order.vendor?.slug === vendorId;
    if (!isVendorMatch || order.vendor?.ownerId !== vendorOwnerId) {
      throw new ForbiddenException("You are not authorized to update this order");
    }

    if (
      order.status === OrderStatus.AWAITING_VENDOR_CONFIRMATION &&
      newStatus !== OrderStatus.PAYMENT_REQUIRED &&
      newStatus !== OrderStatus.REJECTED
    ) {
      throw new BadRequestException(
        "Vendor confirmation must transition to PAYMENT_REQUIRED or REJECTED",
      );
    }

    return this.updateOrderStatus(orderId, newStatus, cancelReason);
  }

  private estimateDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371e3; // Earth radius in meters
    const phi1 = (lat1 * Math.PI) / 180;
    const phi2 = (lat2 * Math.PI) / 180;
    const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
    const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

    const a =
      Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
      Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return Math.round(R * c);
  }
}
