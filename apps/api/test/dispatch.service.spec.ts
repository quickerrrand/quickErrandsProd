import { describe, it, expect, vi, beforeEach } from "vitest";
import { ConflictException, NotFoundException, BadRequestException } from "@nestjs/common";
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

    const mockEntityManager: Partial<EntityManager> = {
      save: vi.fn().mockImplementation(async (e: any) => e),
      create: vi.fn().mockImplementation((cls: any, dto: any) => ({ ...dto, id: "assignment-uuid" })),
      findOne: vi.fn(),
    };

    dataSource = {
      transaction: vi.fn().mockImplementation(async (cb: (em: EntityManager) => Promise<any>) => {
        return cb(mockEntityManager as EntityManager);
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
      status: OrderStatus.CONFIRMED,
      pickupLocation: { coordinates: [7.649, 11.152] },
    };
    (orderRepo.findOne as any).mockResolvedValue(mockOrder);
    (jobRepo.findOne as any).mockResolvedValue(null);
    (jobRepo.create as any).mockImplementation((dto: any) => ({ ...dto, id: "job-1" }));
    (jobRepo.save as any).mockImplementation(async (j: any) => j);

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
      status: OrderStatus.CONFIRMED,
    };
    (orderRepo.findOne as any).mockResolvedValue(mockOrder);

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

  it("should verify delivery PIN and transition order and job to DELIVERED", async () => {
    const rawDeliveryPin = "4821";
    const pinHash = dispatchService.hashPin("order-1", rawDeliveryPin);

    const mockJob: Partial<FulfillmentJob> = {
      id: "job-1",
      orderId: "order-1",
      status: JobStatus.ARRIVED_AT_DROPOFF,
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

    (jobRepo.findOne as any).mockResolvedValue(mockJob);
    (assignmentRepo.findOne as any).mockResolvedValue(mockAssignment);
    (orderRepo.findOne as any).mockResolvedValue(mockOrder);
    (jobRepo.save as any).mockImplementation(async (j: any) => j);
    (assignmentRepo.save as any).mockImplementation(async (a: any) => a);
    (orderRepo.save as any).mockImplementation(async (o: any) => o);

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
      status: JobStatus.ARRIVED_AT_DROPOFF,
      deliveryPinHash: pinHash,
    };
    const mockAssignment: Partial<RunnerAssignment> = {
      id: "assignment-1",
      jobId: "job-1",
      runnerId: "runner-1",
      status: AssignmentStatus.ACCEPTED,
    };

    (jobRepo.findOne as any).mockResolvedValue(mockJob);
    (assignmentRepo.findOne as any).mockResolvedValue(mockAssignment);

    await expect(
      dispatchService.verifyDeliveryPin("runner-1", "job-1", "0000"),
    ).rejects.toThrow(BadRequestException);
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
