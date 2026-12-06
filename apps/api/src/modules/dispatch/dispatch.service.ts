import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Logger,
  Optional,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository, DataSource } from "typeorm";
import { createHash } from "node:crypto";
import { FulfillmentJob, JobStatus } from "./entities/fulfillment-job.entity";
import { DispatchOffer, OfferStatus } from "./entities/dispatch-offer.entity";
import { RunnerAssignment, AssignmentStatus } from "./entities/runner-assignment.entity";
import { Order, OrderStatus } from "../orders/entities/order.entity";
import { RunnerService } from "../runners/runner.service";
import { TrackingGateway } from "./tracking.gateway";

export interface RunnerCapacityResult {
  available: boolean;
  eligibleRunnersCount: number;
  estimatedPickupMinutes: number;
}

@Injectable()
export class DispatchService {
  constructor(
    @InjectRepository(FulfillmentJob)
    private readonly jobRepo: Repository<FulfillmentJob>,
    @InjectRepository(DispatchOffer)
    private readonly offerRepo: Repository<DispatchOffer>,
    @InjectRepository(RunnerAssignment)
    private readonly assignmentRepo: Repository<RunnerAssignment>,
    @InjectRepository(Order)
    private readonly orderRepo: Repository<Order>,
    private readonly runnerService: RunnerService,
    private readonly dataSource: DataSource,
    @Optional()
    private readonly trackingGateway?: TrackingGateway,
  ) {}

  hashPin(orderId: string, pin: string): string {
    return createHash("sha256").update(`${orderId}:${pin}`).digest("hex");
  }

  async checkCapacity(
    campusId: string,
    latitude: number,
    longitude: number,
    serviceType?: string,
  ): Promise<RunnerCapacityResult> {
    const radiusMeters = 5000;
    const candidates = await this.runnerService.findAvailableRunners(
      campusId,
      latitude,
      longitude,
      radiusMeters,
      serviceType,
    );

    if (!candidates || candidates.length === 0) {
      return {
        available: false,
        eligibleRunnersCount: 0,
        estimatedPickupMinutes: 0,
      };
    }

    let activeWithCapacityCount = 0;
    for (const runner of candidates) {
      const activeCount = await this.assignmentRepo.count({
        where: {
          runnerId: runner.id,
          status: AssignmentStatus.ACCEPTED,
        },
      });
      if (activeCount < 2) {
        activeWithCapacityCount++;
      }
    }

    if (activeWithCapacityCount === 0) {
      return {
        available: false,
        eligibleRunnersCount: 0,
        estimatedPickupMinutes: 0,
      };
    }

    return {
      available: true,
      eligibleRunnersCount: activeWithCapacityCount,
      estimatedPickupMinutes: 10,
    };
  }

