import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
  GoneException,
  HttpException,
  HttpStatus,
  Inject,
  Logger,
  forwardRef,
} from "@nestjs/common";
import { DataSource, EntityManager, In } from "typeorm";
import { randomInt } from "node:crypto";
import { Order, OrderStatus, CheckoutMode, FulfillmentMode } from "./entities/order.entity";
import { OrderLineSnapshot } from "./entities/order-line-snapshot.entity";
import { PaymentIntent, PaymentStatus } from "./entities/payment-intent.entity";
import { InventoryReservation, ReservationStatus } from "./entities/inventory-reservation.entity";
import { OrderQuote } from "./entities/order-quote.entity";
import { PricingPolicy } from "./entities/pricing-policy.entity";
import { PricingService, PriceBreakdown } from "./pricing.service";
import { applyTransition, PAYABLE_STATUSES } from "./order-state";
import { assertServiceEnabled, serviceTypeForVendorCategory } from "./service-availability";
import { Vendor, VendorStatus } from "../vendors/entities/vendor.entity";
import { resolveVendorMember } from "../vendors/vendor.service";
import { avatarPublicUrl } from "../auth/auth.service";
import { isOpenAt, CAMPUS_TIMEZONE } from "../vendors/opening-hours";
import { CatalogItem } from "../catalog/entities/catalog-item.entity";
import { Campus } from "../campus/entities/campus.entity";
import { SavedLocation } from "../campus/entities/saved-location.entity";
import { ABU_KONGO_LANDMARKS, ABU_SAMARU_LANDMARKS } from "../campus/campus.service";
import { Account } from "../auth/entities/account.entity";
import { AuditLog } from "../admin/entities/audit-log.entity";
import { FulfillmentJob } from "../dispatch/entities/fulfillment-job.entity";
import { RunnerAssignment, AssignmentStatus } from "../dispatch/entities/runner-assignment.entity";
import { DispatchService, AssignedRunnerView } from "../dispatch/dispatch.service";
import { derivePin, hashPin, newPinNonce, pinMatches, MAX_PIN_ATTEMPTS } from "../dispatch/handover-pin";
import { PaymentsService } from "../payments/payments.service";
import { VendorInquiry } from "../inquiries/entities/vendor-inquiry.entity";
import { normalizeNigerianPhone } from "../../common/phone";
import {
  AdminCancelOrderDto,
  ConfirmPriceRevisionDto,
  CreateOrderDto,
  OrderQuoteRequestDto,
  OrderQuoteResponseDto,
  QuoteLineDto,
  RevisePriceDto,
} from "./dto/order.dto";

const QUOTE_TTL_MS = 10 * 60 * 1000;
const RESERVATION_TTL_MS = 15 * 60 * 1000;
const MAX_SCHEDULE_AHEAD_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_DELIVERY_DISTANCE_METERS = 15000;
const ORDER_NUMBER_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const TASK_SERVICES = ["SEND_PACKAGE", "CUSTOM_ERRAND"];

interface GeoAddress {
  lat: number;
  lng: number;
  address: string;
}

/** Everything a quote locks. Stored as the quote payload; order creation recomputes and compares. */
interface QuoteComputation {
  vendorId?: string;
  campusId: string;
  serviceType: string;
  fulfillmentMode: FulfillmentMode;
  checkoutMode: CheckoutMode;
  eligibilityReason: string;
  pickup: GeoAddress;
  dropoff: GeoAddress;
  scheduledWindow?: { start: string; end: string; timezone: string };
  notes?: string;
  recipient?: { name: string; phone: string };
  urgent: boolean;
  lines: QuoteLineDto[];
  breakdown: PriceBreakdown;
  policy: Pick<PricingPolicy, "id" | "vendorCommissionBps" | "platformDeliveryShareBps" | "vatBps">;
  subtotalIsEstimate: boolean;
}

export interface OrderView {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  serviceType: string;
  checkoutMode: CheckoutMode;
  fulfillmentMode: string;
  campusId: string;
  vendorId?: string;
  vendor?: { id: string; name: string; slug: string; phone: string; addressText: string; logoUrl?: string };
  buyer?: { id: string; firstName: string; phone?: string };
  pickupAddressText: string;
  dropoffAddressText: string;
  pickupLocation: any;
  dropoffLocation: any;
  scheduledWindowStart?: Date;
  scheduledWindowEnd?: Date;
  scheduledTimezone?: string | null;
  notes?: string | null;
  recipient?: { name: string; phone: string } | null;
  isUrgent: boolean;
  subtotalKobo: number;
  estimatedItemCostKobo?: number | null;
  packagingFeeKobo: number;
  deliveryFeeKobo: number;
  serviceFeeKobo: number;
  urgencyFeeKobo: number;
  vatKobo: number;
  tipKobo: number;
  totalKobo: number;
  currency: string;
  revisionReason?: string | null;
  cancelReason?: string;
  cancelReasonCode?: string | null;
  lineSnapshots: Array<
    Pick<
      OrderLineSnapshot,
      "id" | "catalogItemId" | "name" | "unitPriceKobo" | "quantity" | "totalPriceKobo" | "optionsSnapshot" | "isEstimate" | "revisedUnitPriceKobo" | "revisedQuantity"
    >
  >;
  paymentIntent?: { status: PaymentStatus; amountKobo: number; currency: string };
  runner?: AssignedRunnerView | null;
  pickupPin?: string;
  deliveryPin?: string;
  createdAt: Date;
  updatedAt: Date;
}

function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371e3;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)));
}

const coords = (p: any) => ({ lng: Number(p?.coordinates?.[0]), lat: Number(p?.coordinates?.[1]) });
const firstName = (fullName?: string | null) => (fullName || "Customer").trim().split(/\s+/)[0];

/** Collision-resistant human order number, e.g. QE-7K3M9XQ2 (31^8 ≈ 8.5e11 combinations, crypto RNG). */
export function generateOrderNumber(): string {
  let s = "";
  for (let i = 0; i < 8; i++) s += ORDER_NUMBER_ALPHABET[randomInt(ORDER_NUMBER_ALPHABET.length)];
  return `QE-${s}`;
}

@Injectable()
export class OrderService {
  private readonly logger = new Logger(OrderService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly pricingService: PricingService,
    @Inject(forwardRef(() => DispatchService))
    private readonly dispatchService: DispatchService,
    @Inject(forwardRef(() => PaymentsService))
    private readonly paymentsService: PaymentsService,
  ) {}

  // ---------------------------------------------------------------- quotes & creation

