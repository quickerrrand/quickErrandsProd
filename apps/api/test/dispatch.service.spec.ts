import { describe, it, expect, vi, beforeEach } from "vitest";
import { BadRequestException, ConflictException, ForbiddenException, HttpException } from "@nestjs/common";
import { DispatchService } from "../src/modules/dispatch/dispatch.service";
import { FulfillmentJob, JobStatus } from "../src/modules/dispatch/entities/fulfillment-job.entity";
import { DispatchOffer, OfferStatus } from "../src/modules/dispatch/entities/dispatch-offer.entity";
import { RunnerAssignment, AssignmentStatus } from "../src/modules/dispatch/entities/runner-assignment.entity";
import { Order, OrderStatus } from "../src/modules/orders/entities/order.entity";
import { RunnerProfile } from "../src/modules/runners/entities/runner-profile.entity";
import { RunnerPresence } from "../src/modules/runners/entities/runner-presence.entity";
import { Account } from "../src/modules/auth/entities/account.entity";
import { derivePin, hashPin } from "../src/modules/dispatch/handover-pin";

const ORDER_ID = "order-1";

describe("DispatchService", () => {
  let s: any;
  let em: any;
  let runnerService: any;
  let ledger: any;
  let gateway: any;
  let service: DispatchService;

  beforeEach(() => {
    s = {
      order: {
        id: ORDER_ID, buyerId: "buyer-acc", campusId: "c1", status: OrderStatus.READY_FOR_PICKUP, fulfillmentMode: "DELIVERY",
        serviceType: "FOOD_AND_DRINKS", vendorId: null, deliveryFeeKobo: 60000, urgencyFeeKobo: 0, tipKobo: 10000,
        platformDeliveryShareBps: 1500, pickupAddressText: "Main Gate", dropoffAddressText: "Room 14, Hall A",
        pickupLocation: { coordinates: [7.649, 11.152] }, dropoffLocation: { coordinates: [7.647, 11.155] },
      },
      job: null as any,
      offer: null as any,
      runner: { id: "r1", accountId: "runner-acc", status: "APPROVED", isVerified: true, eligibleServices: ["FOOD_AND_DRINKS", "COOKING_GAS"], isGasEligible: false },
      presence: { runnerId: "r1", isOnline: true, location: { coordinates: [7.65, 11.15] } },
      account: { id: "runner-acc", isActive: true },
      activeCount: 0,
      assignment: null as any,
    };
    em = {
      findOne: vi.fn(async (cls: any, _opts: any) => {
        if (cls === Order) return s.order;
        if (cls === FulfillmentJob) return s.job;
        if (cls === DispatchOffer) return s.offer;
        if (cls === RunnerProfile) return s.runner;
        if (cls === RunnerPresence) return s.presence;
        if (cls === Account) return s.account;
        if (cls === RunnerAssignment) return s.assignment;
        return null;
      }),
      find: vi.fn(async () => []),
      count: vi.fn(async (cls: any) => (cls === RunnerAssignment ? s.activeCount : 0)),
      create: vi.fn((_c: any, v: any) => ({ ...v })),
      save: vi.fn(async (cls: any, v: any) => {
        if (cls === FulfillmentJob && !v.id) { v.id = "job-1"; s.job = v; }
        if (cls === DispatchOffer && !v.id) v.id = `offer-${v.runnerId}`;
        if (cls === RunnerAssignment && !v.id) v.id = "asg-1";
        return v;
      }),
      createQueryBuilder: vi.fn(() => ({ update: () => ({ set: () => ({ where: () => ({ execute: vi.fn() }) }) }) })),
    };
    runnerService = { findAvailableRunners: vi.fn().mockResolvedValue([{ id: "r1", presence: s.presence }, { id: "r2" }]) };
    ledger = { recognizeRunnerEarnings: vi.fn() };
    gateway = { broadcastRunnerOffer: vi.fn(), broadcastOrderStatus: vi.fn(), evictFromOrder: vi.fn() };
    const dataSource: any = { manager: em, transaction: vi.fn(async (cb: any) => cb(em)) };
    const assignmentRepo: any = { findOne: vi.fn(async () => ({ id: "asg-1", jobId: "job-1", status: "ACCEPTED" })), find: vi.fn(async () => []) };
    service = new DispatchService({} as any, { find: vi.fn() } as any, assignmentRepo, {} as any, runnerService, dataSource, ledger, gateway);
    vi.spyOn(service as any, "buildRunnerJobViews").mockResolvedValue([{ jobId: "job-1" }]);
  });

  it("creates the job with hashed PINs only and offers a wave of the nearest eligible runners (excluding the buyer)", async () => {
    const result: any = await service.initiateDispatch(ORDER_ID);
    expect(result.pickupPin).toBeUndefined();
    expect(s.job.pickupPinHash).toBe(hashPin(ORDER_ID, derivePin(ORDER_ID, "pickup", s.job.pinNonce)));
    expect(s.job).not.toHaveProperty("pickupPin");
    expect(runnerService.findAvailableRunners).toHaveBeenCalledWith(
      "c1", 11.152, 7.649, 5000, "FOOD_AND_DRINKS", expect.objectContaining({ limit: 3, excludeAccountId: "buyer-acc" }),
    );
    expect(result.offers).toHaveLength(2);
    const payload = gateway.broadcastRunnerOffer.mock.calls[0][1];
    expect(payload).toMatchObject({ pickupLandmark: "Main Gate", estimatedEarningsKobo: 60000 - 9000 + 10000 });
    expect(JSON.stringify(payload)).not.toMatch(/Room 14|buyer|phone/);
  });

  it("refuses to dispatch pickup orders", async () => {
    s.order.fulfillmentMode = "PICKUP";
    await expect(service.initiateDispatch(ORDER_ID)).rejects.toThrow(BadRequestException);
  });

  describe("claimOffer", () => {
    beforeEach(() => {
      s.offer = { id: "offer-1", jobId: "job-1", runnerId: "r1", status: OfferStatus.OFFERED, expiresAt: new Date(Date.now() + 60000) };
      s.job = { id: "job-1", orderId: ORDER_ID, status: JobStatus.SEARCHING_RUNNER };
    });

    it("assigns the runner and moves the order via the DISPATCH transition", async () => {
      await service.claimOffer("r1", "offer-1");
      expect(s.order.status).toBe(OrderStatus.RUNNER_ASSIGNED);
      expect(s.job.status).toBe(JobStatus.RUNNER_ASSIGNED);
      expect(s.offer.status).toBe(OfferStatus.ACCEPTED);
    });

    it("enforces capacity inside the claim transaction", async () => {
      s.activeCount = 2;
      await expect(service.claimOffer("r1", "offer-1")).rejects.toThrow(ConflictException);
    });

    it("rejects self-dealing, offline runners and orders not ready", async () => {
      s.order.buyerId = "runner-acc";
      await expect(service.claimOffer("r1", "offer-1")).rejects.toThrow(/own order/);
      s.order.buyerId = "buyer-acc";
      s.order.status = OrderStatus.READY_FOR_PICKUP; // mocks don't roll back
      s.presence.isOnline = false;
      await expect(service.claimOffer("r1", "offer-1")).rejects.toThrow(/online/);
      s.presence.isOnline = true;
      s.order.status = OrderStatus.CANCELLED;
      await expect(service.claimOffer("r1", "offer-1")).rejects.toThrow(ConflictException);
    });

    it("gas jobs need a current, unexpired gas grant", async () => {
      s.order.serviceType = "COOKING_GAS";
      s.runner.isGasEligible = true;
      s.runner.gasEligibilityExpiresAt = null; // legacy grant
      await expect(service.claimOffer("r1", "offer-1")).rejects.toThrow(ForbiddenException);
      s.order.status = OrderStatus.READY_FOR_PICKUP;
      s.runner.gasEligibilityExpiresAt = new Date(Date.now() - 1000);
      await expect(service.claimOffer("r1", "offer-1")).rejects.toThrow(ForbiddenException);
      s.order.status = OrderStatus.READY_FOR_PICKUP;
      s.runner.gasEligibilityExpiresAt = new Date(Date.now() + 86400000);
      await expect(service.claimOffer("r1", "offer-1")).resolves.toBeDefined();
    });

    it("maps the single-winner unique violation to 409", async () => {
      em.save.mockImplementationOnce(async () => { throw Object.assign(new Error("dup"), { code: "23505" }); });
      await expect(service.claimOffer("r1", "offer-1")).rejects.toThrow(/already claimed/);
    });
  });

  describe("PIN verification", () => {
    const nonce = "abc123";
    beforeEach(() => {
      s.order.status = OrderStatus.IN_TRANSIT;
      s.job = {
        id: "job-1", orderId: ORDER_ID, status: JobStatus.PICKED_UP, pinNonce: nonce, pinAttempts: 0,
        deliveryPinHash: hashPin(ORDER_ID, derivePin(ORDER_ID, "delivery", nonce)),
      };
      s.assignment = { id: "asg-1", jobId: "job-1", runnerId: "r1", status: AssignmentStatus.ACCEPTED };
    });

    it("delivers and recognizes runner earnings in the same transaction", async () => {
      await service.verifyDeliveryPin("r1", "job-1", derivePin(ORDER_ID, "delivery", nonce));
      expect(s.order.status).toBe(OrderStatus.DELIVERED);
      expect(s.assignment.status).toBe(AssignmentStatus.COMPLETED);
      expect(ledger.recognizeRunnerEarnings).toHaveBeenCalledWith(em, ORDER_ID, "r1");
    });

    it("locks after 5 wrong attempts, persists attempts and flags support; no 1234 fallback", async () => {
      const wrong = derivePin(ORDER_ID, "delivery", nonce) === "1234" ? "4321" : "1234";
      for (let i = 0; i < 4; i++) {
        await expect(service.verifyDeliveryPin("r1", "job-1", wrong)).rejects.toThrow(BadRequestException);
      }
      await expect(service.verifyDeliveryPin("r1", "job-1", wrong)).rejects.toThrow(HttpException);
      expect(s.job.pinAttempts).toBe(5);
      expect(s.job.needsSupport).toBe(true);
      await expect(service.verifyDeliveryPin("r1", "job-1", derivePin(ORDER_ID, "delivery", nonce))).rejects.toThrow(/locked/);
      expect(s.order.status).toBe(OrderStatus.IN_TRANSIT);
    });

    it("runner cannot self-confirm pickup on vendor orders", async () => {
      s.order.vendorId = "v1";
      s.order.status = OrderStatus.RUNNER_ASSIGNED;
      s.job.status = JobStatus.RUNNER_ASSIGNED;
      await expect(service.verifyPickupPin("r1", "job-1", "0000")).rejects.toThrow(/vendor confirms/);
    });
  });

  it("listOffersForRunner is a pure read that exposes no buyer data", async () => {
    const offerRepo: any = {
      find: vi.fn(async () => [{ id: "o1", jobId: "job-1", expiresAt: new Date(Date.now() + 1000), job: { order: s.order } }]),
    };
    const svc = new DispatchService({} as any, offerRepo, {} as any, {} as any, runnerService, { manager: em } as any, ledger, gateway);
    const views = await svc.listOffersForRunner("r1");
    expect(em.save).not.toHaveBeenCalled();
    expect(Object.keys(views[0]).sort()).toEqual(
      ["currency", "distanceMeters", "estimatedEarningsKobo", "expiresAt", "jobId", "offerId", "pickupDistanceMeters", "pickupLandmark", "serviceType", "tripDistanceMeters"],
    );
  });

  it("cancellation closes the job, expires offers and releases the runner", async () => {
    s.job = { id: "job-1", orderId: ORDER_ID, status: JobStatus.RUNNER_ASSIGNED };
    const active = { id: "asg-1", runnerId: "r1", status: AssignmentStatus.ACCEPTED };
    em.find.mockResolvedValueOnce([active]);
    await service.closeJobForOrder(em, ORDER_ID);
    expect(s.job.status).toBe(JobStatus.FAILED);
    expect(active.status).toBe(AssignmentStatus.UNASSIGNED);
    expect(gateway.evictFromOrder).toHaveBeenCalledWith(ORDER_ID, "runner-acc");
  });

  it("declining the last open offer sends the next wave", async () => {
    s.offer = { id: "offer-1", jobId: "job-1", runnerId: "r1", status: OfferStatus.OFFERED };
    const next = vi.spyOn(service, "dispatchNextWave").mockResolvedValue([]);
    await service.declineOffer("r1", "offer-1");
    expect(s.offer.status).toBe(OfferStatus.REJECTED);
    expect(next).toHaveBeenCalledWith("job-1");
  });
});
