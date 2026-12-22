import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Logger,
  Optional,
  HttpException,
  HttpStatus,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository, DataSource, EntityManager, In, MoreThan } from "typeorm";
import { FulfillmentJob, JobStatus } from "./entities/fulfillment-job.entity";
import { DispatchOffer, OfferStatus } from "./entities/dispatch-offer.entity";
import { RunnerAssignment, AssignmentStatus } from "./entities/runner-assignment.entity";
import { Order, OrderStatus } from "../orders/entities/order.entity";
import { OrderLineSnapshot } from "../orders/entities/order-line-snapshot.entity";
import { Vendor } from "../vendors/entities/vendor.entity";
import { Account } from "../auth/entities/account.entity";
import { RunnerService, maxActiveAssignments } from "../runners/runner.service";
import { RunnerProfile, RunnerStatus, isRunnerEligibleFor } from "../runners/entities/runner-profile.entity";
import { RunnerPresence } from "../runners/entities/runner-presence.entity";
import { TrackingGateway } from "./tracking.gateway";
import { AccountRoleType } from "../auth/entities/account-role.entity";
import { LedgerService } from "../ledger/ledger.service";
import { applyTransition } from "../orders/order-state";
import { runnerEarningsKobo } from "../orders/pricing.service";
import { resolveVendorMember } from "../vendors/vendor.service";
import { avatarPublicUrl } from "../auth/auth.service";
import { MAX_PIN_ATTEMPTS, derivePin, hashPin, newPinNonce, pinMatches, PinPurpose } from "./handover-pin";

export interface RunnerCapacityResult {
  available: boolean;
  eligibleRunnersCount: number;
  estimatedPickupMinutes: number;
}

/** What a runner sees before accepting: no buyer identity, phone or dropoff address. */
export interface OfferView {
  offerId: string;
  jobId: string;
  serviceType: string;
  pickupLandmark: string;
  /** Runner -> pickup distance when the runner's location is known, else pickup -> dropoff. */
  distanceMeters: number;
  pickupDistanceMeters: number | null;
  tripDistanceMeters: number;
  estimatedEarningsKobo: number;
  currency: "NGN";
  expiresAt: Date;
}

export interface RunnerJobView {
  assignmentId: string;
  jobId: string;
  orderId: string;
  orderNumber: string;
  jobStatus: JobStatus;
  orderStatus: OrderStatus;
  serviceType: string;
  pickup: { address: string; latitude: number; longitude: number; vendorName?: string; vendorPhone?: string };
  dropoff: { address: string; latitude: number; longitude: number };
  buyer: { firstName: string; phone?: string };
  items: Array<{ name: string; quantity: number }>;
  /** Accepted assignments only: buyer handover notes and the package recipient. */
  notes?: string | null;
  recipient?: { name: string; phone: string | null } | null;
  /** Vendor orders: show this to the vendor at pickup; the vendor enters it to release the order. */
  pickupPin?: string;
  estimatedEarningsKobo: number;
  currency: "NGN";
}

export interface AssignedRunnerView {
  id: string;
  name: string;
  vehicle?: string;
  avatarUrl?: string | null;
  phone?: string;
  status?: string;
  jobStatus?: string;
}

const WAVE_SIZE = 3;
const RADIUS_METERS = 5000;
const offerTtlMs = () => {
  const s = Number(process.env.DISPATCH_OFFER_TTL_SECONDS);
  return (Number.isInteger(s) && s > 0 ? s : 60) * 1000;
};

const point = (p: any): { lat: number; lng: number } | null =>
  Array.isArray(p?.coordinates) ? { lng: Number(p.coordinates[0]), lat: Number(p.coordinates[1]) } : null;

function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371e3;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)));
}

const firstName = (fullName?: string | null) => (fullName || "Customer").trim().split(/\s+/)[0];

