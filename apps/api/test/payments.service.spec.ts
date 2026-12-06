import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { Repository, DataSource } from "typeorm";
import { PaymentsService } from "../src/modules/payments/payments.service";
import { PaystackService } from "../src/modules/payments/paystack.service";
import { Order, OrderStatus, CheckoutMode } from "../src/modules/orders/entities/order.entity";
import { PaymentIntent, PaymentStatus } from "../src/modules/orders/entities/payment-intent.entity";
import { Account } from "../src/modules/auth/entities/account.entity";
import {
  InventoryReservation,
  ReservationStatus,
} from "../src/modules/orders/entities/inventory-reservation.entity";
import { CatalogItem } from "../src/modules/catalog/entities/catalog-item.entity";
import { LedgerService } from "../src/modules/ledger/ledger.service";
import { DispatchService } from "../src/modules/dispatch/dispatch.service";

describe("PaymentsService", () => {
  let service: PaymentsService;
  let orderRepo: Partial<Repository<Order>>;
  let paymentRepo: Partial<Repository<PaymentIntent>>;
  let accountRepo: Partial<Repository<Account>>;
  let reservationRepo: Partial<Repository<InventoryReservation>>;
  let catalogRepo: Partial<Repository<CatalogItem>>;
  let paystackService: Partial<PaystackService>;
  let ledgerService: Partial<LedgerService>;
  let dispatchService: Partial<DispatchService>;
  let dataSource: Partial<DataSource>;

  const mockBuyerId = "buyer-uuid-111";
  const mockOrderId = "order-uuid-222";

  const sampleOrder: Partial<Order> = {
    id: mockOrderId,
    orderNumber: "QE-261101-1001",
    buyerId: mockBuyerId,
    status: OrderStatus.AWAITING_PAYMENT,
    checkoutMode: CheckoutMode.MANUAL,
    totalKobo: 350000,
    subtotalKobo: 250000,
    deliveryFeeKobo: 70000,
    serviceFeeKobo: 25000,
    packagingFeeKobo: 5000,
    tipKobo: 0,
    currency: "NGN",
    vendorId: "vendor-uuid-333",
    fulfillmentMode: "DELIVERY",
  };

  const sampleBuyer: Partial<Account> = {
    id: mockBuyerId,
    email: "student@abu.edu.ng",
    fullName: "Amina Yusuf",
  };

  beforeEach(() => {
    orderRepo = {
      findOne: vi.fn().mockResolvedValue({ ...sampleOrder }),
      save: vi.fn().mockImplementation(async (entity) => entity),
    };

    paymentRepo = {
      findOne: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockImplementation((dto) => ({ ...dto, id: "pi-uuid" })),
      save: vi.fn().mockImplementation(async (entity) => entity),
    };

    accountRepo = {
      findOne: vi.fn().mockResolvedValue({ ...sampleBuyer }),
    };

    reservationRepo = {
      find: vi.fn().mockResolvedValue([]),
      save: vi.fn().mockImplementation(async (entity) => entity),
    };

    catalogRepo = {
      findOne: vi.fn().mockResolvedValue(null),
      save: vi.fn().mockImplementation(async (entity) => entity),
    };

    paystackService = {
      initializeTransaction: vi.fn().mockResolvedValue({
        authorizationUrl: "https://checkout.paystack.com/auth-123",
        accessCode: "access-123",
        reference: "QE-261101-1001-9999",
      }),
      verifyTransaction: vi.fn().mockResolvedValue({
        status: "success",
        amountKobo: 350000,
        currency: "NGN",
        reference: "QE-261101-1001-9999",
        metadata: { orderId: mockOrderId },
      }),
      verifyWebhookSignature: vi.fn().mockReturnValue(true),
    };

    ledgerService = {
      recordOrderPayment: vi.fn().mockResolvedValue({ id: "journal-tx-1" } as any),
    };

    dispatchService = {
      initiateDispatch: vi.fn().mockResolvedValue({ id: "dispatch-job-1" } as any),
    };

    dataSource = {
      transaction: vi.fn().mockImplementation(async (callback) => {
        const mockEm = {
          findOne: vi.fn().mockImplementation((entityClass, query) => {
            if (entityClass === PaymentIntent) return null;
            if (entityClass === CatalogItem) return null;
            return null;
          }),
          create: vi.fn().mockImplementation((entityClass, dto) => dto),
          save: vi.fn().mockImplementation(async (entityClassOrEntity, maybeEntity) => {
            return maybeEntity || entityClassOrEntity;
          }),
          find: vi.fn().mockResolvedValue([]),
        };
        return callback(mockEm as any);
      }),
    };

    service = new PaymentsService(
      orderRepo as Repository<Order>,
      paymentRepo as Repository<PaymentIntent>,
      accountRepo as Repository<Account>,
      reservationRepo as Repository<InventoryReservation>,
      catalogRepo as Repository<CatalogItem>,
      paystackService as PaystackService,
      ledgerService as LedgerService,
      dispatchService as DispatchService,
      dataSource as DataSource,
    );
  });

  describe("initializeOrderPayment", () => {
    it("successfully creates payment intent and initializes transaction with Paystack", async () => {
      const result = await service.initializeOrderPayment(mockBuyerId, mockOrderId, {
        callbackUrl: "http://localhost:3000/orders/detail",
      });

      expect(result.authorizationUrl).toBe("https://checkout.paystack.com/auth-123");
      expect(result.amountKobo).toBe(350000);
      expect(result.currency).toBe("NGN");
      expect(paymentRepo.save).toHaveBeenCalled();
      expect(paystackService.initializeTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          email: "student@abu.edu.ng",
          amountKobo: 350000,
        }),
      );
    });

    it("throws ForbiddenException when actor is not the order buyer", async () => {
      await expect(
        service.initializeOrderPayment("wrong-actor-id", mockOrderId, {}),
      ).rejects.toThrow(ForbiddenException);
    });

    it("throws ConflictException when order is already paid", async () => {
      vi.mocked(orderRepo.findOne!).mockResolvedValue({
        ...sampleOrder,
        status: OrderStatus.CONFIRMED,
      } as Order);

      await expect(
        service.initializeOrderPayment(mockBuyerId, mockOrderId, {}),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe("settleOrderPayment", () => {
    it("atomically confirms order and posts balanced ledger entries on valid payment", async () => {
      const result = await service.settleOrderPayment("QE-261101-1001-9999");

      expect(result.alreadySettled).toBe(false);
      expect(result.order.status).toBe(OrderStatus.CONFIRMED);
      expect(ledgerService.recordOrderPayment).toHaveBeenCalledWith(
        expect.objectContaining({
          orderId: mockOrderId,
          totalKobo: 350000,
          vendorId: "vendor-uuid-333",
        }),
      );
    });

    it("is idempotent: returns alreadySettled=true when payment was previously confirmed", async () => {
      vi.mocked(orderRepo.findOne!).mockResolvedValue({
        ...sampleOrder,
        status: OrderStatus.CONFIRMED,
        paymentIntent: {
          id: "pi-1",
          status: PaymentStatus.PAID,
          providerReference: "QE-261101-1001-9999",
        } as PaymentIntent,
      } as Order);

      const result = await service.settleOrderPayment("QE-261101-1001-9999");

      expect(result.alreadySettled).toBe(true);
      expect(ledgerService.recordOrderPayment).not.toHaveBeenCalled();
    });

    it("throws BadRequestException when amount paid does not match order total", async () => {
      vi.mocked(paystackService.verifyTransaction!).mockResolvedValue({
        status: "success",
        amountKobo: 100000, // 1,000 NGN instead of 3,500 NGN
        currency: "NGN",
        reference: "QE-261101-1001-9999",
      });

      await expect(service.settleOrderPayment("QE-261101-1001-9999")).rejects.toThrow(
        BadRequestException,
      );
      expect(ledgerService.recordOrderPayment).not.toHaveBeenCalled();
    });
  });

  describe("handleWebhook", () => {
    it("rejects webhook with invalid signature with BadRequestException", async () => {
      vi.mocked(paystackService.verifyWebhookSignature!).mockReturnValue(false);

      await expect(
        service.handleWebhook("raw-body", "invalid-sig", { event: "charge.success" }),
      ).rejects.toThrow(BadRequestException);
    });

    it("settles payment on verified charge.success webhook event", async () => {
      vi.mocked(paystackService.verifyWebhookSignature!).mockReturnValue(true);

      const payload = {
        event: "charge.success",
        data: {
          reference: "QE-261101-1001-9999",
          amount: 350000,
          currency: "NGN",
          paid_at: "2026-11-23T15:45:00.000Z",
          metadata: { orderId: mockOrderId },
        },
      };

      const result = await service.handleWebhook("raw-body", "valid-sig", payload);
      expect(result.received).toBe(true);
      expect(ledgerService.recordOrderPayment).toHaveBeenCalled();
    });
  });
});