  /** Server-authoritative quote. Prices, fees, pickup coordinates and service type never come from the client. */
  async calculateOrderQuote(buyerId: string, dto: OrderQuoteRequestDto): Promise<OrderQuoteResponseDto> {
    const em = this.dataSource.manager;
    const computed = await this.buildQuote(em, buyerId, dto);
    const expiresAt = new Date(Date.now() + QUOTE_TTL_MS);
    const quote = await em.save(
      OrderQuote,
      em.create(OrderQuote, {
        buyerId,
        payload: { request: dto, computed },
        totalKobo: computed.breakdown.totalKobo,
        expiresAt,
      }),
    );
    return {
      quoteId: quote.id,
      expiresAt: expiresAt.toISOString(),
      checkoutMode: computed.checkoutMode,
      isExpressEligible: computed.checkoutMode === CheckoutMode.EXPRESS,
      eligibilityReason: computed.eligibilityReason,
      serviceType: computed.serviceType,
      lines: computed.lines,
      subtotalIsEstimate: computed.subtotalIsEstimate,
      ...computed.breakdown,
    };
  }

  /**
   * Creates an order from the buyer's own unexpired quote. Replaying the same Idempotency-Key returns
   * the same order; a quote can back only one order.
   */
  async createOrder(buyerId: string, idempotencyKey: string | undefined, dto: CreateOrderDto): Promise<OrderView> {
    if (!idempotencyKey || !/^[A-Za-z0-9_-]{8,64}$/.test(idempotencyKey)) {
      throw new BadRequestException("Idempotency-Key header (8-64 chars: letters, digits, - or _) is required");
    }
    const replay = await this.findByIdempotencyKey(buyerId, idempotencyKey);
    if (replay) return replay;

    try {
      const orderId = await this.dataSource.transaction(async (em) => {
        const quote = await em.findOne(OrderQuote, {
          where: { id: dto.quoteId, buyerId },
          lock: { mode: "pessimistic_write" },
        });
        if (!quote) throw new NotFoundException("Quote not found");
        if (new Date(quote.expiresAt).getTime() <= Date.now()) {
          throw new GoneException("This quote has expired. Please review your cart again.");
        }
        if (await em.findOne(Order, { where: { quoteId: quote.id } })) {
          throw new ConflictException("This quote has already been used for an order");
        }

        // Re-validate everything (vendor approval, hours, stock, prices) against the live state.
        const c = await this.buildQuote(em, buyerId, quote.payload.request);
        if (c.breakdown.totalKobo !== Number(quote.totalKobo)) {
          throw new ConflictException("Prices changed since your quote. Please review the new total.");
        }

        const initialStatus =
          c.vendorId && c.checkoutMode !== CheckoutMode.EXPRESS
            ? OrderStatus.AWAITING_VENDOR_CONFIRMATION
            : OrderStatus.AWAITING_PAYMENT;
        const handoverPinNonce = c.fulfillmentMode === FulfillmentMode.PICKUP ? newPinNonce() : null;

        const saved = await em.save(
          Order,
          em.create(Order, {
            orderNumber: generateOrderNumber(),
            buyerId,
            vendorId: c.vendorId,
            serviceType: c.serviceType,
            checkoutMode: c.checkoutMode,
            status: initialStatus,
            fulfillmentMode: c.fulfillmentMode,
            campusId: c.campusId,
            pickupAddressText: c.pickup.address,
            dropoffAddressText: c.dropoff.address,
            pickupLocation: { type: "Point", coordinates: [c.pickup.lng, c.pickup.lat] },
            dropoffLocation: { type: "Point", coordinates: [c.dropoff.lng, c.dropoff.lat] },
            scheduledWindowStart: c.scheduledWindow ? new Date(c.scheduledWindow.start) : undefined,
            scheduledWindowEnd: c.scheduledWindow ? new Date(c.scheduledWindow.end) : undefined,
            scheduledTimezone: c.scheduledWindow?.timezone ?? null,
            notes: dto.deliveryInstructions?.trim() || c.notes || null,
            recipientName: c.recipient?.name ?? null,
            recipientPhone: c.recipient?.phone ?? null,
            isUrgent: c.urgent,
            subtotalKobo: c.breakdown.subtotalKobo,
            packagingFeeKobo: c.breakdown.packagingFeeKobo,
            deliveryFeeKobo: c.breakdown.deliveryFeeKobo,
            serviceFeeKobo: c.breakdown.serviceFeeKobo,
            urgencyFeeKobo: c.breakdown.urgencyFeeKobo,
            vatKobo: c.breakdown.vatKobo,
            tipKobo: c.breakdown.tipKobo,
            totalKobo: c.breakdown.totalKobo,
            currency: "NGN",
            estimatedItemCostKobo: c.subtotalIsEstimate ? c.breakdown.subtotalKobo : null,
            pricingPolicyId: c.policy.id,
            vendorCommissionBps: c.policy.vendorCommissionBps,
            platformDeliveryShareBps: c.policy.platformDeliveryShareBps,
            vatBps: c.policy.vatBps,
            quoteId: quote.id,
            idempotencyKey,
            handoverPinNonce,
            handoverPinAttempts: 0,
          }),
        );
        if (handoverPinNonce) {
          saved.handoverPinHash = hashPin(saved.id, derivePin(saved.id, "handover", handoverPinNonce));
          await em.save(Order, saved);
        }

        for (const line of c.lines) {
          await em.save(
            OrderLineSnapshot,
            em.create(OrderLineSnapshot, {
              orderId: saved.id,
              catalogItemId: line.catalogItemId,
              name: line.name,
              unitPriceKobo: line.unitPriceKobo,
              quantity: line.quantity,
              totalPriceKobo: line.totalPriceKobo,
              optionsSnapshot: line.options,
              isEstimate: line.isEstimate,
            }),
          );
        }

        // An approved inquiry quote backs exactly one order (row lock + unique consumed_order_id).
        for (const line of c.lines) {
          if (!line.inquiryId) continue;
          const inquiry = await em.findOne(VendorInquiry, {
            where: { id: line.inquiryId, buyerId },
            lock: { mode: "pessimistic_write" },
          });
          if (!inquiry || inquiry.consumedOrderId) {
            throw new ConflictException("This approved quote has already been used for an order");
          }
          await em.update(VendorInquiry, { id: inquiry.id }, { consumedOrderId: saved.id });
        }

        // Atomic inventory lease: row lock per item prevents overselling limited stock.
        for (const line of c.lines) {
          if (!line.catalogItemId) continue;
          const item = await em.findOne(CatalogItem, {
            where: { id: line.catalogItemId },
            lock: { mode: "pessimistic_write" },
          });
          if (!item || item.stock === undefined || item.stock === null) continue;
          const available = item.stock - (item.reservedStock || 0);
          if (available < line.quantity) {
            throw new ConflictException(
              `Item "${item.name}" has insufficient stock (${available} available, ${line.quantity} requested)`,
            );
          }
          item.reservedStock = (item.reservedStock || 0) + line.quantity;
          await em.save(CatalogItem, item);
          await em.save(
            InventoryReservation,
            em.create(InventoryReservation, {
              orderId: saved.id,
              catalogItemId: item.id,
              quantity: line.quantity,
              status: ReservationStatus.ACTIVE,
              reservedUntil: new Date(Date.now() + RESERVATION_TTL_MS),
            }),
          );
        }

        await em.save(
          PaymentIntent,
          em.create(PaymentIntent, {
            orderId: saved.id,
            amountKobo: c.breakdown.totalKobo,
            currency: "NGN",
            status: PaymentStatus.PENDING,
            provider: "PAYSTACK",
            simulationMode: false,
            idempotencyKey: `pi_${saved.id}`,
          }),
        );
        return saved.id;
      });
      return this.getOrderById(orderId, buyerId);
    } catch (err: any) {
      if (err?.code === "23505") {
        const existing = await this.findByIdempotencyKey(buyerId, idempotencyKey);
        if (existing) return existing;
        throw new ConflictException("This quote has already been used for an order");
      }
      throw err;
    }
  }