@Injectable()
export class DispatchService {
  private readonly logger = new Logger(DispatchService.name);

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
    private readonly ledgerService: LedgerService,
    @Optional()
    private readonly trackingGateway?: TrackingGateway,
  ) {}

  async checkCapacity(
    campusId: string,
    latitude: number,
    longitude: number,
    serviceType?: string,
  ): Promise<RunnerCapacityResult> {
    // findAvailableRunners already excludes ineligible and at-capacity runners in one query.
    const candidates = await this.runnerService.findAvailableRunners(
      campusId, latitude, longitude, RADIUS_METERS, serviceType, { limit: 50 },
    );
    return {
      available: candidates.length > 0,
      eligibleRunnersCount: candidates.length,
      estimatedPickupMinutes: candidates.length > 0 ? 10 : 0,
    };
  }

  /**
   * Creates the fulfillment job for a READY_FOR_PICKUP delivery order and sends the first offer wave.
   * Idempotent: an active job is returned unchanged. PINs are never returned from here.
   */
  async initiateDispatch(
    orderId: string,
    actor?: { id: string; roles?: string[] },
    entityManager?: EntityManager,
  ): Promise<{ job: FulfillmentJob; offers: DispatchOffer[] }> {
    const run = async (em: EntityManager) => {
      // Locking the order serializes starts before the unique order_id constraint is hit.
      const order = await em.findOne(Order, { where: { id: orderId }, lock: { mode: "pessimistic_write" } });
      if (!order) throw new NotFoundException(`Order ${orderId} not found`);
      if (actor) {
        const isAdmin = actor.roles?.includes(AccountRoleType.SUPER_ADMIN) ?? false;
        if (!isAdmin) {
          if (!order.vendorId) throw new ForbiddenException("Only an administrator may dispatch this order");
          await resolveVendorMember(em, order.vendorId, actor.id, "orders:update");
        }
      }

      const existing = await em.findOne(FulfillmentJob, { where: { orderId }, lock: { mode: "pessimistic_write" } });
      if (existing && existing.status !== JobStatus.DELIVERED && existing.status !== JobStatus.FAILED) {
        const offers = await em.find(DispatchOffer, { where: { jobId: existing.id } });
        return { job: existing, offers, created: false };
      }
      if (order.fulfillmentMode?.toUpperCase() === "PICKUP") {
        throw new BadRequestException("Pickup orders must not trigger runner dispatch");
      }
      if (order.status !== OrderStatus.READY_FOR_PICKUP) {
        throw new BadRequestException("Only READY_FOR_PICKUP orders may start dispatch");
      }

      const pinNonce = newPinNonce();
      const values = {
        status: JobStatus.SEARCHING_RUNNER,
        requiresGasCapability: order.serviceType === "COOKING_GAS",
        pinNonce,
        pickupPinHash: hashPin(orderId, derivePin(orderId, "pickup", pinNonce)),
        deliveryPinHash: hashPin(orderId, derivePin(orderId, "delivery", pinNonce)),
        pinAttempts: 0,
        pinLockedAt: null,
        needsSupport: false,
        wave: 0,
      };
      const job = existing
        ? await em.save(FulfillmentJob, Object.assign(existing, values))
        : await em.save(FulfillmentJob, em.create(FulfillmentJob, { orderId, ...values }));
      const offers = await this.sendWave(em, job, order);
      return { job, offers, created: true };
    };
    const result = entityManager ? await run(entityManager) : await this.dataSource.transaction(run);
    return { job: result.job, offers: result.offers };
  }

  /**
   * Offers the job to the next N nearest eligible runners who have not been offered it yet.
   * No-op while a wave is still open or once the job is assigned. Called by the offer sweeper when
   * a wave expires and after a decline empties the current wave.
   */
  async dispatchNextWave(jobId: string, entityManager?: EntityManager): Promise<DispatchOffer[]> {
    const run = async (em: EntityManager) => {
      const job = await em.findOne(FulfillmentJob, { where: { id: jobId }, lock: { mode: "pessimistic_write" } });
      if (!job || job.status !== JobStatus.SEARCHING_RUNNER) return [];
      const open = await em.count(DispatchOffer, {
        where: { jobId, status: OfferStatus.OFFERED, expiresAt: MoreThan(new Date()) },
      });
      if (open > 0) return [];
      const order = await em.findOne(Order, { where: { id: job.orderId } });
      if (!order || order.status !== OrderStatus.READY_FOR_PICKUP) return [];
      return this.sendWave(em, job, order);
    };
    return entityManager ? run(entityManager) : this.dataSource.transaction(run);
  }

  /**
   * Scheduler entry point: re-offers every searching job whose current wave has no open offers
   * (all expired/declined, or no runner was available last time). Returns the number of offers sent.
   */
  async redispatchStalledJobs(): Promise<number> {
    const stalled: Array<{ id: string }> = await this.dataSource.query(
      `SELECT j.id FROM fulfillment_jobs j
        WHERE j.status = $1
          AND NOT EXISTS (SELECT 1 FROM dispatch_offers o WHERE o.job_id = j.id AND o.status = $2 AND o.expires_at > NOW())
        ORDER BY j.created_at LIMIT 100`,
      [JobStatus.SEARCHING_RUNNER, OfferStatus.OFFERED],
    );
    let sent = 0;
    for (const { id } of stalled) {
      sent += (await this.dispatchNextWave(id).catch((err) => {
        this.logger.warn(`Re-dispatch of job ${id} failed: ${err.message}`);
        return [];
      })).length;
    }
    return sent;
  }

  private async sendWave(em: EntityManager, job: FulfillmentJob, order: Order): Promise<DispatchOffer[]> {
    const pickup = point(order.pickupLocation);
    if (!pickup) {
      this.logger.error(`Order ${order.id} has no pickup coordinates; cannot dispatch`);
      return [];
    }
    const alreadyOffered = (await em.find(DispatchOffer, { where: { jobId: job.id }, select: ["runnerId"] })).map(
      (o) => o.runnerId,
    );
    const candidates = await this.runnerService.findAvailableRunners(
      order.campusId, pickup.lat, pickup.lng, RADIUS_METERS, order.serviceType,
      { limit: WAVE_SIZE, excludeRunnerIds: alreadyOffered, excludeAccountId: order.buyerId },
    );
    if (candidates.length === 0) return [];

    job.wave = (job.wave ?? 0) + 1;
    await em.save(FulfillmentJob, job);
    const expiresAt = new Date(Date.now() + offerTtlMs());
    const offers: DispatchOffer[] = [];
    for (const runner of candidates) {
      const offer = await em.save(
        DispatchOffer,
        em.create(DispatchOffer, { jobId: job.id, runnerId: runner.id, status: OfferStatus.OFFERED, expiresAt, wave: job.wave }),
      );
      offers.push(offer);
      this.trackingGateway?.broadcastRunnerOffer(runner.id, this.toOfferView(offer, order, runner.presence));
    }
    return offers;
  }

  private toOfferView(offer: DispatchOffer, order: Order, presence?: RunnerPresence | null): OfferView {
    const pickup = point(order.pickupLocation);
    const dropoff = point(order.dropoffLocation);
    const runnerAt = point(presence?.location);
    const pickupDistanceMeters = pickup && runnerAt ? distanceMeters(runnerAt, pickup) : null;
    const tripDistanceMeters = pickup && dropoff ? distanceMeters(pickup, dropoff) : 0;
    return {
      offerId: offer.id,
      jobId: offer.jobId,
      serviceType: order.serviceType,
      pickupLandmark: order.pickupAddressText,
      distanceMeters: pickupDistanceMeters ?? tripDistanceMeters,
      pickupDistanceMeters,
      tripDistanceMeters,
      estimatedEarningsKobo: runnerEarningsKobo(order),
      currency: "NGN",
      expiresAt: offer.expiresAt,
    };
  }

  async claimOffer(
    runnerId: string,
    offerId: string,
  ): Promise<{ assignment: Pick<RunnerAssignment, "id" | "jobId" | "status" | "assignedAt">; job: RunnerJobView }> {
    try {
      const assignmentId = await this.dataSource.transaction(async (em) => {
        // Lock the job before the offer: every claimant of this job then queues on the same row instead of deadlocking.
        const target = await em.findOne(DispatchOffer, { where: { id: offerId }, select: { id: true, jobId: true } });
        if (!target) throw new NotFoundException(`Offer ${offerId} not found`);
        await em.findOne(FulfillmentJob, { where: { id: target.jobId }, lock: { mode: "pessimistic_write" } });
        const offer = await em.findOne(DispatchOffer, { where: { id: offerId }, lock: { mode: "pessimistic_write" } });
        if (!offer) throw new NotFoundException(`Offer ${offerId} not found`);
        if (offer.runnerId !== runnerId) throw new ForbiddenException("This dispatch offer was not addressed to you");
        if (offer.status !== OfferStatus.OFFERED) {
          throw new ConflictException(`Offer has already been ${offer.status.toLowerCase()}`);
        }
        if (new Date() > new Date(offer.expiresAt)) throw new ConflictException("Dispatch offer has expired");

        const job = await em.findOne(FulfillmentJob, { where: { id: offer.jobId }, lock: { mode: "pessimistic_write" } });
        if (!job || job.status !== JobStatus.SEARCHING_RUNNER) {
          throw new ConflictException("Dispatch job is no longer accepting runner offers");
        }
        const order = await em.findOne(Order, { where: { id: job.orderId }, lock: { mode: "pessimistic_write" } });
        if (!order) throw new NotFoundException("Order not found");
        applyTransition("DISPATCH", order, OrderStatus.RUNNER_ASSIGNED);

        // Locking the runner row serializes this runner's concurrent claims, so the capacity count below is exact.
        const runner = await em.findOne(RunnerProfile, { where: { id: runnerId }, lock: { mode: "pessimistic_write" } });
        if (!runner || runner.status !== RunnerStatus.APPROVED || !runner.isVerified) {
          throw new ForbiddenException("You are not currently eligible to accept dispatch offers");
        }
        const [presence, account] = await Promise.all([
          em.findOne(RunnerPresence, { where: { runnerId } }),
          em.findOne(Account, { where: { id: runner.accountId } }),
        ]);
        if (!account?.isActive) throw new ForbiddenException("Your account is not active");
        if (!presence?.isOnline) throw new ForbiddenException("Go online before accepting offers");
        if (runner.accountId === order.buyerId) throw new ForbiddenException("You cannot deliver your own order");
        if (!isRunnerEligibleFor(runner, order.serviceType)) {
          throw new ForbiddenException(
            order.serviceType === "COOKING_GAS"
              ? "Gas delivery requires current specialist eligibility"
              : "You are not approved for this service",
          );
        }
        const active = await em.count(RunnerAssignment, { where: { runnerId, status: AssignmentStatus.ACCEPTED } });
        if (active >= maxActiveAssignments()) {
          throw new ConflictException(`You already have ${active} active deliveries`);
        }

        // ATOMIC SINGLE-WINNER: unique partial index idx_runner_assignment_single_winner rejects a second winner (23505).
        const assignment = await em.save(
          RunnerAssignment,
          em.create(RunnerAssignment, { jobId: job.id, runnerId, status: AssignmentStatus.ACCEPTED }),
        );
        offer.status = OfferStatus.ACCEPTED;
        await em.save(DispatchOffer, offer);
        await em
          .createQueryBuilder()
          .update(DispatchOffer)
          .set({ status: OfferStatus.EXPIRED })
          .where("job_id = :jobId AND id != :offerId AND status = :status", {
            jobId: job.id,
            offerId: offer.id,
            status: OfferStatus.OFFERED,
          })
          .execute();
        job.status = JobStatus.RUNNER_ASSIGNED;
        await em.save(FulfillmentJob, job);
        await em.save(Order, order);
        return assignment.id;
      });
      const assignment = await this.assignmentRepo.findOne({ where: { id: assignmentId } });
      const [job] = await this.buildRunnerJobViews([assignment!]);
      return {
        assignment: { id: assignment!.id, jobId: assignment!.jobId, status: assignment!.status, assignedAt: assignment!.assignedAt },
        job,
      };
    } catch (err: any) {
      if (["23505", "40P01", "55P03"].includes(err?.code) || err?.message?.includes("idx_runner_assignment_single_winner")) {
        throw new ConflictException("Offer already claimed by another runner");
      }
      throw err;
    }
  }

  async declineOffer(runnerId: string, offerId: string): Promise<{ declined: true }> {
    const jobId = await this.dataSource.transaction(async (em) => {
      const offer = await em.findOne(DispatchOffer, { where: { id: offerId }, lock: { mode: "pessimistic_write" } });
      if (!offer) throw new NotFoundException(`Offer ${offerId} not found`);
      if (offer.runnerId !== runnerId) throw new ForbiddenException("This dispatch offer was not addressed to you");
      if (offer.status !== OfferStatus.OFFERED) {
        throw new ConflictException(`Offer has already been ${offer.status.toLowerCase()}`);
      }
      offer.status = OfferStatus.REJECTED;
      await em.save(DispatchOffer, offer);
      return offer.jobId;
    });
    // If that emptied the current wave, move on to the next runners now instead of waiting for expiry.
    await this.dispatchNextWave(jobId).catch((err) => this.logger.warn(`Next wave for job ${jobId}: ${err.message}`));
    return { declined: true };
  }

  /** Runner pickup confirmation for task orders (send package / errand): the sender gives the runner the pickup PIN. */
  async verifyPickupPin(runnerId: string, jobId: string, pin: string): Promise<{ success: boolean }> {
    return this.verifyRunnerPin(runnerId, jobId, pin, "pickup");
  }

  /** Delivery confirmation: the buyer gives the runner the delivery PIN. */
  async verifyDeliveryPin(runnerId: string, jobId: string, pin: string): Promise<{ success: boolean }> {
    return this.verifyRunnerPin(runnerId, jobId, pin, "delivery");
  }

  private async verifyRunnerPin(runnerId: string, jobId: string, pin: string, step: "pickup" | "delivery") {
    const outcome = await this.dataSource.transaction(async (em) => {
      const job = await em.findOne(FulfillmentJob, { where: { id: jobId }, lock: { mode: "pessimistic_write" } });
      if (!job) throw new NotFoundException(`Fulfillment job ${jobId} not found`);
      const assignment = await em.findOne(RunnerAssignment, {
        where: { jobId, runnerId, status: AssignmentStatus.ACCEPTED },
      });
      if (!assignment) throw new ForbiddenException("Runner is not actively assigned to this job");
      const order = await em.findOne(Order, { where: { id: job.orderId }, lock: { mode: "pessimistic_write" } });
      if (!order) throw new NotFoundException("Order not found");

      if (step === "pickup") {
        if (order.vendorId) {
          throw new ConflictException("The vendor confirms pickup by entering your pickup PIN");
        }
        if (job.status !== JobStatus.RUNNER_ASSIGNED) {
          throw new ConflictException("Pickup verification is only allowed after runner assignment");
        }
      } else if (job.status !== JobStatus.PICKED_UP) {
        throw new ConflictException("Delivery verification is only allowed after pickup");
      }

      if (!(await this.checkJobPin(em, job, step, pin))) return { ok: false as const, locked: !!job.pinLockedAt };

      if (step === "pickup") {
        applyTransition("DISPATCH", order, OrderStatus.IN_TRANSIT);
        job.status = JobStatus.PICKED_UP;
      } else {
        applyTransition("DISPATCH", order, OrderStatus.DELIVERED);
        job.status = JobStatus.DELIVERED;
        assignment.status = AssignmentStatus.COMPLETED;
        assignment.completedAt = new Date();
        await em.save(RunnerAssignment, assignment);
        // Same transaction as DELIVERED: the runner's share becomes payable exactly once.
        await this.ledgerService.recognizeRunnerEarnings(em, order.id, runnerId);
      }
      await em.save(FulfillmentJob, job);
      await em.save(Order, order);
      return { ok: true as const, orderId: order.id, status: order.status };
    });
    return this.pinOutcome(outcome);
  }

  /** Vendor enters the assigned runner's pickup PIN to release a delivery order. */
  async confirmVendorPickup(accountId: string, vendorId: string, orderId: string, pin: string): Promise<{ success: boolean }> {
    const outcome = await this.dataSource.transaction(async (em) => {
      await resolveVendorMember(em, vendorId, accountId, "orders:update");
      const order = await em.findOne(Order, { where: { id: orderId }, lock: { mode: "pessimistic_write" } });
      if (!order || order.vendorId !== vendorId) throw new NotFoundException("Order not found");
      const job = await em.findOne(FulfillmentJob, { where: { orderId }, lock: { mode: "pessimistic_write" } });
      if (!job || job.status !== JobStatus.RUNNER_ASSIGNED) {
        throw new ConflictException("No assigned runner is waiting for this order");
      }
      if (!(await this.checkJobPin(em, job, "pickup", pin))) return { ok: false as const, locked: !!job.pinLockedAt };
      applyTransition("DISPATCH", order, OrderStatus.IN_TRANSIT);
      job.status = JobStatus.PICKED_UP;
      await em.save(FulfillmentJob, job);
      await em.save(Order, order);
      return { ok: true as const, orderId: order.id, status: order.status };
    });
    return this.pinOutcome(outcome);
  }

  /** Counts a wrong attempt (persisted by the caller's committed transaction) and locks at the limit. */
  private async checkJobPin(em: EntityManager, job: FulfillmentJob, purpose: PinPurpose, pin: string): Promise<boolean> {
    if (job.pinLockedAt) return false;
    const hash = purpose === "pickup" ? job.pickupPinHash : job.deliveryPinHash;
    if (pinMatches(job.orderId, pin, hash, !job.pinNonce)) return true;
    job.pinAttempts = (job.pinAttempts ?? 0) + 1;
    if (job.pinAttempts >= MAX_PIN_ATTEMPTS) {
      job.pinLockedAt = new Date();
      job.needsSupport = true;
      this.logger.warn(`Fulfillment job ${job.id} PIN locked after ${job.pinAttempts} attempts; flagged for support`);
    }
    await em.save(FulfillmentJob, job);
    return false;
  }

  private pinOutcome(outcome: { ok: true; orderId: string; status: OrderStatus } | { ok: false; locked: boolean }) {
    if (!outcome.ok) {
      if (outcome.locked) {
        throw new HttpException(
          "Too many incorrect PIN attempts. This handover is locked and support has been notified.",
          HttpStatus.LOCKED,
        );
      }
      throw new BadRequestException("Invalid verification PIN");
    }
    this.trackingGateway?.broadcastOrderStatus(outcome.orderId, outcome.status);
    return { success: true };
  }

  /**
   * Cancellation: closes the job, expires open offers and releases any runner. Must run inside the
   * cancelling transaction. Evicts released runners from the order's tracking room.
   */
  async closeJobForOrder(em: EntityManager, orderId: string): Promise<void> {
    const job = await em.findOne(FulfillmentJob, { where: { orderId }, lock: { mode: "pessimistic_write" } });
    if (!job || job.status === JobStatus.DELIVERED || job.status === JobStatus.FAILED) return;
    job.status = JobStatus.FAILED;
    await em.save(FulfillmentJob, job);
    await em
      .createQueryBuilder()
      .update(DispatchOffer)
      .set({ status: OfferStatus.EXPIRED })
      .where("job_id = :jobId AND status = :status", { jobId: job.id, status: OfferStatus.OFFERED })
      .execute();
    const active = await em.find(RunnerAssignment, { where: { jobId: job.id, status: AssignmentStatus.ACCEPTED } });
    for (const assignment of active) {
      assignment.status = AssignmentStatus.UNASSIGNED;
      await em.save(RunnerAssignment, assignment);
      const runner = await em.findOne(RunnerProfile, { where: { id: assignment.runnerId } });
      if (runner) this.trackingGateway?.evictFromOrder(orderId, runner.accountId);
    }
  }

  // ---------------------------------------------------------------- admin dispatch centre

  /**
   * Admin "retry matching": expires the current wave's open offers and sends a new wave now.
   * Runs in the caller's transaction (the caller writes the audit row). Returns the offers sent.
   */
  async adminRetryJob(em: EntityManager, jobId: string): Promise<{ job: FulfillmentJob; offers: DispatchOffer[] }> {
    const job = await em.findOne(FulfillmentJob, { where: { id: jobId }, lock: { mode: "pessimistic_write" } });
    if (!job) throw new NotFoundException("Dispatch job not found");
    if (job.status !== JobStatus.SEARCHING_RUNNER) throw new ConflictException("Only jobs still searching for a runner can be retried");
    const order = await em.findOne(Order, { where: { id: job.orderId } });
    if (!order || order.status !== OrderStatus.READY_FOR_PICKUP) throw new ConflictException("The order is not waiting for a runner");
    await this.expireOpenOffers(em, job.id);
    return { job, offers: await this.sendWave(em, job, order) };
  }

  /**
   * Admin reassignment before pickup: releases the current runner (assignment UNASSIGNED), puts the order
   * back to READY_FOR_PICKUP, rotates the PIN nonce so the released runner's PINs stop working, then either
   * offers the job directly to `runnerId` or sends a new wave. Returns the released runner's account so the
   * caller can evict it from the order room after commit.
   */
  async adminReassignJob(
    em: EntityManager,
    jobId: string,
    runnerId?: string,
  ): Promise<{ job: FulfillmentJob; offers: DispatchOffer[]; releasedAccountId: string | null; releasedRunnerId: string | null }> {
    const job = await em.findOne(FulfillmentJob, { where: { id: jobId }, lock: { mode: "pessimistic_write" } });
    if (!job) throw new NotFoundException("Dispatch job not found");
    if (job.status !== JobStatus.RUNNER_ASSIGNED && job.status !== JobStatus.ARRIVED_AT_PICKUP) {
      throw new ConflictException("Only jobs assigned but not yet picked up can be reassigned; after pickup handle it through support");
    }
    const order = await em.findOne(Order, { where: { id: job.orderId }, lock: { mode: "pessimistic_write" } });
    if (!order) throw new NotFoundException("Order not found");
    applyTransition("DISPATCH", order, OrderStatus.READY_FOR_PICKUP);

    const active = await em.findOne(RunnerAssignment, { where: { jobId, status: AssignmentStatus.ACCEPTED }, lock: { mode: "pessimistic_write" } });
    let released: RunnerProfile | null = null;
    if (active) {
      active.status = AssignmentStatus.UNASSIGNED;
      await em.save(RunnerAssignment, active);
      released = await em.findOne(RunnerProfile, { where: { id: active.runnerId } });
    }
    if (runnerId && runnerId === released?.id) throw new BadRequestException("Choose a different runner than the one being released");

    const pinNonce = newPinNonce();
    Object.assign(job, {
      status: JobStatus.SEARCHING_RUNNER,
      pinNonce,
      pickupPinHash: hashPin(order.id, derivePin(order.id, "pickup", pinNonce)),
      deliveryPinHash: hashPin(order.id, derivePin(order.id, "delivery", pinNonce)),
      pinAttempts: 0,
      pinLockedAt: null,
      needsSupport: false,
    });
    await em.save(FulfillmentJob, job);
    await em.save(Order, order);
    await this.expireOpenOffers(em, job.id);

    const offers = runnerId ? [await this.directOffer(em, job, order, runnerId)] : await this.sendWave(em, job, order);
    return { job, offers, releasedAccountId: released?.accountId ?? null, releasedRunnerId: released?.id ?? null };
  }

  /** One offer to an admin-chosen runner; the same eligibility rules as claimOffer apply. */
  private async directOffer(em: EntityManager, job: FulfillmentJob, order: Order, runnerId: string): Promise<DispatchOffer> {
    const runner = await em.findOne(RunnerProfile, { where: { id: runnerId }, relations: ["presence"] });
    if (!runner || runner.status !== RunnerStatus.APPROVED || !runner.isVerified) throw new BadRequestException("Runner is not approved");
    if (!runner.presence?.isOnline) throw new BadRequestException("Runner is offline");
    if (runner.accountId === order.buyerId) throw new BadRequestException("A runner cannot deliver their own order");
    if (!isRunnerEligibleFor(runner, order.serviceType)) throw new BadRequestException("Runner is not eligible for this service");
    if (runner.campusId !== order.campusId) throw new BadRequestException("Runner is on a different campus");
    job.wave = (job.wave ?? 0) + 1;
    await em.save(FulfillmentJob, job);
    const offer = await em.save(
      DispatchOffer,
      em.create(DispatchOffer, { jobId: job.id, runnerId, status: OfferStatus.OFFERED, expiresAt: new Date(Date.now() + offerTtlMs()), wave: job.wave }),
    );
    this.trackingGateway?.broadcastRunnerOffer(runnerId, this.toOfferView(offer, order, runner.presence));
    return offer;
  }

  private async expireOpenOffers(em: EntityManager, jobId: string): Promise<void> {
    await em
      .createQueryBuilder()
      .update(DispatchOffer)
      .set({ status: OfferStatus.EXPIRED })
      .where("job_id = :jobId AND status = :status", { jobId, status: OfferStatus.OFFERED })
      .execute();
  }

  /** Pure read: offers the dispatcher already sent to this runner that are still open. */
  async listOffersForRunner(runnerId: string): Promise<OfferView[]> {
    const offers = await this.offerRepo.find({
      where: { runnerId, status: OfferStatus.OFFERED, expiresAt: MoreThan(new Date()) },
      relations: ["job", "job.order"],
      order: { createdAt: "DESC" },
      take: 20,
    });
    const presence = await this.dataSource.manager.findOne(RunnerPresence, { where: { runnerId } });
    return offers.filter((o) => o.job?.order).map((o) => this.toOfferView(o, o.job.order, presence));
  }

  /** All of a runner's active deliveries (a runner may hold up to the capacity limit). */
  async getActiveAssignmentsForRunner(runnerId: string): Promise<RunnerJobView[]> {
    const assignments = await this.assignmentRepo.find({
      where: { runnerId, status: AssignmentStatus.ACCEPTED },
      order: { assignedAt: "DESC" },
    });
    return this.buildRunnerJobViews(assignments);
  }

  private async buildRunnerJobViews(assignments: RunnerAssignment[]): Promise<RunnerJobView[]> {
    if (assignments.length === 0) return [];
    const em = this.dataSource.manager;
    const jobs = await em.find(FulfillmentJob, { where: { id: In(assignments.map((a) => a.jobId)) } });
    const orders = await em.find(Order, { where: { id: In(jobs.map((j) => j.orderId)) } });
    const vendorIds = orders.map((o) => o.vendorId).filter((v): v is string => !!v);
    const [vendors, buyers, lines] = await Promise.all([
      vendorIds.length ? em.find(Vendor, { where: { id: In(vendorIds) } }) : Promise.resolve([] as Vendor[]),
      em.find(Account, { where: { id: In(orders.map((o) => o.buyerId)) }, select: ["id", "fullName", "phone"] }),
      em.find(OrderLineSnapshot, { where: { orderId: In(orders.map((o) => o.id)) } }),
    ]);
    return assignments.flatMap((a) => {
      const job = jobs.find((j) => j.id === a.jobId);
      const order = job && orders.find((o) => o.id === job.orderId);
      if (!job || !order) return [];
      const vendor = vendors.find((v) => v.id === order.vendorId);
      const buyer = buyers.find((b) => b.id === order.buyerId);
      const pickup = point(order.pickupLocation) ?? { lat: 0, lng: 0 };
      const dropoff = point(order.dropoffLocation) ?? { lat: 0, lng: 0 };
      const view: RunnerJobView = {
        assignmentId: a.id,
        jobId: job.id,
        orderId: order.id,
        orderNumber: order.orderNumber,
        jobStatus: job.status,
        orderStatus: order.status,
        serviceType: order.serviceType,
        pickup: {
          address: order.pickupAddressText,
          latitude: pickup.lat,
          longitude: pickup.lng,
          vendorName: vendor?.name,
          vendorPhone: vendor?.phone,
        },
        dropoff: { address: order.dropoffAddressText, latitude: dropoff.lat, longitude: dropoff.lng },
        // Phone only once the runner is carrying the order and may need to reach the buyer.
        buyer: { firstName: firstName(buyer?.fullName), phone: job.status === JobStatus.PICKED_UP ? buyer?.phone : undefined },
        items: lines.filter((l) => l.orderId === order.id).map((l) => ({ name: l.name, quantity: l.quantity })),
        notes: order.notes ?? null,
        recipient: order.recipientName ? { name: order.recipientName, phone: order.recipientPhone ?? null } : null,
        estimatedEarningsKobo: runnerEarningsKobo(order),
        currency: "NGN",
      };
      if (order.vendorId && job.status === JobStatus.RUNNER_ASSIGNED && job.pinNonce) {
        view.pickupPin = derivePin(order.id, "pickup", job.pinNonce);
      }
      return [view];
    });
  }

  /** Back-compat for callers expecting a single assignment. */
  async getActiveAssignmentForRunner(runnerId: string): Promise<RunnerJobView | null> {
    return (await this.getActiveAssignmentsForRunner(runnerId))[0] ?? null;
  }

  /** Buyer-visible PINs: delivery PIN, and the pickup PIN when the buyer is also the sender (task orders). */
  async getBuyerPins(order: Pick<Order, "id" | "vendorId">): Promise<{ pickupPin?: string; deliveryPin?: string }> {
    const job = await this.jobRepo.findOne({ where: { orderId: order.id } });
    if (!job?.pinNonce || job.status === JobStatus.DELIVERED || job.status === JobStatus.FAILED) return {};
    return {
      deliveryPin: derivePin(order.id, "delivery", job.pinNonce),
      pickupPin: order.vendorId ? undefined : derivePin(order.id, "pickup", job.pinNonce),
    };
  }

  /** Role-scoped job summary: never returns hashes, nonces or another party's PIN. */
  async getJobForActor(orderId: string, actor: { id: string; roles?: string[] }): Promise<Record<string, unknown>> {
    const job = await this.jobRepo.findOne({ where: { orderId }, relations: ["order"] });
    if (!job) throw new NotFoundException(`Fulfillment job for order ${orderId} not found`);
    const order = job.order;
    const isAdmin = actor.roles?.includes(AccountRoleType.SUPER_ADMIN) ?? false;
    const isBuyer = order.buyerId === actor.id;
    let isVendorMember = false;
    if (!isAdmin && !isBuyer && order.vendorId) {
      isVendorMember = await resolveVendorMember(this.dataSource.manager, order.vendorId, actor.id)
        .then(() => true)
        .catch(() => false);
    }
    const summary = {
      jobId: job.id,
      orderId,
      status: job.status,
      runner: await this.getAssignedRunnerForOrder(orderId),
    };
    if (isAdmin) return { ...summary, pinAttempts: job.pinAttempts, pinLocked: !!job.pinLockedAt, needsSupport: job.needsSupport };
    if (isBuyer) return { ...summary, ...(await this.getBuyerPins(order)) };
    if (isVendorMember) return summary;

    const runner = await this.dataSource.manager.findOne(RunnerProfile, { where: { accountId: actor.id } });
    const assignment = runner
      ? await this.assignmentRepo.findOne({ where: { jobId: job.id, runnerId: runner.id, status: In([AssignmentStatus.ACCEPTED, AssignmentStatus.COMPLETED]) } })
      : null;
    if (!assignment) throw new ForbiddenException("You are not allowed to view this fulfillment job");
    if (assignment.status !== AssignmentStatus.ACCEPTED) return summary;
    const [view] = await this.buildRunnerJobViews([assignment]);
    return { ...summary, ...view };
  }

  async getAssignedRunnerForOrder(orderId: string): Promise<AssignedRunnerView | null> {
    const job = await this.jobRepo.findOne({ where: { orderId } });
    if (!job) return null;
    const assignment = await this.assignmentRepo.findOne({
      where: { jobId: job.id, status: In([AssignmentStatus.ACCEPTED, AssignmentStatus.COMPLETED]) },
      order: { assignedAt: "DESC" },
    });
    if (!assignment) return null;
    const runner = await this.runnerService.getProfileById(assignment.runnerId);
    if (!runner) return null;

    // Student privacy: first name + last initial (e.g. "Sulaiman A.").
    const parts = (runner.account?.fullName || "Runner").trim().split(/\s+/);
    const maskedName = parts.length > 1 ? `${parts[0]} ${parts[1][0]}.` : parts[0];
    const vehicleMap: Record<string, string> = { BICYCLE: "Bicycle", MOTORCYCLE: "Motorcycle", CAR: "Car", WALKER: "Walking" };
    const active = assignment.status === AssignmentStatus.ACCEPTED;

    return {
      id: runner.id,
      name: maskedName,
      vehicle: vehicleMap[runner.vehicleType] || runner.vehicleType,
      avatarUrl: avatarPublicUrl(runner.account?.avatarKey),
      // Contact details only while the delivery is in progress.
      phone: active ? runner.account?.phone || undefined : undefined,
      status: job.status === JobStatus.PICKED_UP ? "IN_TRANSIT" : job.status === JobStatus.DELIVERED ? "DELIVERED" : assignment.status,
      jobStatus: job.status,
    };
  }

  async getJobForOrder(orderId: string): Promise<FulfillmentJob | null> {
    return this.jobRepo.findOne({ where: { orderId } });
  }
}