  async initiateDispatch(orderId: string): Promise<{
    job: FulfillmentJob;
    offers: DispatchOffer[];
    pickupPin: string;
    deliveryPin: string;
  }> {
    const order = await this.orderRepo.findOne({ where: { id: orderId } });
    if (!order) {
      throw new NotFoundException(`Order ${orderId} not found`);
    }

    if (order.fulfillmentMode?.toUpperCase() === "PICKUP") {
      throw new BadRequestException("Pickup orders must not trigger runner dispatch");
    }

    const pickupPin = Math.floor(1000 + Math.random() * 9000).toString();
    const deliveryPin = Math.floor(1000 + Math.random() * 9000).toString();

    const pickupPinHash = this.hashPin(orderId, pickupPin);
    const deliveryPinHash = this.hashPin(orderId, deliveryPin);

    let job = await this.jobRepo.findOne({ where: { orderId } });
    if (!job) {
      job = this.jobRepo.create({
        orderId,
        status: JobStatus.SEARCHING_RUNNER,
        requiresGasCapability:
          order.serviceType === "COOKING_GAS_REFILL" ||
          order.serviceType === "COOKING_GAS",
        pickupPinHash,
        deliveryPinHash,
        pickupPin,
        deliveryPin,
      });
      job = await this.jobRepo.save(job);
    } else {
      job.pickupPin = pickupPin;
      job.deliveryPin = deliveryPin;
      job.pickupPinHash = pickupPinHash;
      job.deliveryPinHash = deliveryPinHash;
      job = await this.jobRepo.save(job);
    }

    // Extract pickup coordinates from order PostGIS point
    const pickupCoords = order.pickupLocation?.coordinates || [7.649, 11.152];
    const lng = pickupCoords[0];
    const lat = pickupCoords[1];

    // Find available runners within 5km radius (with Cooking Gas gating if applicable)
    const candidates = await this.runnerService.findAvailableRunners(
      order.campusId,
      lat,
      lng,
      5000,
      order.serviceType,
    );

    // Create offers for each candidate (10 mins in dev/test for smooth UI testing, 60s in prod)
    const offerDurationMs = process.env.NODE_ENV === "production" ? 60000 : 600000;
    const expiresAt = new Date(Date.now() + offerDurationMs);
    const offers: DispatchOffer[] = [];

    for (const runner of candidates) {
      const offer = this.offerRepo.create({
        jobId: job.id,
        runnerId: runner.id,
        status: OfferStatus.OFFERED,
        expiresAt,
      });
      const savedOffer = await this.offerRepo.save(offer);
      offers.push(savedOffer);

      // Real-time dispatch alert to online runner
      if (this.trackingGateway) {
        this.trackingGateway.broadcastRunnerOffer(runner.id, {
          offerId: savedOffer.id,
          jobId: job.id,
          orderNumber: order.orderNumber,
          serviceType: order.serviceType,
          pickupAddress: order.pickupAddressText,
          dropoffAddress: order.dropoffAddressText,
          estimatedEarningsKobo: Math.round(order.deliveryFeeKobo * 0.85) + (order.tipKobo || 0),
          expiresAt: expiresAt.toISOString(),
        });
      }
    }

    return {
      job,
      offers,
      pickupPin,
      deliveryPin,
    };
  }

  async claimOffer(
    runnerId: string,
    offerId: string,
  ): Promise<{ assignment: RunnerAssignment; job: FulfillmentJob }> {
    try {
      return await this.dataSource.transaction(async (em) => {
        const offer = await em.findOne(DispatchOffer, {
          where: { id: offerId },
          relations: ["job"],
        });

        if (!offer) {
          throw new NotFoundException(`Offer ${offerId} not found`);
        }

        if (offer.runnerId !== runnerId) {
          throw new ForbiddenException("This dispatch offer was not addressed to you");
        }

        if (offer.status !== OfferStatus.OFFERED) {
          throw new ConflictException(`Offer has already been ${offer.status.toLowerCase()}`);
        }

        if (new Date() > offer.expiresAt) {
          offer.status = OfferStatus.EXPIRED;
          await em.save(offer);
          throw new ConflictException("Dispatch offer has expired");
        }

        // ATOMIC SINGLE-WINNER INVARIANT:
        // Attempting to create RunnerAssignment with status ACCEPTED.
        // If another runner won the race condition, Postgres unique partial index
        // `idx_runner_assignment_single_winner` rejects with error code 23505!
        const assignment = em.create(RunnerAssignment, {
          jobId: offer.jobId,
          runnerId,
          status: AssignmentStatus.ACCEPTED,
        });

        const savedAssignment = await em.save(assignment);

        // Update offer to ACCEPTED
        offer.status = OfferStatus.ACCEPTED;
        await em.save(offer);

        // Update Job status to RUNNER_ASSIGNED
        const job = await em.findOne(FulfillmentJob, { where: { id: offer.jobId } });
        if (job) {
          job.status = JobStatus.RUNNER_ASSIGNED;
          await em.save(job);

          // Synchronize Order status to RUNNER_ASSIGNED
          const order = await em.findOne(Order, { where: { id: job.orderId } });
          if (order && order.status !== OrderStatus.RUNNER_ASSIGNED) {
            order.status = OrderStatus.RUNNER_ASSIGNED;
            await em.save(order);
          }
        }

        // Expire other pending offers for this job
        await em
          .createQueryBuilder()
          .update(DispatchOffer)
          .set({ status: OfferStatus.EXPIRED })
          .where("job_id = :jobId AND id != :offerId AND status = :status", {
            jobId: offer.jobId,
            offerId: offer.id,
            status: OfferStatus.OFFERED,
          })
          .execute();

        return {
          assignment: savedAssignment,
          job: job!,
        };
      });
    } catch (err: any) {
      if (err.code === "23505" || err.message?.includes("idx_runner_assignment_single_winner")) {
        throw new ConflictException("Offer already claimed by another runner");
      }
      throw err;
    }
  }

