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
import { Repository, DataSource, EntityManager } from "typeorm";
import { createHash } from "node:crypto";
import { FulfillmentJob, JobStatus } from "./entities/fulfillment-job.entity";
import { DispatchOffer, OfferStatus } from "./entities/dispatch-offer.entity";
import { RunnerAssignment, AssignmentStatus } from "./entities/runner-assignment.entity";
import { Order, OrderStatus } from "../orders/entities/order.entity";
import { Vendor } from "../vendors/entities/vendor.entity";
import { RunnerService } from "../runners/runner.service";
import { RunnerProfile, RunnerStatus } from "../runners/entities/runner-profile.entity";
import { TrackingGateway } from "./tracking.gateway";
import { AccountRoleType } from "../auth/entities/account-role.entity";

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

  async initiateDispatch(
    orderId: string,
    actor?: { id: string; roles?: string[] },
    entityManager?: EntityManager,
  ): Promise<{
    job: FulfillmentJob;
    offers: DispatchOffer[];
    pickupPin: string;
    deliveryPin: string;
  }> {
    const initialize = async (em: EntityManager) => {
      // Locking the order serializes starts before the unique order_id constraint is hit.
      const order = await em.findOne(Order, {
        where: { id: orderId },
        lock: { mode: "pessimistic_write" },
      });
      if (!order) throw new NotFoundException(`Order ${orderId} not found`);
      if (actor) {
        const isAdmin = actor.roles?.includes(AccountRoleType.SUPER_ADMIN) ?? false;
        const vendor = order.vendorId
          ? await em.findOne(Vendor, { where: { id: order.vendorId } })
          : null;
        if (!isAdmin && vendor?.ownerId !== actor.id) {
          throw new ForbiddenException("Only the owning vendor or an administrator may initiate dispatch");
        }
      }

      const existing = await em.findOne(FulfillmentJob, {
        where: { orderId },
        lock: { mode: "pessimistic_write" },
      });
      if (existing && existing.status !== JobStatus.DELIVERED && existing.status !== JobStatus.FAILED) {
        const offers = await em.find(DispatchOffer, { where: { jobId: existing.id } });
        return { order, job: existing, offers, existing: true };
      }

      if (order.fulfillmentMode?.toUpperCase() === "PICKUP") {
        throw new BadRequestException("Pickup orders must not trigger runner dispatch");
      }
      if (order.status !== OrderStatus.READY_FOR_PICKUP) {
        throw new BadRequestException("Only READY_FOR_PICKUP orders may start dispatch");
      }

      const pickupPin = Math.floor(1000 + Math.random() * 9000).toString();
      const deliveryPin = Math.floor(1000 + Math.random() * 9000).toString();
      const values = {
        status: JobStatus.SEARCHING_RUNNER,
        requiresGasCapability: order.serviceType === "COOKING_GAS_REFILL" || order.serviceType === "COOKING_GAS",
        pickupPinHash: this.hashPin(orderId, pickupPin),
        deliveryPinHash: this.hashPin(orderId, deliveryPin),
        pickupPin,
        deliveryPin,
      };
      const job = existing
        ? await em.save(FulfillmentJob, Object.assign(existing, values))
        : await em.save(FulfillmentJob, em.create(FulfillmentJob, { orderId, ...values }));
      return { order, job, offers: [] as DispatchOffer[], existing: false };
    };
    const initialized = entityManager
      ? await initialize(entityManager)
      : await this.dataSource.transaction(initialize);

    if (initialized.existing) {
      return {
        job: initialized.job,
        offers: initialized.offers,
        pickupPin: initialized.job.pickupPin || "",
        deliveryPin: initialized.job.deliveryPin || "",
      };
    }

    const { order, job } = initialized;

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
      const offerValues = {
        jobId: job.id,
        runnerId: runner.id,
        status: OfferStatus.OFFERED,
        expiresAt,
      };
      const offer = entityManager
        ? entityManager.create(DispatchOffer, offerValues)
        : this.offerRepo.create(offerValues);
      const savedOffer = entityManager
        ? await entityManager.save(DispatchOffer, offer)
        : await this.offerRepo.save(offer);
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

    return { job, offers, pickupPin: job.pickupPin!, deliveryPin: job.deliveryPin! };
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

        const job = await em.findOne(FulfillmentJob, {
          where: { id: offer.jobId },
          lock: { mode: "pessimistic_write" },
        });
        if (!job || job.status !== JobStatus.SEARCHING_RUNNER) {
          throw new ConflictException("Dispatch job is no longer accepting runner offers");
        }

        // An offer can outlive an eligibility change. Recheck the runner while
        // claiming so a suspended or gas-ineligible runner can never win it.
        const runner = await em.findOne(RunnerProfile, {
          where: { id: runnerId },
          lock: { mode: "pessimistic_read" },
        });
        if (!runner || runner.status !== RunnerStatus.APPROVED || !runner.isVerified) {
          throw new ForbiddenException("You are not currently eligible to accept dispatch offers");
        }
        if (job.requiresGasCapability && !runner.isGasEligible) {
          throw new ForbiddenException("Gas delivery requires current specialist eligibility");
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
    return this.verifyPinTransition(runnerId, jobId, pin, "pickup");
  }

  async verifyDeliveryPin(
    runnerId: string,
    jobId: string,
    pin: string,
  ): Promise<{ success: boolean }> {
    return this.verifyPinTransition(runnerId, jobId, pin, "delivery");
  }

  private async verifyPinTransition(
    runnerId: string,
    jobId: string,
    pin: string,
    step: "pickup" | "delivery",
  ): Promise<{ success: boolean }> {
    return this.dataSource.transaction(async (em) => {
      const job = await em.findOne(FulfillmentJob, {
        where: { id: jobId },
        lock: { mode: "pessimistic_write" },
      });
      if (!job) throw new NotFoundException(`Fulfillment job ${jobId} not found`);

      const assignment = await em.findOne(RunnerAssignment, {
        where: { jobId, runnerId, status: AssignmentStatus.ACCEPTED },
      });
      if (!assignment) throw new ForbiddenException("Runner is not actively assigned to this job");

      const expectedStatus = step === "pickup" ? JobStatus.RUNNER_ASSIGNED : JobStatus.PICKED_UP;
      if (job.status !== expectedStatus) {
        throw new ConflictException(
          step === "pickup"
            ? "Pickup verification is only allowed after runner assignment"
            : "Delivery verification is only allowed after pickup",
        );
      }

      const expectedHash = this.hashPin(job.orderId, pin);
      const storedPin = step === "pickup" ? job.pickupPin : job.deliveryPin;
      const storedHash = step === "pickup" ? job.pickupPinHash : job.deliveryPinHash;
      if (storedHash !== expectedHash && storedPin !== pin) {
        throw new BadRequestException(`Invalid ${step} verification PIN`);
      }

      job.status = step === "pickup" ? JobStatus.PICKED_UP : JobStatus.DELIVERED;
      await em.save(job);
      if (step === "delivery") {
        assignment.status = AssignmentStatus.COMPLETED;
        assignment.completedAt = new Date();
        await em.save(assignment);
      }

      const order = await em.findOne(Order, { where: { id: job.orderId } });
      if (order) {
        order.status = step === "pickup" ? OrderStatus.IN_TRANSIT : OrderStatus.DELIVERED;
        await em.save(order);
      }
      return { success: true };
    });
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

  async getJobForActor(
    orderId: string,
    actor: { id: string; roles?: string[] },
  ): Promise<FulfillmentJob> {
    const job = await this.jobRepo.findOne({
      where: { orderId },
      relations: ["order", "order.vendor", "assignments", "assignments.runner"],
    });
    if (!job) throw new NotFoundException(`Fulfillment job for order ${orderId} not found`);

    const isAdmin = actor.roles?.includes(AccountRoleType.SUPER_ADMIN) ?? false;
    const isBuyer = job.order?.buyerId === actor.id;
    const isVendorOwner = job.order?.vendor?.ownerId === actor.id;
    const runnerAssignment = job.assignments?.find(
      (candidate) =>
        candidate.runner?.accountId === actor.id &&
        (candidate.status === AssignmentStatus.ACCEPTED || candidate.status === AssignmentStatus.COMPLETED),
    );
    if (!isAdmin && !isBuyer && !isVendorOwner && !runnerAssignment) {
      throw new ForbiddenException("You are not allowed to view this fulfillment job");
    }

    // Never mutate the ORM entity: it can be reused by callers/caches after this request.
    const result = { ...job } as FulfillmentJob;
    delete result.pickupPin;
    delete result.deliveryPin;
    delete result.pickupPinHash;
    delete result.deliveryPinHash;
    const hasAcceptedAssignment = runnerAssignment?.status === AssignmentStatus.ACCEPTED;
    if (isAdmin || (hasAcceptedAssignment && job.status !== JobStatus.DELIVERED)) {
      result.pickupPin = job.pickupPin;
      result.deliveryPin = job.deliveryPin;
    } else if (isBuyer) {
      result.deliveryPin = job.deliveryPin;
    } else if (isVendorOwner) {
      result.pickupPin = job.pickupPin;
    }
    return result;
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
    return offers
      .filter((o) => !o.expiresAt || new Date(o.expiresAt) > now)
      .map((offer) => {
        // An offer is not an assignment: candidates must never receive verification secrets.
        const sanitizedJob = offer.job ? { ...offer.job } : offer.job;
        if (sanitizedJob) {
          delete sanitizedJob.pickupPin;
          delete sanitizedJob.deliveryPin;
          delete sanitizedJob.pickupPinHash;
          delete sanitizedJob.deliveryPinHash;
        }
        return { ...offer, job: sanitizedJob } as DispatchOffer;
      });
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

