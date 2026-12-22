import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  NotFoundException,
} from "@nestjs/common";
import { OrderService } from "../src/modules/orders/order.service";
import { PricingService } from "../src/modules/orders/pricing.service";
import { Order, OrderStatus } from "../src/modules/orders/entities/order.entity";
import { OrderQuote } from "../src/modules/orders/entities/order-quote.entity";
import { PricingPolicy } from "../src/modules/orders/entities/pricing-policy.entity";
import { PaymentIntent } from "../src/modules/orders/entities/payment-intent.entity";
import { InventoryReservation } from "../src/modules/orders/entities/inventory-reservation.entity";
import { OrderLineSnapshot } from "../src/modules/orders/entities/order-line-snapshot.entity";
import { Vendor } from "../src/modules/vendors/entities/vendor.entity";
import { VendorMember } from "../src/modules/vendors/entities/vendor-member.entity";
import { CatalogItem } from "../src/modules/catalog/entities/catalog-item.entity";
import { Campus } from "../src/modules/campus/entities/campus.entity";
import { VendorInquiry } from "../src/modules/inquiries/entities/vendor-inquiry.entity";

const VENDOR_ID = "11111111-1111-4111-8111-111111111111";
const ITEM_ID = "22222222-2222-4222-8222-222222222222";
const OPT_BEEF = "33333333-3333-4333-8333-333333333333";
const OPT_FISH = "44444444-4444-4444-8444-444444444444";
const QUOTE_ID = "55555555-5555-4555-8555-555555555555";

const allDay = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dayOfWeek: d, openTime: "00:00:00", closeTime: "00:00:00", isClosed: false }));
const policy = {
  id: "policy-1", status: "APPROVED", baseDeliveryFeeKobo: 50000, perStepFeeKobo: 10000, stepMeters: 500,
  freeDistanceMeters: 2000, serviceFeeBps: 500, serviceFeeMinKobo: 10000, serviceFeeMaxKobo: 50000,
  vendorCommissionBps: 1000, platformDeliveryShareBps: 1500, vatBps: 750, serviceFeeAppliesToPickup: false,
  urgencyFeeKobo: 20000, maxTipKobo: 2000000, maxDeclaredItemCostKobo: 2000000,
};

function makeVendor(over: Partial<Vendor> = {}): any {
  return {
    id: VENDOR_ID, ownerId: "owner-1", campusId: "campus-1", category: "FOOD_AND_DRINKS", status: "APPROVED",
    isOpen: true, autoAcceptOrders: true, name: "Mama Iya", addressText: "Food Court", packagingFeeKobo: 10000,
    location: { type: "Point", coordinates: [7.649, 11.152] }, hours: allDay, ...over,
  };
}
function makeItem(over: any = {}): any {
  return {
    id: ITEM_ID, vendorId: VENDOR_ID, name: "Jollof", priceKobo: 250000, isAvailable: true, stock: null, reservedStock: 0,
    optionGroups: [
      { id: "g1", name: "Protein", minSelectable: 1, maxSelectable: 1, options: [
        { id: OPT_BEEF, name: "Beef", priceDeltaKobo: 50000, isAvailable: true },
        { id: OPT_FISH, name: "Fish", priceDeltaKobo: 70000, isAvailable: true },
      ] },
    ],
    ...over,
  };
}