  private async findByIdempotencyKey(buyerId: string, idempotencyKey: string): Promise<OrderView | null> {
    const existing = await this.dataSource.manager.findOne(Order, { where: { buyerId, idempotencyKey } });
    return existing ? this.getOrderById(existing.id, buyerId) : null;
  }

  private async buildQuote(em: EntityManager, buyerId: string, req: OrderQuoteRequestDto): Promise<QuoteComputation> {
    if (!req.items?.length) throw new BadRequestException("Quote must contain at least one item");
    const fulfillmentMode = req.fulfillmentMode === "PICKUP" ? FulfillmentMode.PICKUP : FulfillmentMode.DELIVERY;
    const window = this.validateScheduledWindow(req.scheduledWindow);

    let vendor: Vendor | null = null;
    let campusId: string;
    let serviceType: string;
    let pickup: GeoAddress;
    let lines: QuoteLineDto[];
    let packagingFeeKobo = 0;
    let checkoutMode = CheckoutMode.MANUAL;
    let eligibilityReason = "Task orders are paid upfront and dispatched to a runner";

    if (req.vendorId) {
      vendor = await em.findOne(Vendor, { where: { id: req.vendorId }, relations: ["hours"] });
      if (!vendor) throw new NotFoundException("Vendor not found");
      // Service type follows the vendor's category, never the client's claim.
      serviceType = serviceTypeForVendorCategory(vendor.category);
      assertServiceEnabled(serviceType);
      if (vendor.status !== VendorStatus.APPROVED) {
        throw new ForbiddenException("This vendor is not accepting orders");
      }
      if (req.campusId && req.campusId !== vendor.campusId) {
        throw new BadRequestException("Vendor does not serve this campus");
      }
      campusId = vendor.campusId;
      const at = window ? [window.start, new Date(window.end.getTime() - 1000)] : [new Date()];
      const hours = vendor.hours || [];
      if (!vendor.isOpen || !at.every((t) => isOpenAt(hours, t))) {
        throw new ConflictException(window ? "Vendor is closed during the selected window" : "Vendor is currently closed");
      }
      pickup = { ...coords(vendor.location), address: `${vendor.name}, ${vendor.addressText}` };
      lines = await this.priceVendorLines(em, vendor.id, buyerId, req);
      packagingFeeKobo = Number(vendor.packagingFeeKobo) || 0;

      const allPriced = lines.every((l) => l.unitPriceKobo > 0);
      if (vendor.category !== "FOOD_AND_DRINKS") {
        eligibilityReason = "Store confirms stock and prices before payment";
      } else if (!vendor.autoAcceptOrders) {
        eligibilityReason = "Kitchen confirms orders manually before payment";
      } else if (!allPriced) {
        eligibilityReason = "One or more items need the kitchen to confirm a price";
      } else {
        checkoutMode = CheckoutMode.EXPRESS;
        eligibilityReason = "Kitchen accepts orders automatically";
      }
    } else {
      serviceType = req.serviceType;
      assertServiceEnabled(serviceType);
      if (!TASK_SERVICES.includes(serviceType)) throw new BadRequestException("A vendor is required for this service");
      if (fulfillmentMode !== FulfillmentMode.DELIVERY) {
        throw new BadRequestException("Task orders are always delivered by a runner");
      }
      if (!req.pickup) throw new BadRequestException("pickup location is required for task orders");
      campusId = req.campusId ?? (await this.campusContaining(em, req.pickup.lat, req.pickup.lng));
      pickup = { lat: req.pickup.lat, lng: req.pickup.lng, address: req.pickup.landmark };
      lines = req.items.map((item) => {
        if (!item.description?.trim()) throw new BadRequestException("Each task item needs a description");
        if (item.catalogItemId || item.inquiryId || item.optionIds?.length) {
          throw new BadRequestException("Task orders cannot reference catalog items");
        }
        // Send Package carries no goods value; Custom Errand items are a buyer ESTIMATE, flagged as such.
        const unit = serviceType === "CUSTOM_ERRAND" ? item.estimatedItemCostKobo ?? 0 : 0;
        return {
          name: item.description.trim(),
          quantity: item.quantity,
          unitPriceKobo: unit,
          options: [],
          totalPriceKobo: unit * item.quantity,
          isEstimate: serviceType === "CUSTOM_ERRAND",
        };
      });
    }

    let recipient: { name: string; phone: string } | undefined;
    if (!vendor && req.recipient) {
      const phone = normalizeNigerianPhone(req.recipient.phone);
      if (!phone) throw new BadRequestException("Recipient phone must be a valid Nigerian mobile number");
      recipient = { name: req.recipient.name.trim(), phone };
    }
    if (serviceType === "SEND_PACKAGE" && !recipient) {
      throw new BadRequestException("A recipient name and phone are required for package delivery");
    }

    const campus = await em.findOne(Campus, { where: { id: campusId, isActive: true } });
    if (!campus) throw new NotFoundException("Campus not found or inactive");
    const policy = await this.pricingService.getActivePolicy(em);

    const dropoff =
      fulfillmentMode === FulfillmentMode.PICKUP
        ? { ...pickup, address: `Pickup at ${pickup.address}` }
        : await this.resolveDropoff(em, buyerId, campus, req);
    const distance = distanceMeters(pickup, dropoff);
    if (fulfillmentMode === FulfillmentMode.DELIVERY && distance > MAX_DELIVERY_DISTANCE_METERS) {
      throw new BadRequestException("Dropoff is outside the delivery area");
    }

    const subtotalKobo = lines.reduce((s, l) => s + l.totalPriceKobo, 0);
    const subtotalIsEstimate = serviceType === "CUSTOM_ERRAND";
    if (subtotalIsEstimate && subtotalKobo > policy.maxDeclaredItemCostKobo) {
      throw new BadRequestException(`Estimated errand item cost cannot exceed ${policy.maxDeclaredItemCostKobo} kobo`);
    }

    if (fulfillmentMode === FulfillmentMode.DELIVERY && !window) {
      const capacity = await this.dispatchService.checkCapacity(campusId, pickup.lat, pickup.lng, serviceType);
      if (!capacity.available) {
        throw new ConflictException(
          vendor
            ? "No eligible runner capacity is available. Pickup is the only option for this request."
            : "No eligible runner is available right now. Please try again shortly.",
        );
      }
    }

    const breakdown = this.pricingService.calculate(policy, {
      subtotalKobo,
      packagingFeeKobo,
      distanceMeters: distance,
      isPickup: fulfillmentMode === FulfillmentMode.PICKUP,
      urgent: !!req.urgent,
      tipKobo: fulfillmentMode === FulfillmentMode.PICKUP ? 0 : req.tipKobo ?? 0,
    });

    return {
      vendorId: vendor?.id,
      campusId,
      serviceType,
      fulfillmentMode,
      checkoutMode,
      eligibilityReason,
      pickup,
      dropoff,
      scheduledWindow: window
        ? { start: window.start.toISOString(), end: window.end.toISOString(), timezone: CAMPUS_TIMEZONE }
        : undefined,
      notes: req.notes?.trim() || undefined,
      recipient,
      urgent: fulfillmentMode === FulfillmentMode.DELIVERY && !!req.urgent,
      lines,
      breakdown,
      policy: {
        id: policy.id,
        vendorCommissionBps: policy.vendorCommissionBps,
        platformDeliveryShareBps: policy.platformDeliveryShareBps,
        vatBps: policy.vatBps,
      },
      subtotalIsEstimate,
    };
  }

