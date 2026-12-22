import { describe, it, expect, vi, beforeEach } from "vitest";
import { ConflictException, NotFoundException, BadRequestException, ForbiddenException } from "@nestjs/common";
import { Repository, DataSource, EntityManager } from "typeorm";
import { DispatchService } from "../src/modules/dispatch/dispatch.service";
import { FulfillmentJob, JobStatus } from "../src/modules/dispatch/entities/fulfillment-job.entity";
import { DispatchOffer, OfferStatus } from "../src/modules/dispatch/entities/dispatch-offer.entity";
import { RunnerAssignment, AssignmentStatus } from "../src/modules/dispatch/entities/runner-assignment.entity";
import { Order, OrderStatus } from "../src/modules/orders/entities/order.entity";
import { RunnerService } from "../src/modules/runners/runner.service";

describe("DispatchService (Atomic Matching & PIN Verification)", () => {
  let dispatchService: DispatchService;
  let jobRepo: Partial<Repository<FulfillmentJob>>;
  let offerRepo: Partial<Repository<DispatchOffer>>;
  let assignmentRepo: Partial<Repository<RunnerAssignment>>;
  let orderRepo: Partial<Repository<Order>>;
  let runnerService: Partial<RunnerService>;
  let dataSource: Partial<DataSource>;
  let transactionManager: Partial<EntityManager>;

  beforeEach(() => {
    jobRepo = {
      findOne: vi.fn(),
      save: vi.fn(),
      create: vi.fn(),
    };
    offerRepo = {
      findOne: vi.fn(),
      find: vi.fn(),
      save: vi.fn(),
      create: vi.fn(),
    };
    assignmentRepo = {
      findOne: vi.fn(),
      save: vi.fn(),
      create: vi.fn(),
      count: vi.fn().mockResolvedValue(0),
    };
    orderRepo = {
      findOne: vi.fn(),
      save: vi.fn(),
    };
    runnerService = {
      findAvailableRunners: vi.fn(),
    };

    transactionManager = {
      save: vi.fn().mockImplementation(async (...args: any[]) => args[args.length - 1]),
      create: vi.fn().mockImplementation((cls: any, dto: any) => ({ ...dto, id: "assignment-uuid" })),
      findOne: vi.fn(),
      find: vi.fn().mockResolvedValue([]),
    };

    dataSource = {
      transaction: vi.fn().mockImplementation(async (cb: (em: EntityManager) => Promise<any>) => {
        return cb(transactionManager as EntityManager);
      }),
    };

    dispatchService = new DispatchService(
      jobRepo as Repository<FulfillmentJob>,
      offerRepo as Repository<DispatchOffer>,
      assignmentRepo as Repository<RunnerAssignment>,
      orderRepo as Repository<Order>,
      runnerService as RunnerService,
      dataSource as DataSource,
    );
  });

  it("should initiate dispatch and dispatch offers to eligible runners within radius", async () => {
    const mockOrder: Partial<Order> = {
      id: "order-1",
      campusId: "campus-1",
      serviceType: "FOOD_AND_DRINKS",
      status: OrderStatus.READY_FOR_PICKUP,
      pickupLocation: { coordinates: [7.649, 11.152] },
    };
    (transactionManager.findOne as any)
      .mockResolvedValueOnce(mockOrder)
      .mockResolvedValueOnce(null);
    (transactionManager.create as any).mockImplementation((cls: any, dto: any) => ({ ...dto, id: "job-1" }));

    (runnerService.findAvailableRunners as any).mockResolvedValue([
      { id: "runner-1", isGasEligible: false },
      { id: "runner-2", isGasEligible: false },
    ]);
    (offerRepo.create as any).mockImplementation((dto: any) => ({ ...dto, id: "offer-id" }));
    (offerRepo.save as any).mockImplementation(async (o: any) => o);

    const result = await dispatchService.initiateDispatch("order-1");

    expect(result.job).toHaveProperty("id", "job-1");
    expect(result.offers.length).toBe(2);
    expect(result.pickupPin).toMatch(/^\d{4}$/);
    expect(result.deliveryPin).toMatch(/^\d{4}$/);
    expect(runnerService.findAvailableRunners).toHaveBeenCalledWith(
      "campus-1",
      11.152,
      7.649,
      5000,
      "FOOD_AND_DRINKS",
    );
  });

  it("should strictly reject runner dispatch initiation for PICKUP orders", async () => {
    const mockOrder: Partial<Order> = {
      id: "order-pickup-1",
      campusId: "campus-1",
      fulfillmentMode: "PICKUP",
      serviceType: "FOOD_AND_DRINKS",
      status: OrderStatus.READY_FOR_PICKUP,
    };
    (transactionManager.findOne as any).mockResolvedValue(mockOrder);

    await expect(
      dispatchService.initiateDispatch("order-pickup-1"),
    ).rejects.toThrow(BadRequestException);
  });

  it("should enforce atomic single-winner claim and reject race condition with ConflictException", async () => {
    // Mock Postgres unique constraint violation error (code 23505)
    (dataSource.transaction as any).mockRejectedValue({
      code: "23505",
      detail: "Key (job_id)=(job-1) already exists in unique index idx_runner_assignment_single_winner",
    });

    await expect(
      dispatchService.claimOffer("runner-2", "offer-2"),
    ).rejects.toThrow(ConflictException);
  });

  it("rejects a gas offer when specialist eligibility was revoked after it was sent", async () => {
    const offer = { id: "offer-1", jobId: "job-1", runnerId: "runner-1", status: OfferStatus.OFFERED, expiresAt: new Date(Date.now() + 60_000) };
    const job = { id: "job-1", status: JobStatus.SEARCHING_RUNNER, requiresGasCapability: true };
    (transactionManager.findOne as any)
      .mockResolvedValueOnce(offer)
      .mockResolvedValueOnce(job)
      .mockResolvedValueOnce({ id: "runner-1", status: "APPROVED", isVerified: true, isGasEligible: false });

    await expect(dispatchService.claimOffer("runner-1", "offer-1")).rejects.toThrow(ForbiddenException);
  });

  it("should verify delivery PIN and transition order and job to DELIVERED", async () => {
    const rawDeliveryPin = "4821";
    const pinHash = dispatchService.hashPin("order-1", rawDeliveryPin);

    const mockJob: Partial<FulfillmentJob> = {
      id: "job-1",
      orderId: "order-1",
      status: JobStatus.PICKED_UP,
      deliveryPinHash: pinHash,
    };
    const mockAssignment: Partial<RunnerAssignment> = {
      id: "assignment-1",
      jobId: "job-1",
      runnerId: "runner-1",
      status: AssignmentStatus.ACCEPTED,
    };
    const mockOrder: Partial<Order> = {
      id: "order-1",
      status: OrderStatus.IN_TRANSIT,
    };

    (transactionManager.findOne as any)
      .mockResolvedValueOnce(mockJob)
      .mockResolvedValueOnce(mockAssignment)
      .mockResolvedValueOnce(mockOrder);

    const result = await dispatchService.verifyDeliveryPin("runner-1", "job-1", rawDeliveryPin);

    expect(result.success).toBe(true);
    expect(mockJob.status).toBe(JobStatus.DELIVERED);
    expect(mockOrder.status).toBe(OrderStatus.DELIVERED);
  });

  it("should reject incorrect delivery PIN with BadRequestException", async () => {
    const correctPin = "4821";
    const pinHash = dispatchService.hashPin("order-1", correctPin);

    const mockJob: Partial<FulfillmentJob> = {
      id: "job-1",
      orderId: "order-1",
      status: JobStatus.PICKED_UP,
      deliveryPinHash: pinHash,
    };
    const mockAssignment: Partial<RunnerAssignment> = {
      id: "assignment-1",
      jobId: "job-1",
      runnerId: "runner-1",
      status: AssignmentStatus.ACCEPTED,
    };

    (transactionManager.findOne as any)
      .mockResolvedValueOnce(mockJob)
      .mockResolvedValueOnce(mockAssignment);

    await expect(
      dispatchService.verifyDeliveryPin("runner-1", "job-1", "0000"),
    ).rejects.toThrow(BadRequestException);
  });

  it("returns the existing active job and its original PINs without creating offers again", async () => {
    const activeJob: Partial<FulfillmentJob> = {
      id: "job-1", orderId: "order-1", status: JobStatus.SEARCHING_RUNNER,
      pickupPin: "1111", deliveryPin: "2222",
    };
    (transactionManager.findOne as any)
      .mockResolvedValueOnce({ id: "order-1", status: OrderStatus.RUNNER_ASSIGNED })
      .mockResolvedValueOnce(activeJob);
    (transactionManager.find as any).mockResolvedValue([{ id: "offer-1", jobId: "job-1" }]);

    const result = await dispatchService.initiateDispatch("order-1");

    expect(result.job).toBe(activeJob);
    expect(result.offers).toHaveLength(1);
    expect(result.pickupPin).toBe("1111");
    expect(runnerService.findAvailableRunners).not.toHaveBeenCalled();
  });

  it("does not allow delivery verification before pickup", async () => {
    (transactionManager.findOne as any)
      .mockResolvedValueOnce({ id: "job-1", orderId: "order-1", status: JobStatus.RUNNER_ASSIGNED })
      .mockResolvedValueOnce({ id: "assignment-1", status: AssignmentStatus.ACCEPTED });

    await expect(dispatchService.verifyDeliveryPin("runner-1", "job-1", "1234"))
      .rejects.toThrow(ConflictException);
  });

  it("only exposes the delivery PIN to the owning buyer", async () => {
    const job: any = {
      id: "job-1", orderId: "order-1", pickupPin: "1111", deliveryPin: "2222",
      pickupPinHash: "pickup-hash", deliveryPinHash: "delivery-hash",
      order: { buyerId: "buyer-1", vendor: { ownerId: "vendor-1" } }, assignments: [],
    };
    (jobRepo.findOne as any).mockResolvedValue(job);

    const result = await dispatchService.getJobForActor("order-1", { id: "buyer-1", roles: ["BUYER"] });

    expect(result.deliveryPin).toBe("2222");
    expect(result.pickupPin).toBeUndefined();
    expect(result.pickupPinHash).toBeUndefined();
    expect(result.deliveryPinHash).toBeUndefined();
    await expect(dispatchService.getJobForActor("order-1", { id: "stranger", roles: ["BUYER"] }))
      .rejects.toThrow(ForbiddenException);
  });

  it("allows a completed runner to view the job but not its PINs", async () => {
    (jobRepo.findOne as any).mockResolvedValue({
      id: "job-1", orderId: "order-1", status: JobStatus.DELIVERED,
      pickupPin: "1111", deliveryPin: "2222", pickupPinHash: "pickup-hash", deliveryPinHash: "delivery-hash",
      order: { buyerId: "buyer-1", vendor: { ownerId: "vendor-1" } },
      assignments: [{ status: AssignmentStatus.COMPLETED, runner: { accountId: "runner-account-1" } }],
    });

    const result = await dispatchService.getJobForActor("order-1", { id: "runner-account-1", roles: ["RUNNER"] });

    expect(result.id).toBe("job-1");
    expect(result.pickupPin).toBeUndefined();
    expect(result.deliveryPin).toBeUndefined();
    expect(result.pickupPinHash).toBeUndefined();
    expect(result.deliveryPinHash).toBeUndefined();
  });

  it("redacts PINs and hashes from runner offers before assignment", async () => {
    (runnerService as any).getProfileById = vi.fn().mockResolvedValue({ presence: { isOnline: false } });
    (offerRepo.find as any).mockResolvedValue([{
      id: "offer-1", expiresAt: new Date(Date.now() + 60_000),
      job: { id: "job-1", pickupPin: "1111", deliveryPin: "2222", pickupPinHash: "pickup-hash", deliveryPinHash: "delivery-hash" },
    }]);

    const [offer] = await dispatchService.listOffersForRunner("runner-1");

    expect(offer.job.pickupPin).toBeUndefined();
    expect(offer.job.deliveryPin).toBeUndefined();
    expect(offer.job.pickupPinHash).toBeUndefined();
    expect(offer.job.deliveryPinHash).toBeUndefined();
  });

  describe("checkCapacity", () => {
    it("returns available: false when no runners are online within radius", async () => {
      (runnerService.findAvailableRunners as any).mockResolvedValue([]);

      const result = await dispatchService.checkCapacity("campus-1", 11.152, 7.649);

      expect(result.available).toBe(false);
      expect(result.eligibleRunnersCount).toBe(0);
      expect(result.estimatedPickupMinutes).toBe(0);
    });

    it("returns available: true when active runners have capacity", async () => {
      (runnerService.findAvailableRunners as any).mockResolvedValue([
        { id: "runner-1", isGasEligible: false },
        { id: "runner-2", isGasEligible: false },
      ]);
      (assignmentRepo.count as any).mockResolvedValue(0);

      const result = await dispatchService.checkCapacity("campus-1", 11.152, 7.649);

      expect(result.available).toBe(true);
      expect(result.eligibleRunnersCount).toBe(2);
      expect(result.estimatedPickupMinutes).toBe(10);
    });

    it("returns available: false when all candidate runners are at max capacity", async () => {
      (runnerService.findAvailableRunners as any).mockResolvedValue([
        { id: "runner-1", isGasEligible: false },
      ]);
      // Runner already has 2 active assignments
      (assignmentRepo.count as any).mockResolvedValue(2);

      const result = await dispatchService.checkCapacity("campus-1", 11.152, 7.649);

      expect(result.available).toBe(false);
      expect(result.eligibleRunnersCount).toBe(0);
    });
  });
});