describe("OrderService", () => {
  let state: { vendor: any; items: any[]; order: any; quote: any; members: any[]; reservations: any[] };
  let em: any;
  let dispatch: any;
  let payments: any;
  let service: OrderService;
  const quoteReq = {
    vendorId: VENDOR_ID, serviceType: "GROCERIES_AND_SHOPS", fulfillmentMode: "DELIVERY" as const,
    items: [{ catalogItemId: ITEM_ID, quantity: 2, optionIds: [OPT_BEEF] }],
    dropoff: { lat: 11.155, lng: 7.647, landmark: "Suleiman Hall" }, tipKobo: 20000,
  };

  beforeEach(() => {
    state = { vendor: makeVendor(), items: [makeItem()], order: null, quote: null, members: [], reservations: [] };
    em = {
      query: vi.fn(async (sql: string) => (sql.includes("AS inside") ? [{ inside: true }] : [{ id: "campus-1" }])),
      findOne: vi.fn(async (cls: any, opts: any) => {
        const w = opts?.where ?? {};
        if (cls === Vendor) return state.vendor && (!w.id || w.id === state.vendor.id) ? state.vendor : null;
        if (cls === Campus) return { id: "campus-1", code: "ABU_SAMARU", isActive: true };
        if (cls === PricingPolicy) return policy;
        if (cls === Order) {
          if (w.quoteId || w.idempotencyKey) return null;
          return state.order && state.order.id === w.id ? state.order : null;
        }
        if (cls === OrderQuote) return state.quote && state.quote.buyerId === w.buyerId ? state.quote : null;
        if (cls === VendorMember) return state.members.find((m) => m.accountId === w.accountId) ?? null;
        if (cls === CatalogItem) return state.items.find((i) => i.id === w.id) ?? null;
        if (cls === PaymentIntent) return null;
        return null;
      }),
      find: vi.fn(async (cls: any) => {
        if (cls === CatalogItem) return state.items;
        if (cls === InventoryReservation) return state.reservations;
        if (cls === OrderLineSnapshot) return state.order?.lineSnapshots ?? [];
        return [];
      }),
      findAndCount: vi.fn(async () => [[], 0]),
      create: vi.fn((_cls: any, v: any) => ({ ...v })),
      save: vi.fn(async (_cls: any, v?: any) => {
        const e = v ?? _cls;
        if (_cls === OrderQuote) return { ...e, id: QUOTE_ID };
        if (_cls === Order && !e.id) return { ...e, id: "order-new" };
        return e;
      }),
      remove: vi.fn(),
    };
    const dataSource: any = { manager: em, transaction: vi.fn(async (cb: any) => cb(em)) };
    dispatch = {
      checkCapacity: vi.fn().mockResolvedValue({ available: true }),
      initiateDispatch: vi.fn().mockResolvedValue({ job: {}, offers: [] }),
      closeJobForOrder: vi.fn(),
      getBuyerPins: vi.fn().mockResolvedValue({}),
    };
    payments = { refundOrder: vi.fn() };
    service = new OrderService(dataSource, new PricingService(dataSource), dispatch, payments);
    // getOrderById is exercised separately; status tests only care about the transaction.
    vi.spyOn(service, "getOrderById").mockImplementation(async (id: string) => ({ id, status: state.order?.status }) as any);
  });

  afterEach(() => {
    delete process.env.ENABLE_GAS_SERVICE;
    delete process.env.ENABLE_PAYMENT_SIMULATION;
  });

  describe("quote (price tampering & catalog rules)", () => {
    it("prices from the catalog, vendor packaging fee and vendor location; derives serviceType from the vendor", async () => {
      const q = await service.calculateOrderQuote("buyer-1", quoteReq as any);
      expect(q.serviceType).toBe("FOOD_AND_DRINKS");
      expect(q.subtotalKobo).toBe((250000 + 50000) * 2);
      expect(q.packagingFeeKobo).toBe(10000);
      expect(q.checkoutMode).toBe("EXPRESS");
      expect(q.vatKobo).toBeGreaterThan(0);
      expect(q.totalKobo).toBe(q.subtotalKobo + q.packagingFeeKobo + q.deliveryFeeKobo + q.serviceFeeKobo + q.urgencyFeeKobo + q.vatKobo + q.tipKobo);
      expect(dispatch.checkCapacity).toHaveBeenCalledWith("campus-1", 11.152, 7.649, "FOOD_AND_DRINKS");
      expect(q.quoteId).toBe(QUOTE_ID);
    });

    it("rejects lines without a catalog item of that vendor", async () => {
      await expect(service.calculateOrderQuote("b", { ...quoteReq, items: [{ quantity: 1 }] } as any)).rejects.toThrow(BadRequestException);
      state.items = [];
      await expect(service.calculateOrderQuote("b", quoteReq as any)).rejects.toThrow(BadRequestException);
    });

    it("rejects unknown options and enforces option-group min/max", async () => {
      const bad = (optionIds: string[]) => ({ ...quoteReq, items: [{ catalogItemId: ITEM_ID, quantity: 1, optionIds }] });
      await expect(service.calculateOrderQuote("b", bad(["66666666-6666-4666-8666-666666666666"]) as any)).rejects.toThrow(BadRequestException);
      await expect(service.calculateOrderQuote("b", bad([]) as any)).rejects.toThrow(/between 1 and 1/);
      await expect(service.calculateOrderQuote("b", bad([OPT_BEEF, OPT_FISH]) as any)).rejects.toThrow(/between 1 and 1/);
    });

    it("enforces every group independently on multi-group items (protein + extras)", async () => {
      const EXTRA_EGG = "77777777-7777-4777-8777-777777777771";
      const EXTRA_PLANTAIN = "77777777-7777-4777-8777-777777777772";
      const EXTRA_SALAD = "77777777-7777-4777-8777-777777777773";
      state.items = [makeItem({ optionGroups: [
        ...makeItem().optionGroups,
        { id: "g2", name: "Extras", minSelectable: 0, maxSelectable: 2, options: [
          { id: EXTRA_EGG, name: "Egg", priceDeltaKobo: 20000, isAvailable: true },
          { id: EXTRA_PLANTAIN, name: "Plantain", priceDeltaKobo: 30000, isAvailable: true },
          { id: EXTRA_SALAD, name: "Salad", priceDeltaKobo: 10000, isAvailable: false },
        ] },
      ] })];
      const req = (optionIds: string[]) => ({ ...quoteReq, items: [{ catalogItemId: ITEM_ID, quantity: 1, optionIds }] });
      const q = await service.calculateOrderQuote("b", req([OPT_FISH, EXTRA_EGG, EXTRA_PLANTAIN]) as any);
      expect(q.subtotalKobo).toBe(250000 + 70000 + 20000 + 30000);
      await expect(service.calculateOrderQuote("b", req([EXTRA_EGG]) as any)).rejects.toThrow(/"Protein".*between 1 and 1/);
      await expect(service.calculateOrderQuote("b", req([OPT_BEEF, EXTRA_EGG, EXTRA_PLANTAIN, EXTRA_SALAD]) as any)).rejects.toThrow(/unavailable/);
      await expect(service.calculateOrderQuote("b", req([OPT_BEEF, OPT_FISH, EXTRA_EGG]) as any)).rejects.toThrow(/"Protein"/);
    });

    it("only APPROVED, open vendors can sell", async () => {
      state.vendor = makeVendor({ status: "PENDING" as any });
      await expect(service.calculateOrderQuote("b", quoteReq as any)).rejects.toThrow(ForbiddenException);
      state.vendor = makeVendor({ isOpen: false });
      await expect(service.calculateOrderQuote("b", quoteReq as any)).rejects.toThrow(ConflictException);
    });

    it("gas gate: gas vendors need ENABLE_GAS_SERVICE; pharmacy is always rejected", async () => {
      state.vendor = makeVendor({ category: "COOKING_GAS" as any });
      await expect(service.calculateOrderQuote("b", quoteReq as any)).rejects.toThrow(ForbiddenException);
      state.vendor = makeVendor({ category: "PHARMACY" as any });
      process.env.ENABLE_GAS_SERVICE = "true";
      await expect(service.calculateOrderQuote("b", quoteReq as any)).rejects.toThrow(ForbiddenException);
      await expect(
        service.calculateOrderQuote("b", { serviceType: "COOKING_GAS", campusId: "campus-1", items: [{ quantity: 1, description: "x" }] } as any),
      ).rejects.toThrow(BadRequestException); // gas must come from a gas vendor
    });

    it("caps custom-errand estimates and labels them as estimates", async () => {
      const req = {
        serviceType: "CUSTOM_ERRAND", campusId: "campus-1", pickup: { lat: 11.152, lng: 7.649, landmark: "Gate" },
        dropoff: { lat: 11.153, lng: 7.648, landmark: "Hall" }, items: [{ quantity: 1, description: "Printing", estimatedItemCostKobo: 3000000 }],
      };
      await expect(service.calculateOrderQuote("b", req as any)).rejects.toThrow(/cannot exceed/);
      req.items[0].estimatedItemCostKobo = 50000;
      const q = await service.calculateOrderQuote("b", req as any);
      expect(q.subtotalIsEstimate).toBe(true);
      expect(q.lines[0].isEstimate).toBe(true);
    });

    it("validates scheduled windows (offset, order, future, ≤7 days)", async () => {
      const at = (h: number) => new Date(Date.now() + h * 3600000).toISOString();
      await expect(service.calculateOrderQuote("b", { ...quoteReq, scheduledWindow: { start: at(2), end: at(1) } } as any)).rejects.toThrow(/start before/);
      await expect(service.calculateOrderQuote("b", { ...quoteReq, scheduledWindow: { start: at(-2), end: at(1) } } as any)).rejects.toThrow(/future/);
      await expect(service.calculateOrderQuote("b", { ...quoteReq, scheduledWindow: { start: at(200), end: at(201) } } as any)).rejects.toThrow(/7 days/);
      await expect(service.calculateOrderQuote("b", { ...quoteReq, scheduledWindow: { start: "2030-01-01T10:00:00", end: "2030-01-01T11:00:00" } } as any)).rejects.toThrow(/offset/);
    });
  });

  describe("createOrder", () => {
    it("requires an Idempotency-Key", async () => {
      await expect(service.createOrder("b", undefined, { quoteId: QUOTE_ID })).rejects.toThrow(BadRequestException);
    });

    it("rejects someone else's or an expired quote", async () => {
      state.quote = { id: QUOTE_ID, buyerId: "other", payload: { request: quoteReq }, totalKobo: 1, expiresAt: new Date(Date.now() + 60000) };
      await expect(service.createOrder("b", "key-12345678", { quoteId: QUOTE_ID })).rejects.toThrow(NotFoundException);
      state.quote = { ...state.quote, buyerId: "b", expiresAt: new Date(Date.now() - 1000) };
      await expect(service.createOrder("b", "key-12345678", { quoteId: QUOTE_ID })).rejects.toThrow(GoneException);
    });

    it("rejects when live prices no longer match the quote", async () => {
      state.quote = { id: QUOTE_ID, buyerId: "b", payload: { request: quoteReq }, totalKobo: 1, expiresAt: new Date(Date.now() + 60000) };
      await expect(service.createOrder("b", "key-12345678", { quoteId: QUOTE_ID })).rejects.toThrow(/Prices changed/);
    });

    it("creates the order from the quote with the policy snapshot", async () => {
      const q = await service.calculateOrderQuote("b", quoteReq as any);
      state.quote = { id: QUOTE_ID, buyerId: "b", payload: { request: quoteReq }, totalKobo: q.totalKobo, expiresAt: new Date(Date.now() + 60000) };
      await service.createOrder("b", "key-12345678", { quoteId: QUOTE_ID });
      const saved = em.save.mock.calls.find((c: any[]) => c[0] === Order)[1];
      expect(saved).toMatchObject({
        totalKobo: q.totalKobo, vatKobo: q.vatKobo, pricingPolicyId: "policy-1", vendorCommissionBps: 1000,
        platformDeliveryShareBps: 1500, status: OrderStatus.AWAITING_PAYMENT, serviceType: "FOOD_AND_DRINKS",
        idempotencyKey: "key-12345678", quoteId: QUOTE_ID,
      });
      expect(saved.orderNumber).toMatch(/^QE-[A-Z2-9]{8}$/);
    });

    it("replays the same order for a repeated Idempotency-Key", async () => {
      em.findOne.mockImplementationOnce(async () => ({ id: "existing" }));
      await expect(service.createOrder("b", "key-12345678", { quoteId: QUOTE_ID })).resolves.toMatchObject({ id: "existing" });
      expect(em.save).not.toHaveBeenCalled();
    });
  });

  describe("actor transitions", () => {
    beforeEach(() => {
      state.order = { id: "o1", vendorId: VENDOR_ID, buyerId: "b", status: OrderStatus.AWAITING_PAYMENT, fulfillmentMode: "DELIVERY" };
    });

    it("vendor cannot confirm an unpaid order or mark it delivered", async () => {
      await expect(service.updateVendorOrderStatus("owner-1", VENDOR_ID, "o1", OrderStatus.CONFIRMED)).rejects.toThrow(ConflictException);
      state.order.status = OrderStatus.READY_FOR_PICKUP;
      await expect(service.updateVendorOrderStatus("owner-1", VENDOR_ID, "o1", OrderStatus.DELIVERED)).rejects.toThrow(ConflictException);
    });

    it("staff members may update status; strangers may not", async () => {
      state.order.status = OrderStatus.CONFIRMED;
      state.members = [{ accountId: "staff-1", role: "STAFF" }];
      await service.updateVendorOrderStatus("staff-1", VENDOR_ID, "o1", OrderStatus.PREPARING);
      expect(state.order.status).toBe(OrderStatus.PREPARING);
      await expect(service.updateVendorOrderStatus("stranger", VENDOR_ID, "o1", OrderStatus.PACKING)).rejects.toThrow(ForbiddenException);
    });

    it("READY_FOR_PICKUP on a delivery order starts dispatch in the same transaction", async () => {
      state.order.status = OrderStatus.PREPARING;
      await service.updateVendorOrderStatus("owner-1", VENDOR_ID, "o1", OrderStatus.READY_FOR_PICKUP);
      expect(dispatch.initiateDispatch).toHaveBeenCalledWith("o1", undefined, em);
    });

    it("vendor cancel of a paid order needs a reason code, then refunds, closes the job and restores stock", async () => {
      state.order.status = OrderStatus.PREPARING;
      await expect(service.updateVendorOrderStatus("owner-1", VENDOR_ID, "o1", OrderStatus.CANCELLED)).rejects.toThrow(BadRequestException);
      state.items[0].stock = 3;
      state.reservations = [{ catalogItemId: ITEM_ID, quantity: 2, status: "CONFIRMED" }];
      await service.updateVendorOrderStatus("owner-1", VENDOR_ID, "o1", OrderStatus.CANCELLED, "OUT_OF_STOCK");
      expect(state.order.status).toBe(OrderStatus.CANCELLED);
      expect(state.items[0].stock).toBe(5);
      expect(state.reservations[0].status).toBe("RELEASED");
      expect(dispatch.closeJobForOrder).toHaveBeenCalledWith(em, "o1");
      expect(payments.refundOrder).toHaveBeenCalledWith("o1", expect.stringContaining("OUT_OF_STOCK"), em);
    });

    it("buyer can cancel before payment but not after", async () => {
      await service.cancelOrderByBuyer("b", "o1");
      expect(state.order.status).toBe(OrderStatus.CANCELLED);
      state.order.status = OrderStatus.CONFIRMED;
      await expect(service.cancelOrderByBuyer("b", "o1")).rejects.toThrow(ConflictException);
      await expect(service.cancelOrderByBuyer("intruder", "o1")).rejects.toThrow(ForbiddenException);
    });

    it("admin cancel refunds and writes an audit row in the same transaction", async () => {
      state.order.status = OrderStatus.IN_TRANSIT;
      await service.cancelOrderByAdmin("admin-1", "o1", { reasonCode: "SAFETY", note: "Runner reported unsafe route" });
      expect(state.order.status).toBe(OrderStatus.CANCELLED);
      expect(payments.refundOrder).toHaveBeenCalled();
      expect(em.save.mock.calls.some((c: any[]) => c[0]?.name === "AuditLog")).toBe(true);
    });

    it("price revision only from AWAITING_VENDOR_CONFIRMATION, with server-recomputed totals", async () => {
      await expect(
        service.reviseOrderPrice("owner-1", VENDOR_ID, "o1", { reason: "x", lines: [{ lineId: "l1", unitPriceKobo: 1, quantity: 1 }] }),
      ).rejects.toThrow(ConflictException);
      state.order = {
        ...state.order, status: OrderStatus.AWAITING_VENDOR_CONFIRMATION, pricingPolicyId: "policy-1", packagingFeeKobo: 0,
        tipKobo: 0, isUrgent: false, pickupLocation: { coordinates: [7.649, 11.152] }, dropoffLocation: { coordinates: [7.649, 11.152] },
        lineSnapshots: [{ id: "l1", unitPriceKobo: 100000, quantity: 1 }],
      };
      await service.reviseOrderPrice("owner-1", VENDOR_ID, "o1", { reason: "Price up", lines: [{ lineId: "l1", unitPriceKobo: 300000, quantity: 1 }] });
      expect(state.order).toMatchObject({ status: OrderStatus.PRICE_REVISION_REQUESTED, subtotalKobo: 300000, revisionReason: "Price up" });
      expect(state.order.totalKobo).toBe(300000 + 50000 + 15000 + state.order.vatKobo);
    });
  });

  describe("inquiry-priced lines (approved vendor quotes)", () => {
    const INQ_ID = "77777777-7777-4777-8777-777777777777";
    let inquiry: any;
    const inqReq = { ...quoteReq, items: [{ inquiryId: INQ_ID, quantity: 2, optionIds: [] }] };

    beforeEach(() => {
      inquiry = {
        id: INQ_ID, buyerId: "b", vendorId: VENDOR_ID, quote: { item: "Party jollof", quantity: 2, status: "approved" },
        quotePriceKobo: 900000, quoteExpiresAt: new Date(Date.now() + 3600_000), consumedOrderId: null,
      };
      const find = em.find.getMockImplementation();
      em.find.mockImplementation(async (cls: any, opts: any) => {
        if (cls !== VendorInquiry) return find(cls, opts);
        const w = opts.where;
        return inquiry.buyerId === w.buyerId && inquiry.vendorId === w.vendorId ? [inquiry] : [];
      });
      const findOne = em.findOne.getMockImplementation();
      em.findOne.mockImplementation(async (cls: any, opts: any) =>
        cls === VendorInquiry ? (opts.where.buyerId === inquiry.buyerId ? inquiry : null) : findOne(cls, opts),
      );
      em.update = vi.fn(async (_cls: any, _w: any, patch: any) => Object.assign(inquiry, patch));
    });

    it("prices the line from the server-stored quote, never the client", async () => {
      const q = await service.calculateOrderQuote("b", inqReq as any);
      expect(q.lines).toEqual([expect.objectContaining({ inquiryId: INQ_ID, quantity: 1, unitPriceKobo: 900000, totalPriceKobo: 900000 })]);
      expect(q.subtotalKobo).toBe(900000);
    });

    it("only the buyer who approved it may use it, and only while approved and unexpired", async () => {
      await expect(service.calculateOrderQuote("intruder", inqReq as any)).rejects.toThrow(/Approved quote not found/);
      inquiry.quote.status = "pending";
      await expect(service.calculateOrderQuote("b", inqReq as any)).rejects.toThrow(BadRequestException);
      inquiry.quote.status = "approved";
      inquiry.quoteExpiresAt = new Date(Date.now() - 1000);
      await expect(service.calculateOrderQuote("b", inqReq as any)).rejects.toThrow(/expired/);
    });

    it("rejects a changed quantity and a line with both catalog and inquiry ids", async () => {
      await expect(service.calculateOrderQuote("b", { ...inqReq, items: [{ inquiryId: INQ_ID, quantity: 5 }] } as any)).rejects.toThrow(/quantity/);
      await expect(
        service.calculateOrderQuote("b", { ...inqReq, items: [{ inquiryId: INQ_ID, catalogItemId: ITEM_ID, quantity: 2 }] } as any),
      ).rejects.toThrow(/exactly one/);
    });

    it("is single use: order creation consumes it and a second order is refused", async () => {
      const q = await service.calculateOrderQuote("b", inqReq as any);
      state.quote = { id: QUOTE_ID, buyerId: "b", payload: { request: inqReq }, totalKobo: q.totalKobo, expiresAt: new Date(Date.now() + 60000) };
      await service.createOrder("b", "key-12345678", { quoteId: QUOTE_ID });
      expect(inquiry.consumedOrderId).toBe("order-new");
      await expect(service.createOrder("b", "key-87654321", { quoteId: QUOTE_ID })).rejects.toThrow(/already been used/);
      await expect(service.calculateOrderQuote("b", inqReq as any)).rejects.toThrow(/already been used/);
    });
  });

  describe("task orders: package recipient, notes, campus", () => {
    const pkg = {
      serviceType: "SEND_PACKAGE", pickup: { lat: 11.152, lng: 7.649, landmark: "Gate" },
      dropoff: { lat: 11.153, lng: 7.648, landmark: "Hall" }, items: [{ quantity: 1, description: "Envelope" }],
      recipient: { name: " Aisha Bello ", phone: "0803 123 4567" }, notes: "Call on arrival",
    };
    beforeEach(() => {
      em.query = vi.fn(async (sql: string) => (sql.includes("AS inside") ? [{ inside: true }] : [{ id: "campus-1" }]));
    });

    it("derives the campus from the pickup point, normalises the recipient and carries both onto the order", async () => {
      const q = await service.calculateOrderQuote("b", pkg as any);
      expect(em.query).toHaveBeenCalledWith(expect.stringContaining("ST_Contains"), [7.649, 11.152]);
      state.quote = { id: QUOTE_ID, buyerId: "b", payload: { request: pkg }, totalKobo: q.totalKobo, expiresAt: new Date(Date.now() + 60000) };
      await service.createOrder("b", "key-12345678", { quoteId: QUOTE_ID });
      const saved = em.save.mock.calls.find((c: any[]) => c[0] === Order)[1];
      expect(saved).toMatchObject({ campusId: "campus-1", recipientName: "Aisha Bello", recipientPhone: "+2348031234567", notes: "Call on arrival" });
    });

    it("requires a valid recipient for packages and a pickup inside an active campus", async () => {
      await expect(service.calculateOrderQuote("b", { ...pkg, recipient: undefined } as any)).rejects.toThrow(/recipient/i);
      await expect(service.calculateOrderQuote("b", { ...pkg, recipient: { name: "A", phone: "12345" } } as any)).rejects.toThrow(/Nigerian/);
      em.query.mockResolvedValueOnce([]);
      await expect(service.calculateOrderQuote("b", pkg as any)).rejects.toThrow(/inside an active campus/);
    });

    it("rejects a raw dropoff outside the order's campus", async () => {
      em.query = vi.fn(async (sql: string) => (sql.includes("AS inside") ? [{ inside: false }] : [{ id: "campus-1" }]));
      await expect(service.calculateOrderQuote("b", pkg as any)).rejects.toThrow(/Dropoff must be inside/);
    });
  });

  describe("simulate-payment", () => {
    it("does not exist unless explicitly enabled outside production", async () => {
      await expect(service.simulatePayment("b", "o1")).rejects.toThrow(NotFoundException);
    });

    it("only the order's buyer can simulate", async () => {
      process.env.ENABLE_PAYMENT_SIMULATION = "true";
      state.order = { id: "o1", buyerId: "b", status: OrderStatus.AWAITING_PAYMENT, vendorId: VENDOR_ID };
      await expect(service.simulatePayment("other", "o1")).rejects.toThrow(ForbiddenException);
      await service.simulatePayment("b", "o1");
      expect(state.order.status).toBe(OrderStatus.CONFIRMED);
    });
  });
});