  /**
   * Every line is either an available catalog item of this vendor (valid options satisfying group rules)
   * or this buyer's own approved, unexpired, unused inquiry quote from this vendor.
   */
  private async priceVendorLines(
    em: EntityManager,
    vendorId: string,
    buyerId: string,
    req: OrderQuoteRequestDto,
  ): Promise<QuoteLineDto[]> {
    if (req.items.some((i) => !!i.catalogItemId === !!i.inquiryId)) {
      throw new BadRequestException("Every item must reference exactly one catalog item or approved quote of this vendor");
    }
    const ids = req.items.map((i) => i.catalogItemId).filter((id): id is string => !!id);
    const inquiryIds = req.items.map((i) => i.inquiryId).filter((id): id is string => !!id);
    if (new Set(inquiryIds).size !== inquiryIds.length) throw new BadRequestException("An approved quote can be added only once");
    const items = ids.length
      ? await em.find(CatalogItem, { where: { id: In(ids), vendorId }, relations: ["optionGroups", "optionGroups.options"] })
      : [];
    const inquiries = inquiryIds.length ? await em.find(VendorInquiry, { where: { id: In(inquiryIds), buyerId, vendorId } }) : [];
    return req.items.map((reqItem) => {
      if (reqItem.inquiryId) return this.priceInquiryLine(inquiries.find((i) => i.id === reqItem.inquiryId), reqItem.quantity);
      const item = items.find((i) => i.id === reqItem.catalogItemId);
      if (!item) throw new BadRequestException(`Item ${reqItem.catalogItemId} is not on this vendor's menu`);
      if (!item.isAvailable) throw new BadRequestException(`"${item.name}" is currently unavailable`);
      if (item.stock !== null && item.stock !== undefined && item.stock - (item.reservedStock || 0) < reqItem.quantity) {
        throw new ConflictException(`"${item.name}" does not have enough stock`);
      }

      const optionIds = reqItem.optionIds ?? [];
      if (new Set(optionIds).size !== optionIds.length) throw new BadRequestException("Duplicate option selected");
      const groups = item.optionGroups ?? [];
      const chosen = optionIds.map((optionId) => {
        for (const group of groups) {
          const option = (group.options ?? []).find((o) => o.id === optionId);
          if (option) {
            if (!option.isAvailable) throw new BadRequestException(`Option "${option.name}" is unavailable`);
            return { group, option };
          }
        }
        throw new BadRequestException(`Invalid option for "${item.name}"`);
      });
      for (const group of groups) {
        const count = chosen.filter((c) => c.group.id === group.id).length;
        if (count < group.minSelectable || count > group.maxSelectable) {
          throw new BadRequestException(
            `"${group.name}" for "${item.name}" needs between ${group.minSelectable} and ${group.maxSelectable} choices`,
          );
        }
      }

      const options = chosen.map(({ option }) => ({
        id: option.id,
        name: option.name,
        priceDeltaKobo: Number(option.priceDeltaKobo),
      }));
      const unit = Number(item.priceKobo) + options.reduce((s, o) => s + o.priceDeltaKobo, 0);
      return {
        catalogItemId: item.id,
        name: item.name,
        quantity: reqItem.quantity,
        unitPriceKobo: unit,
        options,
        totalPriceKobo: unit * reqItem.quantity,
        isEstimate: false,
      };
    });
  }

  /** The vendor's quoted price is a total for the quoted quantity, so it becomes one line of quantity 1. */
  private priceInquiryLine(inquiry: VendorInquiry | undefined, requestedQuantity: number): QuoteLineDto {
    if (!inquiry || inquiry.quote?.status !== "approved" || inquiry.quotePriceKobo == null) {
      throw new BadRequestException("Approved quote not found for this vendor");
    }
    if (!inquiry.quoteExpiresAt || new Date(inquiry.quoteExpiresAt).getTime() <= Date.now()) {
      throw new ConflictException("This quote has expired; ask the vendor for a new one");
    }
    if (inquiry.consumedOrderId) throw new ConflictException("This approved quote has already been used for an order");
    if (requestedQuantity !== inquiry.quote.quantity) {
      throw new BadRequestException("Quoted items cannot change quantity; ask the vendor for a new quote");
    }
    const price = Number(inquiry.quotePriceKobo);
    return {
      inquiryId: inquiry.id,
      name: `${inquiry.quote.quantity} × ${inquiry.quote.item}`,
      quantity: 1,
      unitPriceKobo: price,
      options: [],
      totalPriceKobo: price,
      isEstimate: false,
    };
  }