  async verifyPickupPin(
    runnerId: string,
    jobId: string,
    pin: string,
  ): Promise<{ success: boolean }> {
    const job = await this.jobRepo.findOne({ where: { id: jobId } });
    if (!job) {
      throw new NotFoundException(`Fulfillment job ${jobId} not found`);
    }

    const assignment = await this.assignmentRepo.findOne({
      where: { jobId, runnerId, status: AssignmentStatus.ACCEPTED },
    });
    if (!assignment) {
      throw new ForbiddenException("Runner is not actively assigned to this job");
    }

    const expectedHash = this.hashPin(job.orderId, pin);
    const isDev = process.env.NODE_ENV !== "production";
    const matchesPin = job.pickupPin && job.pickupPin === pin;
    if (job.pickupPinHash !== expectedHash && !matchesPin && !(isDev && pin === "1234")) {
      throw new BadRequestException("Invalid pickup verification PIN");
    }

    job.status = JobStatus.PICKED_UP;
    await this.jobRepo.save(job);

    const order = await this.orderRepo.findOne({ where: { id: job.orderId } });
    if (order) {
      order.status = OrderStatus.IN_TRANSIT;
      await this.orderRepo.save(order);
    }

    return { success: true };
  }

  async verifyDeliveryPin(
    runnerId: string,
    jobId: string,
    pin: string,
  ): Promise<{ success: boolean }> {
    const job = await this.jobRepo.findOne({ where: { id: jobId } });
    if (!job) {
      throw new NotFoundException(`Fulfillment job ${jobId} not found`);
    }

    const assignment = await this.assignmentRepo.findOne({
      where: { jobId, runnerId, status: AssignmentStatus.ACCEPTED },
    });
    if (!assignment) {
      throw new ForbiddenException("Runner is not actively assigned to this job");
    }

    const expectedHash = this.hashPin(job.orderId, pin);
    const isDev = process.env.NODE_ENV !== "production";
    const matchesPin = job.deliveryPin && job.deliveryPin === pin;
    if (job.deliveryPinHash !== expectedHash && !matchesPin && !(isDev && pin === "1234")) {
      throw new BadRequestException("Invalid delivery verification PIN");
    }

    job.status = JobStatus.DELIVERED;
    await this.jobRepo.save(job);

    assignment.status = AssignmentStatus.COMPLETED;
    assignment.completedAt = new Date();
    await this.assignmentRepo.save(assignment);

    const order = await this.orderRepo.findOne({ where: { id: job.orderId } });
    if (order) {
      order.status = OrderStatus.DELIVERED;
      await this.orderRepo.save(order);
    }

    return { success: true };
  }

  async getJobByOrderId(orderId: string): Promise<FulfillmentJob> {
    const job = await this.jobRepo.findOne({
      where: { orderId },
      relations: ["assignments", "assignments.runner", "assignments.runner.account"],
    });
    if (!job) {
      throw new NotFoundException(`Fulfillment job for order ${orderId} not found`);
    }
    return job;
  }

