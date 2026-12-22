import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  ForbiddenException,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from "@nestjs/common";
import { Repository, DataSource, EntityManager } from "typeorm";
import { OrderService } from "../src/modules/orders/order.service";
import { Order, OrderStatus, CheckoutMode } from "../src/modules/orders/entities/order.entity";
import { OrderLineSnapshot } from "../src/modules/orders/entities/order-line-snapshot.entity";
import { PaymentIntent, PaymentStatus } from "../src/modules/orders/entities/payment-intent.entity";
import {
  InventoryReservation,
  ReservationStatus,
} from "../src/modules/orders/entities/inventory-reservation.entity";
import { PricingService } from "../src/modules/orders/pricing.service";
import { Vendor } from "../src/modules/vendors/entities/vendor.entity";
import { CatalogItem } from "../src/modules/catalog/entities/catalog-item.entity";
import { Campus } from "../src/modules/campus/entities/campus.entity";

describe("OrderService (Hybrid Checkout, Concurrency & Lifecycle)", () => {
  let orderService: OrderService;
  let orderRepo: Partial<Repository<Order>>;
  let lineRepo: Partial<Repository<OrderLineSnapshot>>;
  let paymentRepo: Partial<Repository<PaymentIntent>>;
  let reservationRepo: Partial<Repository<InventoryReservation>>;
  let vendorRepo: Partial<Repository<Vendor>>;
  let itemRepo: Partial<Repository<CatalogItem>>;
  let campusRepo: Partial<Repository<Campus>>;
  let pricingService: PricingService;
  let dataSource: Partial<DataSource>;
  let mockEntityManager: Partial<EntityManager>;
  let dispatchService: any;

  beforeEach(() => {
    dispatchService = {
      initiateDispatch: vi.fn().mockResolvedValue({ job: {}, offers: [] }),
      checkCapacity: vi.fn().mockResolvedValue({
        available: true,
        eligibleRunnersCount: 1,
        estimatedPickupMinutes: 10,
      }),
      getAssignedRunnerForOrder: vi.fn().mockResolvedValue(null),
    };
    orderRepo = {
      findOne: vi.fn(),
      find: vi.fn(),
      save: vi.fn().mockImplementation(async (o: any) => o),
      create: vi.fn().mockImplementation((dto: any) => ({ ...dto, id: "order-uuid-1" })),
    };
    lineRepo = {
      create: vi.fn().mockImplementation((dto: any) => dto),
      save: vi.fn().mockImplementation(async (l: any) => l),
    };
    paymentRepo = {
      findOne: vi.fn(),
      create: vi.fn().mockImplementation((dto: any) => dto),
      save: vi.fn().mockImplementation(async (pi: any) => pi),
    };
    reservationRepo = {
      findOne: vi.fn(),
      find: vi.fn().mockResolvedValue([]),
      create: vi.fn().mockImplementation((dto: any) => dto),
      save: vi.fn().mockImplementation(async (r: any) => r),
    };
    vendorRepo = {
      findOne: vi.fn(),
    };
    itemRepo = {
      findOne: vi.fn(),
      find: vi.fn(),
      save: vi.fn().mockImplementation(async (i: any) => i),
    };
    campusRepo = {
      findOne: vi.fn(),
    };
    pricingService = new PricingService();

    mockEntityManager = {
      save: vi.fn().mockImplementation(async (_cls: any, entity?: any) => entity || _cls),
      create: vi.fn().mockImplementation((_cls: any, dto: any) => ({ ...dto, id: "mock-id" })),
      findOne: vi.fn(),
      find: vi.fn().mockResolvedValue([]),
    };

    dataSource = {
      transaction: vi.fn().mockImplementation(async (cb: (em: EntityManager) => Promise<any>) => {
        return cb(mockEntityManager as EntityManager);
      }),
    };

    orderService = new OrderService(
      orderRepo as Repository<Order>,
      lineRepo as Repository<OrderLineSnapshot>,
      paymentRepo as Repository<PaymentIntent>,
      reservationRepo as Repository<InventoryReservation>,
      vendorRepo as Repository<Vendor>,
      itemRepo as Repository<CatalogItem>,
      campusRepo as Repository<Campus>,
      pricingService,
      dataSource as DataSource,
      dispatchService,
    );
  });

  describe("calculateOrderQuote", () => {
    it("blocks pharmacy checkout until compliance approval is enabled", async () => {
      (campusRepo.findOne as any).mockResolvedValue({ id: "campus-1", isActive: true });
      (vendorRepo.findOne as any).mockResolvedValue({ id: "pharmacy-1", category: "PHARMACY", isOpen: true });

      await expect(orderService.calculateOrderQuote("buyer-1", {
        campusId: "campus-1", vendorId: "wellcare", items: [{ name: "Wellness item", quantity: 1 }],
      } as any)).rejects.toThrow(ForbiddenException);
    });
    it("determines EXPRESS checkout mode for eligible Food & Drinks vendor with autoAcceptOrders enabled", async () => {
      (campusRepo.findOne as any).mockResolvedValue({ id: "campus-1", isActive: true });
      (vendorRepo.findOne as any).mockResolvedValue({
        id: "vendor-1",
        category: "FOOD_AND_DRINKS",
        isOpen: true,
        autoAcceptOrders: true,
      });
      (itemRepo.find as any).mockResolvedValue([
        { id: "item-1", name: "Jollof Rice", priceKobo: 250000, isAvailable: true },
      ]);

      const quote = await orderService.calculateOrderQuote("buyer-1", {
        campusId: "campus-1",
        vendorId: "vendor-1",
        serviceType: "FOOD_AND_DRINKS",
        fulfillmentMode: "DELIVERY",
        pickupLatitude: 11.152,
        pickupLongitude: 7.649,
        dropoffLatitude: 11.155,
        dropoffLongitude: 7.647,
        items: [{ catalogItemId: "item-1", quantity: 2 }],
        tipKobo: 20000,
      });

      expect(quote.checkoutMode).toBe("EXPRESS");
      expect(quote.isExpressEligible).toBe(true);
      expect(quote.subtotalKobo).toBe(500000);
      expect(quote.tipKobo).toBe(20000);
      expect(quote.totalKobo).toBeGreaterThan(500000);
      expect(quote.quoteId).toMatch(/^quote_\d+_/);
    });

    it("determines MANUAL checkout mode for Grocery vendor requiring availability confirmation", async () => {
      (campusRepo.findOne as any).mockResolvedValue({ id: "campus-1", isActive: true });
      (vendorRepo.findOne as any).mockResolvedValue({
        id: "vendor-2",
        category: "GROCERIES_AND_SHOPS",
        isOpen: true,
        autoAcceptOrders: false,
      });
      (itemRepo.find as any).mockResolvedValue([
        { id: "item-2", name: "Corn Flakes", priceKobo: 120000, isAvailable: true },
      ]);

      const quote = await orderService.calculateOrderQuote("buyer-1", {
        campusId: "campus-1",
        vendorId: "vendor-2",
        serviceType: "GROCERIES_AND_SHOPS",
        fulfillmentMode: "DELIVERY",
        pickupLatitude: 11.152,
        pickupLongitude: 7.649,
        dropoffLatitude: 11.155,
        dropoffLongitude: 7.647,
        items: [{ catalogItemId: "item-2", quantity: 1 }],
      });

      expect(quote.checkoutMode).toBe("MANUAL");
      expect(quote.isExpressEligible).toBe(false);
      expect(quote.eligibilityReason).toContain("merchant availability confirmation");
    });
  });

  describe("createOrder & Concurrency Control", () => {
    it("creates Express order in AWAITING_PAYMENT status and reserves limited inventory", async () => {
      (campusRepo.findOne as any).mockResolvedValue({ id: "campus-1", isActive: true });
      (vendorRepo.findOne as any).mockResolvedValue({
        id: "vendor-1",
        category: "FOOD_AND_DRINKS",
        isOpen: true,
        autoAcceptOrders: true,
      });
      (itemRepo.find as any).mockResolvedValue([
        { id: "item-1", name: "Jollof Rice Special", priceKobo: 250000, isAvailable: true },
      ]);

      (mockEntityManager.findOne as any).mockResolvedValue({
        id: "item-1",
        name: "Jollof Rice Special",
        stock: 10,
        reservedStock: 2,
      });

      const order = await orderService.createOrder("buyer-1", {
        campusId: "campus-1",
        vendorId: "vendor-1",
        serviceType: "FOOD_AND_DRINKS",
        checkoutMode: CheckoutMode.EXPRESS,
        pickupAddressText: "Kitchen Block, Samaru",
        dropoffAddressText: "Room 14, Suleiman Hall",
        pickupLatitude: 11.152,
        pickupLongitude: 7.649,
        dropoffLatitude: 11.155,
        dropoffLongitude: 7.647,
        items: [{ catalogItemId: "item-1", quantity: 3 }],
      });

      expect(order.checkoutMode).toBe(CheckoutMode.EXPRESS);
      expect(order.status).toBe(OrderStatus.AWAITING_PAYMENT);
      expect(mockEntityManager.save).toHaveBeenCalled();
    });

    it("rejects order creation with 409 Conflict when item stock is insufficient", async () => {
      (campusRepo.findOne as any).mockResolvedValue({ id: "campus-1", isActive: true });
      (vendorRepo.findOne as any).mockResolvedValue({
        id: "vendor-1",
        category: "FOOD_AND_DRINKS",
        isOpen: true,
        autoAcceptOrders: true,
      });
      (itemRepo.find as any).mockResolvedValue([
        { id: "item-1", name: "Jollof Rice Special", priceKobo: 250000, isAvailable: true },
      ]);

      // Only 2 portions remaining (stock: 5, reservedStock: 3)
      (mockEntityManager.findOne as any).mockResolvedValue({
        id: "item-1",
        name: "Jollof Rice Special",
        stock: 5,
        reservedStock: 3,
      });

      // Buyer requests 4 portions -> Conflict
      await expect(
        orderService.createOrder("buyer-1", {
          campusId: "campus-1",
          vendorId: "vendor-1",
          serviceType: "FOOD_AND_DRINKS",
          checkoutMode: CheckoutMode.EXPRESS,
          pickupAddressText: "Kitchen Block, Samaru",
          dropoffAddressText: "Room 14, Suleiman Hall",
          pickupLatitude: 11.152,
          pickupLongitude: 7.649,
          dropoffLatitude: 11.155,
          dropoffLongitude: 7.647,
          items: [{ catalogItemId: "item-1", quantity: 4 }],
        }),
      ).rejects.toThrow(ConflictException);
    });

    it("enforces PICKUP isolation by zeroing delivery fee and runner tip", async () => {
      (campusRepo.findOne as any).mockResolvedValue({ id: "campus-1", isActive: true });
      (vendorRepo.findOne as any).mockResolvedValue({
        id: "vendor-1",
        category: "FOOD_AND_DRINKS",
        isOpen: true,
        autoAcceptOrders: true,
      });
      (itemRepo.find as any).mockResolvedValue([
        { id: "item-1", name: "Jollof Rice", priceKobo: 250000, isAvailable: true },
      ]);

      (mockEntityManager.findOne as any).mockResolvedValue({
        id: "item-1",
        name: "Jollof Rice",
        stock: 20,
        reservedStock: 0,
      });

      const order = await orderService.createOrder("buyer-1", {
        campusId: "campus-1",
        vendorId: "vendor-1",
        serviceType: "FOOD_AND_DRINKS",
        fulfillmentMode: "PICKUP",
        checkoutMode: CheckoutMode.EXPRESS,
        pickupAddressText: "Kitchen Block",
        dropoffAddressText: "Pickup Counter",
        pickupLatitude: 11.152,
        pickupLongitude: 7.649,
        dropoffLatitude: 11.152,
        dropoffLongitude: 7.649,
        tipKobo: 50000, // Client tip should be stripped for pickup
        items: [{ catalogItemId: "item-1", quantity: 1 }],
      });

      expect(order.fulfillmentMode).toBe("PICKUP");
      expect(order.deliveryFeeKobo).toBe(0);
      expect(order.tipKobo).toBe(0);
    });
  });

  describe("Price Revision & Confirmation Workflow", () => {
    it("allows vendor owner to propose price revision and advances order to PRICE_REVISION_REQUESTED", async () => {
      const mockOrder: Partial<Order> = {
        id: "order-1",
        vendorId: "vendor-1",
        buyerId: "buyer-1",
        status: OrderStatus.AWAITING_VENDOR_CONFIRMATION,
        subtotalKobo: 200000,
        deliveryFeeKobo: 50000,
        packagingFeeKobo: 10000,
        serviceFeeKobo: 10000,
        tipKobo: 0,
        totalKobo: 270000,
        vendor: { id: "vendor-1", ownerId: "owner-1" } as any,
      };

      (orderRepo.findOne as any).mockResolvedValue(mockOrder);

      const revised = await orderService.reviseOrderPrice("owner-1", "vendor-1", "order-1", {
        revisedSubtotalKobo: 250000,
        reason: "Extra portion meat substitution",
      });

      expect(revised.status).toBe(OrderStatus.PRICE_REVISION_REQUESTED);
      expect(revised.subtotalKobo).toBe(250000);
      expect(revised.cancelReason).toBe("Extra portion meat substitution");
    });

    it("transitions to AWAITING_PAYMENT when buyer approves price revision", async () => {
      const mockOrder: Partial<Order> = {
        id: "order-1",
        buyerId: "buyer-1",
        status: OrderStatus.PRICE_REVISION_REQUESTED,
        totalKobo: 332500,
      };

      (orderRepo.findOne as any).mockResolvedValue(mockOrder);

      const confirmed = await orderService.confirmPriceRevision("buyer-1", "order-1", {
        approved: true,
      });

      expect(confirmed.status).toBe(OrderStatus.AWAITING_PAYMENT);
    });

    it("transitions to CANCELLED and releases inventory reservations when buyer rejects price revision", async () => {
      const mockOrder: Partial<Order> = {
        id: "order-1",
        buyerId: "buyer-1",
        status: OrderStatus.PRICE_REVISION_REQUESTED,
      };

      (orderRepo.findOne as any).mockResolvedValue(mockOrder);
      (mockEntityManager.find as any).mockResolvedValue([
        { id: "res-1", catalogItemId: "item-1", quantity: 2, status: ReservationStatus.ACTIVE },
      ]);
      (mockEntityManager.findOne as any).mockResolvedValue({
        id: "item-1",
        reservedStock: 2,
      });

      const cancelled = await orderService.confirmPriceRevision("buyer-1", "order-1", {
        approved: false,
        buyerNote: "Price is too high",
      });

      expect(cancelled.status).toBe(OrderStatus.CANCELLED);
      expect(cancelled.cancelReason).toBe("Price is too high");
    });
  });

  describe("simulatePayment", () => {
    it("should block payment simulation in production environment", async () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = "production";

      try {
        await expect(orderService.simulatePayment("order-1")).rejects.toThrow(
          ForbiddenException,
        );
      } finally {
        process.env.NODE_ENV = originalEnv;
      }
    });

    it("should simulate payment in non-production, confirm order and deduct stock", async () => {
      process.env.NODE_ENV = "test";

      const mockOrder: Partial<Order> = {
        id: "order-1",
        status: OrderStatus.AWAITING_PAYMENT,
        checkoutMode: CheckoutMode.EXPRESS,
        orderNumber: "QE-261101-0001",
        totalKobo: 585000,
      };

      (orderRepo.findOne as any).mockResolvedValue(mockOrder);
      (mockEntityManager.findOne as any).mockImplementation((entity: any) => {
        if (entity === PaymentIntent) {
          return { id: "pi-1", orderId: "order-1", status: PaymentStatus.PENDING };
        }
        if (entity === CatalogItem) {
          return { id: "item-1", stock: 10, reservedStock: 2 };
        }
        return null;
      });
      (mockEntityManager.find as any).mockResolvedValue([
        { id: "res-1", catalogItemId: "item-1", quantity: 2, status: ReservationStatus.ACTIVE },
      ]);

      const result = await orderService.simulatePayment("order-1");

      expect(result.order.status).toBe(OrderStatus.CONFIRMED);
      expect(result.paymentIntent.status).toBe(PaymentStatus.PAID);
      expect(result.paymentIntent.simulationMode).toBe(true);
    });
  });

  describe("buyer cancellation and vendor-scoped status updates", () => {
    it("allows an eligible buyer cancellation and releases active reservations", async () => {
      const order = {
        id: "order-1",
        buyerId: "buyer-1",
        status: OrderStatus.AWAITING_PAYMENT,
      } as Order;
      (mockEntityManager.findOne as any).mockResolvedValue(order);
      (mockEntityManager.find as any).mockResolvedValue([]);

      const cancelled = await orderService.cancelOrderByBuyer(
        "buyer-1",
        "order-1",
        "Changed plans",
      );

      expect(cancelled.status).toBe(OrderStatus.CANCELLED);
      expect(cancelled.cancelReason).toBe("Changed plans");
      expect(mockEntityManager.save).toHaveBeenCalledWith(order);
    });

    it("does not mutate an ineligible buyer cancellation", async () => {
      (mockEntityManager.findOne as any).mockResolvedValue({
        id: "order-1",
        buyerId: "buyer-1",
        status: OrderStatus.CONFIRMED,
      });

      await expect(
        orderService.cancelOrderByBuyer("buyer-1", "order-1"),
      ).rejects.toThrow(ConflictException);
      expect(mockEntityManager.save).not.toHaveBeenCalled();
    });

    it("rejects a vendor status change for a different owner", async () => {
      (orderRepo.findOne as any).mockResolvedValue({
        id: "order-1",
        vendorId: "vendor-1",
        status: OrderStatus.CONFIRMED,
        vendor: { ownerId: "owner-1", slug: "vendor-one" },
      });

      await expect(
        orderService.updateVendorOrderStatus(
          "owner-2",
          "vendor-1",
          "order-1",
          OrderStatus.PREPARING,
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(orderRepo.save).not.toHaveBeenCalled();
    });

    it("requires an awaiting vendor confirmation to enter payment required", async () => {
      (orderRepo.findOne as any).mockResolvedValue({
        id: "order-1",
        vendorId: "vendor-1",
        status: OrderStatus.AWAITING_VENDOR_CONFIRMATION,
        vendor: { ownerId: "owner-1", slug: "vendor-one" },
      });

      await expect(
        orderService.updateVendorOrderStatus(
          "owner-1",
          "vendor-1",
          "order-1",
          OrderStatus.AWAITING_PAYMENT,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(orderRepo.save).not.toHaveBeenCalled();
    });
  });

  describe("createOrder runner capacity enforcement", () => {
    it("rejects delivery order with 409 Conflict when runner capacity is unavailable", async () => {
      (campusRepo.findOne as any).mockResolvedValue({ id: "campus-1", isActive: true });
      dispatchService.checkCapacity.mockResolvedValueOnce({
        available: false,
        eligibleRunnersCount: 0,
        estimatedPickupMinutes: 0,
      });

      await expect(
        orderService.createOrder("buyer-1", {
          campusId: "campus-1",
          serviceType: "FOOD_AND_DRINKS",
          fulfillmentMode: "DELIVERY",
          pickupAddressText: "Kitchen",
          dropoffAddressText: "Hall",
          pickupLatitude: 11.152,
          pickupLongitude: 7.649,
          dropoffLatitude: 11.154,
          dropoffLongitude: 7.646,
          items: [{ name: "Rice", quantity: 1, unitPriceKobo: 200000 }],
        }),
      ).rejects.toThrow(
        "No eligible runner capacity is available. Pickup is the only option for this request.",
      );
    });

    it("allows pickup order even when delivery runner capacity is unavailable", async () => {
      (campusRepo.findOne as any).mockResolvedValue({ id: "campus-1", isActive: true });
      (mockEntityManager.findOne as any).mockImplementation((entity: any) => {
        if (entity === PaymentIntent) {
          return { id: "pi-1", orderId: "order-1", status: PaymentStatus.PENDING };
        }
        return null;
      });

      const order = await orderService.createOrder("buyer-1", {
        campusId: "campus-1",
        serviceType: "FOOD_AND_DRINKS",
        fulfillmentMode: "PICKUP",
        pickupAddressText: "Kitchen",
        dropoffAddressText: "Counter",
        pickupLatitude: 11.152,
        pickupLongitude: 7.649,
        dropoffLatitude: 11.152,
        dropoffLongitude: 7.649,
        items: [{ name: "Rice", quantity: 1, unitPriceKobo: 200000 }],
      });

      expect(order.fulfillmentMode).toBe("PICKUP");
      expect(dispatchService.checkCapacity).not.toHaveBeenCalled();
    });
  });
});