  private async campusContaining(em: EntityManager, lat: number, lng: number): Promise<string> {
    const rows: Array<{ id: string }> = await em.query(
      `SELECT id FROM campuses WHERE is_active = TRUE AND ST_Contains(boundary, ST_SetSRID(ST_Point($1, $2), 4326)) LIMIT 1`,
      [lng, lat],
    );
    if (!rows.length) throw new BadRequestException("Pickup must be inside an active campus");
    return rows[0].id;
  }

  private async resolveDropoff(em: EntityManager, buyerId: string, campus: Campus, req: OrderQuoteRequestDto): Promise<GeoAddress> {
    if (req.dropoffLocationId) {
      if (/^[0-9a-f-]{36}$/i.test(req.dropoffLocationId)) {
        const saved = await em.findOne(SavedLocation, { where: { id: req.dropoffLocationId, accountId: buyerId } });
        if (saved && saved.campusId === campus.id) return { ...coords(saved.location), address: saved.addressText };
      }
      const landmarks = campus.code === "ABU_KONGO" ? ABU_KONGO_LANDMARKS : ABU_SAMARU_LANDMARKS;
      const landmark = landmarks.find((l) => l.id === req.dropoffLocationId);
      if (landmark) return { lat: landmark.latitude, lng: landmark.longitude, address: landmark.name };
      throw new BadRequestException("Unknown dropoff location");
    }
    if (!req.dropoff) throw new BadRequestException("A dropoff location is required for delivery");
    const [row]: Array<{ inside: boolean }> = await em.query(
      `SELECT ST_Contains(boundary, ST_SetSRID(ST_Point($2, $3), 4326)) AS inside FROM campuses WHERE id = $1`,
      [campus.id, req.dropoff.lng, req.dropoff.lat],
    );
    if (!row?.inside) throw new BadRequestException("Dropoff must be inside the order's campus");
    return { lat: req.dropoff.lat, lng: req.dropoff.lng, address: req.dropoff.landmark };
  }