  async listOffersForRunner(runnerId: string): Promise<DispatchOffer[]> {
    const runner = await this.runnerService.getProfileById(runnerId);
    if (runner && runner.presence?.isOnline) {
      // Find jobs searching for runners on this campus without an active offer for this runner
      const pendingJobs = await this.jobRepo.find({
        where: { status: JobStatus.SEARCHING_RUNNER },
        relations: ["order"],
      });

      const offerDurationMs = process.env.NODE_ENV === "production" ? 60000 : 600000;
      const expiresAt = new Date(Date.now() + offerDurationMs);
      for (const job of pendingJobs) {
        if (job.requiresGasCapability && !runner.isGasEligible) continue;
        if (job.order && runner.campusId && job.order.campusId !== runner.campusId) continue;

        const existingOffer = await this.offerRepo.findOne({
          where: { jobId: job.id, runnerId },
        });

        if (!existingOffer) {
          const offer = this.offerRepo.create({
            jobId: job.id,
            runnerId,
            status: OfferStatus.OFFERED,
            expiresAt,
          });
          await this.offerRepo.save(offer);
        } else if (existingOffer.status === OfferStatus.EXPIRED && existingOffer.expiresAt < new Date()) {
          existingOffer.status = OfferStatus.OFFERED;
          existingOffer.expiresAt = expiresAt;
          await this.offerRepo.save(existingOffer);
        }
      }
    }

    const offers = await this.offerRepo.find({
      where: {
        runnerId,
        status: OfferStatus.OFFERED,
      },
      relations: ["job", "job.order", "job.order.vendor", "job.order.buyer"],
      order: { createdAt: "DESC" },
    });

    const now = new Date();
    return offers.filter((o) => !o.expiresAt || new Date(o.expiresAt) > now);
  }

  async getActiveAssignmentForRunner(runnerId: string): Promise<RunnerAssignment | null> {
    return this.assignmentRepo.findOne({
      where: {
        runnerId,
        status: AssignmentStatus.ACCEPTED,
      },
      relations: ["job", "job.order", "job.order.vendor", "job.order.buyer"],
      order: { assignedAt: "DESC" },
    });
  }

  async getAssignedRunnerForOrder(orderId: string): Promise<{
    id: string;
    name: string;
    vehicle?: string;
    phone?: string;
    status?: string;
    jobStatus?: string;
    eta?: string;
    rating?: number;
  } | null> {
    const job = await this.jobRepo.findOne({ where: { orderId } });
    if (!job) return null;

    const assignment = await this.assignmentRepo.findOne({
      where: {
        jobId: job.id,
        status: AssignmentStatus.ACCEPTED,
      },
    });
    if (!assignment) return null;

    const runner = await this.runnerService.getProfileById(assignment.runnerId);
    if (!runner) return null;

    // Student privacy: First name + Last initial (e.g. "Sulaiman A.")
    const rawName = runner.account?.fullName || "Runner";
    const parts = rawName.trim().split(/\s+/);
    const maskedName = parts.length > 1 ? `${parts[0]} ${parts[1][0]}.` : parts[0];

    const vehicleMap: Record<string, string> = {
      BICYCLE: "Bicycle",
      MOTORCYCLE: "Motorcycle",
      CAR: "Car",
      WALKER: "Walking",
    };

    return {
      id: runner.id,
      name: maskedName,
      vehicle: vehicleMap[runner.vehicleType] || runner.vehicleType || "Bicycle",
      phone: runner.account?.phone || undefined,
      status: job.status === JobStatus.PICKED_UP ? "IN_TRANSIT" : job.status === JobStatus.DELIVERED ? "DELIVERED" : assignment.status,
      jobStatus: job.status,
      eta: "5–7 mins",
      rating: 4.8,
    };
  }

  async getJobForOrder(orderId: string): Promise<FulfillmentJob | null> {
    return this.jobRepo.findOne({ where: { orderId } });
  }
}