  /** ISO 8601 with offset, start < end, in the future, at most 7 days ahead. Stored as UTC + Africa/Lagos. */
  private validateScheduledWindow(window?: { start: string; end: string }): { start: Date; end: Date } | null {
    if (!window) return null;
    const offset = /(Z|[+-]\d{2}:?\d{2})$/;
    if (!offset.test(window.start) || !offset.test(window.end)) {
      throw new BadRequestException("Scheduled window times must include a timezone offset");
    }
    const start = new Date(window.start);
    const end = new Date(window.end);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) throw new BadRequestException("Invalid scheduled window");
    const now = Date.now();
    if (start.getTime() >= end.getTime()) throw new BadRequestException("Scheduled window must start before it ends");
    if (start.getTime() <= now) throw new BadRequestException("Scheduled window must be in the future");
    if (end.getTime() - now > MAX_SCHEDULE_AHEAD_MS) throw new BadRequestException("Orders can be scheduled at most 7 days ahead");
    return { start, end };
  }

  // ---------------------------------------------------------------- price revision

  /** Vendor proposes line-by-line price/quantity changes; the server recomputes totals and the buyer must approve. */
  async reviseOrderPrice(accountId: string, vendorId: string, orderId: string, dto: RevisePriceDto): Promise<OrderView> {
    await this.dataSource.transaction(async (em) => {
      await resolveVendorMember(em, vendorId, accountId, "orders:revise");
      const order = await this.lockOrder(em, orderId);
      if (order.vendorId !== vendorId) throw new NotFoundException(`Order ${orderId} not found`);
      applyTransition("VENDOR", order, OrderStatus.PRICE_REVISION_REQUESTED);

      const lines = await em.find(OrderLineSnapshot, { where: { orderId } });
      for (const change of dto.lines) {
        const line = lines.find((l) => l.id === change.lineId);
        if (!line) throw new BadRequestException(`Line ${change.lineId} is not part of this order`);
        line.revisedUnitPriceKobo = change.unitPriceKobo;
        line.revisedQuantity = change.quantity;
      }
      if (lines.every((l) => (l.revisedQuantity ?? l.quantity) === 0)) {
        throw new BadRequestException("A revision must keep at least one item; reject the order instead");
      }
      const subtotalKobo = lines.reduce(
        (s, l) => s + (l.revisedUnitPriceKobo ?? l.unitPriceKobo) * (l.revisedQuantity ?? l.quantity),
        0,
      );
      await em.save(OrderLineSnapshot, lines);
      await this.repriceOrder(em, order, subtotalKobo);
      order.revisionReason = dto.reason;
      await em.save(Order, order);
    });
    return this.getOrderById(orderId, accountId, undefined, { vendorId });
  }

  /** Buyer approves (revised lines become the order) or rejects (order cancelled, stock released). */
  async confirmPriceRevision(buyerId: string, orderId: string, dto: ConfirmPriceRevisionDto): Promise<OrderView> {
    await this.dataSource.transaction(async (em) => {
      const order = await this.lockOrder(em, orderId);
      if (order.buyerId !== buyerId) throw new ForbiddenException("You are not authorized to respond to this price revision");
      if (order.status !== OrderStatus.PRICE_REVISION_REQUESTED) {
        throw new ConflictException(`Order is not awaiting price revision confirmation (current status: ${order.status})`);
      }
      if (dto.approved) {
        applyTransition("BUYER", order, OrderStatus.AWAITING_PAYMENT);
        const lines = await em.find(OrderLineSnapshot, { where: { orderId } });
        for (const line of lines) {
          const quantity = line.revisedQuantity ?? line.quantity;
          if (quantity === 0) {
            await em.remove(OrderLineSnapshot, line);
            continue;
          }
          line.unitPriceKobo = line.revisedUnitPriceKobo ?? line.unitPriceKobo;
          line.quantity = quantity;
          line.totalPriceKobo = line.unitPriceKobo * quantity;
          line.revisedUnitPriceKobo = null;
          line.revisedQuantity = null;
          await em.save(OrderLineSnapshot, line);
        }
      } else {
        applyTransition("BUYER", order, OrderStatus.CANCELLED);
        order.cancelReason = dto.buyerNote || "Buyer rejected proposed price revision";
        order.cancelReasonCode = "BUYER_REJECTED_REVISION";
        await this.applyCancellationEffects(em, order, order.cancelReason);
      }
      await em.save(Order, order);
    });
    return this.getOrderById(orderId, buyerId);
  }

  /** Recomputes fees for a new subtotal with the order's own snapshotted policy. */
  private async repriceOrder(em: EntityManager, order: Order, subtotalKobo: number): Promise<void> {
    const policy = order.pricingPolicyId
      ? await em.findOne(PricingPolicy, { where: { id: order.pricingPolicyId } })
      : await this.pricingService.getActivePolicy(em);
    if (!policy) throw new ConflictException("Pricing policy for this order is missing");
    const b = this.pricingService.calculate(policy, {
      subtotalKobo,
      packagingFeeKobo: order.packagingFeeKobo,
      distanceMeters: distanceMeters(coords(order.pickupLocation), coords(order.dropoffLocation)),
      isPickup: order.fulfillmentMode === FulfillmentMode.PICKUP,
      urgent: order.isUrgent,
      tipKobo: order.tipKobo,
    });
    Object.assign(order, {
      subtotalKobo: b.subtotalKobo,
      deliveryFeeKobo: b.deliveryFeeKobo,
      serviceFeeKobo: b.serviceFeeKobo,
      urgencyFeeKobo: b.urgencyFeeKobo,
      vatKobo: b.vatKobo,
      totalKobo: b.totalKobo,
    });
    const pi = await em.findOne(PaymentIntent, { where: { orderId: order.id }, lock: { mode: "pessimistic_write" } });
    if (pi) {
      pi.amountKobo = order.totalKobo;
      await em.save(PaymentIntent, pi);
    }
  }

  // ---------------------------------------------------------------- payment simulation (dev only)

  static simulationEnabled(): boolean {
    return process.env.ENABLE_PAYMENT_SIMULATION === "true" && process.env.NODE_ENV !== "production";
  }

  /**
   * DEVELOPMENT & TEST ONLY: 404 unless ENABLE_PAYMENT_SIMULATION=true outside production.
   * shortcut: posts no ledger entries / payment attempt, so refundOrder is a no-op for simulated orders and
   * runner earnings have nothing to move; route real-money flows through PaymentsService settlement only.
   */
  async simulatePayment(buyerId: string, orderId: string): Promise<OrderView> {
    if (!OrderService.simulationEnabled()) throw new NotFoundException();
    await this.dataSource.transaction(async (em) => {
      const order = await this.lockOrder(em, orderId);
      if (order.buyerId !== buyerId) throw new ForbiddenException("Only the buyer can pay for this order");
      let pi = await em.findOne(PaymentIntent, { where: { orderId }, lock: { mode: "pessimistic_write" } });
      if (pi?.status === PaymentStatus.PAID) return;
      if (!PAYABLE_STATUSES.includes(order.status)) {
        throw new ConflictException(`Order cannot be paid from current status: ${order.status}`);
      }
      pi = pi ?? em.create(PaymentIntent, { orderId, amountKobo: order.totalKobo, currency: "NGN", idempotencyKey: `pi_${orderId}` });
      pi.status = PaymentStatus.PAID;
      pi.amountKobo = order.totalKobo;
      pi.simulationMode = true;
      pi.provider = "SIMULATED";
      pi.providerReference = `sim_${orderId}`;
      await em.save(PaymentIntent, pi);

      const reservations = await em.find(InventoryReservation, {
        where: { orderId, status: ReservationStatus.ACTIVE },
        lock: { mode: "pessimistic_write" },
      });
      for (const res of reservations) {
        const item = await em.findOne(CatalogItem, { where: { id: res.catalogItemId }, lock: { mode: "pessimistic_write" } });
        if (item) {
          if (item.stock !== undefined && item.stock !== null) item.stock = Math.max(0, item.stock - res.quantity);
          item.reservedStock = Math.max(0, (item.reservedStock || 0) - res.quantity);
          await em.save(CatalogItem, item);
        }
        res.status = ReservationStatus.CONFIRMED;
        await em.save(InventoryReservation, res);
      }

      applyTransition("PAYMENT", order, OrderStatus.CONFIRMED);
      const isTaskDelivery = !order.vendorId && order.fulfillmentMode === FulfillmentMode.DELIVERY;
      if (isTaskDelivery) applyTransition("SYSTEM", order, OrderStatus.READY_FOR_PICKUP);
      await em.save(Order, order);
      if (isTaskDelivery) await this.dispatchService.initiateDispatch(order.id, undefined, em);
    });
    return this.getOrderById(orderId, buyerId);
  }

  // ---------------------------------------------------------------- reads

  async getOrderById(orderId: string, actorId: string, actorRole?: string, asVendor?: { vendorId: string }): Promise<OrderView> {
    const em = this.dataSource.manager;
    const order = await em.findOne(Order, { where: { id: orderId }, relations: ["lineSnapshots", "paymentIntent", "vendor"] });
    if (!order) throw new NotFoundException(`Order ${orderId} not found`);

    const isBuyer = order.buyerId === actorId;
    const isSuperAdmin = actorRole === "SUPER_ADMIN";
    let isVendorMember = false;
    if (!isBuyer && !isSuperAdmin && order.vendorId && (!asVendor || asVendor.vendorId === order.vendorId)) {
      isVendorMember = await resolveVendorMember(em, order.vendorId, actorId, "orders:read")
        .then(() => true)
        .catch(() => false);
    }
    if (!isBuyer && !isVendorMember && !isSuperAdmin) throw new ForbiddenException("You are not authorized to view this order");

    const [view] = await this.toViews([order], isBuyer ? "BUYER" : isVendorMember ? "VENDOR" : "ADMIN");
    if (isBuyer) Object.assign(view, await this.buyerPins(order));
    return view;
  }

  /** Only the buyer ever sees the delivery PIN (or the counter PIN for pickup orders). */
  private async buyerPins(order: Order): Promise<{ pickupPin?: string; deliveryPin?: string }> {
    if (order.fulfillmentMode === FulfillmentMode.PICKUP) {
      const paid = [OrderStatus.CONFIRMED, OrderStatus.PREPARING, OrderStatus.PACKING, OrderStatus.READY_FOR_PICKUP];
      if (!paid.includes(order.status)) return {};
      const row = await this.dataSource.manager
        .createQueryBuilder(Order, "o")
        .addSelect("o.handoverPinNonce")
        .where("o.id = :id", { id: order.id })
        .getOne();
      return row?.handoverPinNonce ? { pickupPin: derivePin(order.id, "handover", row.handoverPinNonce) } : {};
    }
    return this.dispatchService.getBuyerPins(order);
  }

  async listBuyerOrders(buyerId: string, page = 1, limit = 20): Promise<OrderView[]> {
    const take = Math.min(Math.max(limit, 1), 50);
    const orders = await this.dataSource.manager.find(Order, {
      where: { buyerId },
      relations: ["lineSnapshots", "paymentIntent", "vendor"],
      order: { createdAt: "DESC" },
      skip: (Math.max(page, 1) - 1) * take,
      take,
    });
    return this.toViews(orders, "BUYER");
  }

  async listVendorOrders(accountId: string, vendorId: string, page = 1, limit = 20): Promise<OrderView[]> {
    await resolveVendorMember(this.dataSource.manager, vendorId, accountId, "orders:read");
    const take = Math.min(Math.max(limit, 1), 50);
    const orders = await this.dataSource.manager.find(Order, {
      where: { vendorId },
      relations: ["lineSnapshots", "paymentIntent", "vendor"],
      order: { createdAt: "DESC" },
      skip: (Math.max(page, 1) - 1) * take,
      take,
    });
    return this.toViews(orders, "VENDOR");
  }

  async listOrdersForAdmin(
    status: OrderStatus | undefined,
    page = 1,
    limit = 20,
  ): Promise<{ data: OrderView[]; total: number; page: number; limit: number }> {
    const take = Math.min(Math.max(limit, 1), 50);
    const [orders, total] = await this.dataSource.manager.findAndCount(Order, {
      where: status ? { status } : {},
      relations: ["lineSnapshots", "paymentIntent", "vendor"],
      order: { createdAt: "DESC" },
      skip: (Math.max(page, 1) - 1) * take,
      take,
    });
    return { data: await this.toViews(orders, "ADMIN"), total, page, limit: take };
  }

  /** Batched mapping to response DTOs: no raw Account entities, no PIN material, no N+1 queries. */
  private async toViews(orders: Order[], audience: "BUYER" | "VENDOR" | "ADMIN"): Promise<OrderView[]> {
    if (orders.length === 0) return [];
    const em = this.dataSource.manager;
    const deliveryIds = orders.filter((o) => o.fulfillmentMode === FulfillmentMode.DELIVERY).map((o) => o.id);
    const jobs = deliveryIds.length ? await em.find(FulfillmentJob, { where: { orderId: In(deliveryIds) } }) : [];
    const assignments = jobs.length
      ? await em.find(RunnerAssignment, {
          where: { jobId: In(jobs.map((j) => j.id)), status: In([AssignmentStatus.ACCEPTED, AssignmentStatus.COMPLETED]) },
          relations: ["runner", "runner.account"],
        })
      : [];
    const buyers =
      audience === "BUYER"
        ? []
        : await em.find(Account, {
            where: { id: In([...new Set(orders.map((o) => o.buyerId))]) },
            select: ["id", "fullName", "phone"],
          });

    return orders.map((o) => {
      const job = jobs.find((j) => j.orderId === o.id);
      const assignment = job && assignments.find((a) => a.jobId === job.id);
      const r = assignment?.runner;
      const parts = (r?.account?.fullName || "Runner").trim().split(/\s+/);
      const buyer = buyers.find((b) => b.id === o.buyerId);
      return {
        id: o.id,
        orderNumber: o.orderNumber,
        status: o.status,
        serviceType: o.serviceType,
        checkoutMode: o.checkoutMode,
        fulfillmentMode: o.fulfillmentMode,
        campusId: o.campusId,
        vendorId: o.vendorId,
        vendor: o.vendor
          ? { id: o.vendor.id, name: o.vendor.name, slug: o.vendor.slug, phone: o.vendor.phone, addressText: o.vendor.addressText, logoUrl: o.vendor.logoUrl }
          : undefined,
        buyer: buyer ? { id: buyer.id, firstName: firstName(buyer.fullName), phone: audience === "ADMIN" ? buyer.phone : undefined } : undefined,
        pickupAddressText: o.pickupAddressText,
        dropoffAddressText: o.dropoffAddressText,
        pickupLocation: o.pickupLocation,
        dropoffLocation: audience === "VENDOR" ? undefined : o.dropoffLocation,
        scheduledWindowStart: o.scheduledWindowStart,
        scheduledWindowEnd: o.scheduledWindowEnd,
        scheduledTimezone: o.scheduledTimezone,
        // The buyer entered these; vendors never see the recipient (only the assigned runner does, via dispatch).
        notes: o.notes ?? null,
        recipient: audience !== "VENDOR" && o.recipientName ? { name: o.recipientName, phone: o.recipientPhone ?? "" } : null,
        isUrgent: o.isUrgent,
        subtotalKobo: o.subtotalKobo,
        estimatedItemCostKobo: o.estimatedItemCostKobo,
        packagingFeeKobo: o.packagingFeeKobo,
        deliveryFeeKobo: o.deliveryFeeKobo,
        serviceFeeKobo: o.serviceFeeKobo,
        urgencyFeeKobo: o.urgencyFeeKobo,
        vatKobo: o.vatKobo,
        tipKobo: o.tipKobo,
        totalKobo: o.totalKobo,
        currency: o.currency,
        revisionReason: o.revisionReason,
        cancelReason: o.cancelReason,
        cancelReasonCode: o.cancelReasonCode,
        lineSnapshots: (o.lineSnapshots ?? []).map((l) => ({
          id: l.id,
          catalogItemId: l.catalogItemId,
          name: l.name,
          unitPriceKobo: l.unitPriceKobo,
          quantity: l.quantity,
          totalPriceKobo: l.totalPriceKobo,
          optionsSnapshot: l.optionsSnapshot,
          isEstimate: l.isEstimate,
          revisedUnitPriceKobo: l.revisedUnitPriceKobo,
          revisedQuantity: l.revisedQuantity,
        })),
        paymentIntent: o.paymentIntent
          ? { status: o.paymentIntent.status, amountKobo: o.paymentIntent.amountKobo, currency: o.paymentIntent.currency }
          : undefined,
        runner: r
          ? {
              id: r.id,
              name: parts.length > 1 ? `${parts[0]} ${parts[1][0]}.` : parts[0],
              vehicle: r.vehicleType,
              avatarUrl: avatarPublicUrl(r.account?.avatarKey),
              phone: assignment!.status === AssignmentStatus.ACCEPTED ? r.account?.phone || undefined : undefined,
              status: assignment!.status,
              jobStatus: job!.status,
            }
          : null,
        createdAt: o.createdAt,
        updatedAt: o.updatedAt,
      };
    });
  }

  // ---------------------------------------------------------------- status changes

  /**
   * Vendor fulfilment transitions for any member with orders:update (owner, manager, staff).
   * Lock first, then check: the decision and its side effects share the row lock.
   */
  async updateVendorOrderStatus(
    accountId: string,
    vendorId: string,
    orderId: string,
    newStatus: OrderStatus,
    reasonCode?: string,
    cancelReason?: string,
  ): Promise<OrderView> {
    await this.dataSource.transaction(async (em) => {
      await resolveVendorMember(em, vendorId, accountId, "orders:update");
      const order = await this.lockOrder(em, orderId);
      if (order.vendorId !== vendorId) throw new NotFoundException(`Order ${orderId} not found`);
      if (order.status === newStatus) return;
      if (newStatus === OrderStatus.CANCELLED && !reasonCode) {
        throw new BadRequestException("A reasonCode is required to cancel a paid order");
      }
      applyTransition("VENDOR", order, newStatus);

      if (newStatus === OrderStatus.CANCELLED || newStatus === OrderStatus.REJECTED) {
        order.cancelReasonCode = reasonCode ?? null;
        order.cancelReason = cancelReason ?? reasonCode ?? "Vendor declined the order";
        await this.applyCancellationEffects(em, order, `Vendor ${newStatus.toLowerCase()}: ${order.cancelReason}`);
      }
      await em.save(Order, order);

      if (newStatus === OrderStatus.READY_FOR_PICKUP && order.fulfillmentMode === FulfillmentMode.DELIVERY) {
        await this.dispatchService.initiateDispatch(order.id, undefined, em);
      }
    });
    return this.getOrderById(orderId, accountId, undefined, { vendorId });
  }

  /**
   * Vendor counter handover. PICKUP orders: the vendor enters the buyer's PIN (→ DELIVERED).
   * Delivery orders: the vendor enters the assigned runner's pickup PIN (→ IN_TRANSIT).
   */
  async confirmHandover(accountId: string, vendorId: string, orderId: string, pin: string): Promise<OrderView> {
    const probe = await this.dataSource.manager.findOne(Order, { where: { id: orderId } });
    if (!probe || probe.vendorId !== vendorId) throw new NotFoundException(`Order ${orderId} not found`);
    if (probe.fulfillmentMode !== FulfillmentMode.PICKUP) {
      await this.dispatchService.confirmVendorPickup(accountId, vendorId, orderId, pin);
      return this.getOrderById(orderId, accountId, undefined, { vendorId });
    }

    const outcome = await this.dataSource.transaction(async (em) => {
      await resolveVendorMember(em, vendorId, accountId, "orders:update");
      const order = await em
        .createQueryBuilder(Order, "o")
        .addSelect(["o.handoverPinNonce", "o.handoverPinHash"])
        .where("o.id = :id", { id: orderId })
        .setLock("pessimistic_write")
        .getOne();
      if (!order) throw new NotFoundException(`Order ${orderId} not found`);
      if (order.status !== OrderStatus.READY_FOR_PICKUP) throw new ConflictException("Order is not ready for collection");
      if (order.handoverPinAttempts >= MAX_PIN_ATTEMPTS) return "locked" as const;
      if (!pinMatches(order.id, pin, order.handoverPinHash)) {
        order.handoverPinAttempts += 1;
        await em.save(Order, order);
        return order.handoverPinAttempts >= MAX_PIN_ATTEMPTS ? ("locked" as const) : ("wrong" as const);
      }
      applyTransition("DISPATCH", order, OrderStatus.DELIVERED);
      await em.save(Order, order);
      return "ok" as const;
    });
    if (outcome === "locked") {
      this.logger.warn(`Pickup handover for order ${orderId} locked after ${MAX_PIN_ATTEMPTS} wrong PINs; needs support`);
      throw new HttpException("Too many incorrect PIN attempts. Contact support to release this order.", HttpStatus.LOCKED);
    }
    if (outcome === "wrong") throw new BadRequestException("Invalid verification PIN");
    return this.getOrderById(orderId, accountId, undefined, { vendorId });
  }

  /** Buyer may withdraw only before payment (state machine BUYER rules). */
  async cancelOrderByBuyer(buyerId: string, orderId: string, cancelReason?: string): Promise<OrderView> {
    await this.dataSource.transaction(async (em) => {
      const order = await this.lockOrder(em, orderId);
      if (order.buyerId !== buyerId) throw new ForbiddenException("You are not authorized to cancel this order");
      applyTransition("BUYER", order, OrderStatus.CANCELLED);
      order.cancelReason = cancelReason || "Cancelled by buyer";
      order.cancelReasonCode = "BUYER_CANCELLED";
      await this.applyCancellationEffects(em, order, order.cancelReason);
      await em.save(Order, order);
    });
    return this.getOrderById(orderId, buyerId);
  }

  /** Admin cancellation with a mandatory reason; audit row written in the same transaction. */
  async cancelOrderByAdmin(adminId: string, orderId: string, dto: AdminCancelOrderDto): Promise<OrderView> {
    if (!dto.note || dto.note.trim().length < 10) throw new BadRequestException("note must be at least 10 characters");
    await this.dataSource.transaction(async (em) => {
      const order = await this.lockOrder(em, orderId);
      const before = { status: order.status };
      applyTransition("ADMIN", order, OrderStatus.CANCELLED);
      order.cancelReasonCode = dto.reasonCode;
      order.cancelReason = dto.note.trim();
      await this.applyCancellationEffects(em, order, `Admin ${dto.reasonCode}: ${order.cancelReason}`);
      await em.save(Order, order);
      await em.save(
        AuditLog,
        em.create(AuditLog, {
          actorId: adminId,
          actorRole: "SUPER_ADMIN",
          action: "ORDER_CANCELLED",
          resourceType: "order",
          resourceId: order.id,
          beforeState: before,
          afterState: { status: order.status, reasonCode: dto.reasonCode, note: order.cancelReason },
        }),
      );
    });
    return this.getOrderById(orderId, adminId, "SUPER_ADMIN");
  }

  /**
   * Shared cancellation effects inside the cancelling transaction: release leased stock, restore stock
   * already deducted at capture, close the fulfilment job/offers, and refund a captured payment.
   */
  private async applyCancellationEffects(em: EntityManager, order: Order, reason: string): Promise<void> {
    const reservations = await em.find(InventoryReservation, {
      where: { orderId: order.id, status: In([ReservationStatus.ACTIVE, ReservationStatus.CONFIRMED]) },
      lock: { mode: "pessimistic_write" },
    });
    for (const res of reservations) {
      const item = await em.findOne(CatalogItem, { where: { id: res.catalogItemId }, lock: { mode: "pessimistic_write" } });
      if (item) {
        if (res.status === ReservationStatus.ACTIVE) {
          item.reservedStock = Math.max(0, (item.reservedStock || 0) - res.quantity);
        } else if (item.stock !== undefined && item.stock !== null) {
          item.stock += res.quantity; // captured orders already deducted stock
        }
        await em.save(CatalogItem, item);
      }
      res.status = ReservationStatus.RELEASED;
      await em.save(InventoryReservation, res);
    }
    await this.dispatchService.closeJobForOrder(em, order.id);
    // No-op when the order was never captured; records a PENDING refund otherwise.
    await this.paymentsService.refundOrder(order.id, reason, em);
  }

  private async lockOrder(em: EntityManager, orderId: string): Promise<Order> {
    const order = await em.findOne(Order, { where: { id: orderId }, lock: { mode: "pessimistic_write" } });
    if (!order) throw new NotFoundException(`Order ${orderId} not found`);
    return order;
  }
}
