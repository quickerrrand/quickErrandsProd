"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DispatchService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const node_crypto_1 = require("node:crypto");
const fulfillment_job_entity_1 = require("./entities/fulfillment-job.entity");
const dispatch_offer_entity_1 = require("./entities/dispatch-offer.entity");
const runner_assignment_entity_1 = require("./entities/runner-assignment.entity");
const order_entity_1 = require("../orders/entities/order.entity");
const vendor_entity_1 = require("../vendors/entities/vendor.entity");
const runner_service_1 = require("../runners/runner.service");
const runner_profile_entity_1 = require("../runners/entities/runner-profile.entity");
const tracking_gateway_1 = require("./tracking.gateway");
const account_role_entity_1 = require("../auth/entities/account-role.entity");
let DispatchService = class DispatchService {
    jobRepo;
    offerRepo;
    assignmentRepo;
    orderRepo;
    runnerService;
    dataSource;
    trackingGateway;
    constructor(jobRepo, offerRepo, assignmentRepo, orderRepo, runnerService, dataSource, trackingGateway) {
        this.jobRepo = jobRepo;
        this.offerRepo = offerRepo;
        this.assignmentRepo = assignmentRepo;
        this.orderRepo = orderRepo;
        this.runnerService = runnerService;
        this.dataSource = dataSource;
        this.trackingGateway = trackingGateway;
    }
    hashPin(orderId, pin) {
        return (0, node_crypto_1.createHash)("sha256").update(`${orderId}:${pin}`).digest("hex");
    }
    async checkCapacity(campusId, latitude, longitude, serviceType) {
        const radiusMeters = 5000;
        const candidates = await this.runnerService.findAvailableRunners(campusId, latitude, longitude, radiusMeters, serviceType);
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
                    status: runner_assignment_entity_1.AssignmentStatus.ACCEPTED,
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
    async initiateDispatch(orderId, actor, entityManager) {
        const initialize = async (em) => {
            const order = await em.findOne(order_entity_1.Order, {
                where: { id: orderId },
                lock: { mode: "pessimistic_write" },
            });
            if (!order)
                throw new common_1.NotFoundException(`Order ${orderId} not found`);
            if (actor) {
                const isAdmin = actor.roles?.includes(account_role_entity_1.AccountRoleType.SUPER_ADMIN) ?? false;
                const vendor = order.vendorId
                    ? await em.findOne(vendor_entity_1.Vendor, { where: { id: order.vendorId } })
                    : null;
                if (!isAdmin && vendor?.ownerId !== actor.id) {
                    throw new common_1.ForbiddenException("Only the owning vendor or an administrator may initiate dispatch");
                }
            }
            const existing = await em.findOne(fulfillment_job_entity_1.FulfillmentJob, {
                where: { orderId },
                lock: { mode: "pessimistic_write" },
            });
            if (existing && existing.status !== fulfillment_job_entity_1.JobStatus.DELIVERED && existing.status !== fulfillment_job_entity_1.JobStatus.FAILED) {
                const offers = await em.find(dispatch_offer_entity_1.DispatchOffer, { where: { jobId: existing.id } });
                return { order, job: existing, offers, existing: true };
            }
            if (order.fulfillmentMode?.toUpperCase() === "PICKUP") {
                throw new common_1.BadRequestException("Pickup orders must not trigger runner dispatch");
            }
            if (order.status !== order_entity_1.OrderStatus.READY_FOR_PICKUP) {
                throw new common_1.BadRequestException("Only READY_FOR_PICKUP orders may start dispatch");
            }
            const pickupPin = Math.floor(1000 + Math.random() * 9000).toString();
            const deliveryPin = Math.floor(1000 + Math.random() * 9000).toString();
            const values = {
                status: fulfillment_job_entity_1.JobStatus.SEARCHING_RUNNER,
                requiresGasCapability: order.serviceType === "COOKING_GAS_REFILL" || order.serviceType === "COOKING_GAS",
                pickupPinHash: this.hashPin(orderId, pickupPin),
                deliveryPinHash: this.hashPin(orderId, deliveryPin),
                pickupPin,
                deliveryPin,
            };
            const job = existing
                ? await em.save(fulfillment_job_entity_1.FulfillmentJob, Object.assign(existing, values))
                : await em.save(fulfillment_job_entity_1.FulfillmentJob, em.create(fulfillment_job_entity_1.FulfillmentJob, { orderId, ...values }));
            return { order, job, offers: [], existing: false };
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
        const pickupCoords = order.pickupLocation?.coordinates || [7.649, 11.152];
        const lng = pickupCoords[0];
        const lat = pickupCoords[1];
        const candidates = await this.runnerService.findAvailableRunners(order.campusId, lat, lng, 5000, order.serviceType);
        const offerDurationMs = process.env.NODE_ENV === "production" ? 60000 : 600000;
        const expiresAt = new Date(Date.now() + offerDurationMs);
        const offers = [];
        for (const runner of candidates) {
            const offerValues = {
                jobId: job.id,
                runnerId: runner.id,
                status: dispatch_offer_entity_1.OfferStatus.OFFERED,
                expiresAt,
            };
            const offer = entityManager
                ? entityManager.create(dispatch_offer_entity_1.DispatchOffer, offerValues)
                : this.offerRepo.create(offerValues);
            const savedOffer = entityManager
                ? await entityManager.save(dispatch_offer_entity_1.DispatchOffer, offer)
                : await this.offerRepo.save(offer);
            offers.push(savedOffer);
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
        return { job, offers, pickupPin: job.pickupPin, deliveryPin: job.deliveryPin };
    }
    async claimOffer(runnerId, offerId) {
        try {
            return await this.dataSource.transaction(async (em) => {
                const offer = await em.findOne(dispatch_offer_entity_1.DispatchOffer, {
                    where: { id: offerId },
                    relations: ["job"],
                });
                if (!offer) {
                    throw new common_1.NotFoundException(`Offer ${offerId} not found`);
                }
                if (offer.runnerId !== runnerId) {
                    throw new common_1.ForbiddenException("This dispatch offer was not addressed to you");
                }
                if (offer.status !== dispatch_offer_entity_1.OfferStatus.OFFERED) {
                    throw new common_1.ConflictException(`Offer has already been ${offer.status.toLowerCase()}`);
                }
                if (new Date() > offer.expiresAt) {
                    offer.status = dispatch_offer_entity_1.OfferStatus.EXPIRED;
                    await em.save(offer);
                    throw new common_1.ConflictException("Dispatch offer has expired");
                }
                const job = await em.findOne(fulfillment_job_entity_1.FulfillmentJob, {
                    where: { id: offer.jobId },
                    lock: { mode: "pessimistic_write" },
                });
                if (!job || job.status !== fulfillment_job_entity_1.JobStatus.SEARCHING_RUNNER) {
                    throw new common_1.ConflictException("Dispatch job is no longer accepting runner offers");
                }
                const runner = await em.findOne(runner_profile_entity_1.RunnerProfile, {
                    where: { id: runnerId },
                    lock: { mode: "pessimistic_read" },
                });
                if (!runner || runner.status !== runner_profile_entity_1.RunnerStatus.APPROVED || !runner.isVerified) {
                    throw new common_1.ForbiddenException("You are not currently eligible to accept dispatch offers");
                }
                if (job.requiresGasCapability && !runner.isGasEligible) {
                    throw new common_1.ForbiddenException("Gas delivery requires current specialist eligibility");
                }
                const assignment = em.create(runner_assignment_entity_1.RunnerAssignment, {
                    jobId: offer.jobId,
                    runnerId,
                    status: runner_assignment_entity_1.AssignmentStatus.ACCEPTED,
                });
                const savedAssignment = await em.save(assignment);
                offer.status = dispatch_offer_entity_1.OfferStatus.ACCEPTED;
                await em.save(offer);
                if (job) {
                    job.status = fulfillment_job_entity_1.JobStatus.RUNNER_ASSIGNED;
                    await em.save(job);
                    const order = await em.findOne(order_entity_1.Order, { where: { id: job.orderId } });
                    if (order && order.status !== order_entity_1.OrderStatus.RUNNER_ASSIGNED) {
                        order.status = order_entity_1.OrderStatus.RUNNER_ASSIGNED;
                        await em.save(order);
                    }
                }
                await em
                    .createQueryBuilder()
                    .update(dispatch_offer_entity_1.DispatchOffer)
                    .set({ status: dispatch_offer_entity_1.OfferStatus.EXPIRED })
                    .where("job_id = :jobId AND id != :offerId AND status = :status", {
                    jobId: offer.jobId,
                    offerId: offer.id,
                    status: dispatch_offer_entity_1.OfferStatus.OFFERED,
                })
                    .execute();
                return {
                    assignment: savedAssignment,
                    job: job,
                };
            });
        }
        catch (err) {
            if (err.code === "23505" || err.message?.includes("idx_runner_assignment_single_winner")) {
                throw new common_1.ConflictException("Offer already claimed by another runner");
            }
            throw err;
        }
    }
    async verifyPickupPin(runnerId, jobId, pin) {
        return this.verifyPinTransition(runnerId, jobId, pin, "pickup");
    }
    async verifyDeliveryPin(runnerId, jobId, pin) {
        return this.verifyPinTransition(runnerId, jobId, pin, "delivery");
    }
    async verifyPinTransition(runnerId, jobId, pin, step) {
        return this.dataSource.transaction(async (em) => {
            const job = await em.findOne(fulfillment_job_entity_1.FulfillmentJob, {
                where: { id: jobId },
                lock: { mode: "pessimistic_write" },
            });
            if (!job)
                throw new common_1.NotFoundException(`Fulfillment job ${jobId} not found`);
            const assignment = await em.findOne(runner_assignment_entity_1.RunnerAssignment, {
                where: { jobId, runnerId, status: runner_assignment_entity_1.AssignmentStatus.ACCEPTED },
            });
            if (!assignment)
                throw new common_1.ForbiddenException("Runner is not actively assigned to this job");
            const expectedStatus = step === "pickup" ? fulfillment_job_entity_1.JobStatus.RUNNER_ASSIGNED : fulfillment_job_entity_1.JobStatus.PICKED_UP;
            if (job.status !== expectedStatus) {
                throw new common_1.ConflictException(step === "pickup"
                    ? "Pickup verification is only allowed after runner assignment"
                    : "Delivery verification is only allowed after pickup");
            }
            const expectedHash = this.hashPin(job.orderId, pin);
            const storedPin = step === "pickup" ? job.pickupPin : job.deliveryPin;
            const storedHash = step === "pickup" ? job.pickupPinHash : job.deliveryPinHash;
            if (storedHash !== expectedHash && storedPin !== pin) {
                throw new common_1.BadRequestException(`Invalid ${step} verification PIN`);
            }
            job.status = step === "pickup" ? fulfillment_job_entity_1.JobStatus.PICKED_UP : fulfillment_job_entity_1.JobStatus.DELIVERED;
            await em.save(job);
            if (step === "delivery") {
                assignment.status = runner_assignment_entity_1.AssignmentStatus.COMPLETED;
                assignment.completedAt = new Date();
                await em.save(assignment);
            }
            const order = await em.findOne(order_entity_1.Order, { where: { id: job.orderId } });
            if (order) {
                order.status = step === "pickup" ? order_entity_1.OrderStatus.IN_TRANSIT : order_entity_1.OrderStatus.DELIVERED;
                await em.save(order);
            }
            return { success: true };
        });
    }
    async getJobByOrderId(orderId) {
        const job = await this.jobRepo.findOne({
            where: { orderId },
            relations: ["assignments", "assignments.runner", "assignments.runner.account"],
        });
        if (!job) {
            throw new common_1.NotFoundException(`Fulfillment job for order ${orderId} not found`);
        }
        return job;
    }
    async getJobForActor(orderId, actor) {
        const job = await this.jobRepo.findOne({
            where: { orderId },
            relations: ["order", "order.vendor", "assignments", "assignments.runner"],
        });
        if (!job)
            throw new common_1.NotFoundException(`Fulfillment job for order ${orderId} not found`);
        const isAdmin = actor.roles?.includes(account_role_entity_1.AccountRoleType.SUPER_ADMIN) ?? false;
        const isBuyer = job.order?.buyerId === actor.id;
        const isVendorOwner = job.order?.vendor?.ownerId === actor.id;
        const runnerAssignment = job.assignments?.find((candidate) => candidate.runner?.accountId === actor.id &&
            (candidate.status === runner_assignment_entity_1.AssignmentStatus.ACCEPTED || candidate.status === runner_assignment_entity_1.AssignmentStatus.COMPLETED));
        if (!isAdmin && !isBuyer && !isVendorOwner && !runnerAssignment) {
            throw new common_1.ForbiddenException("You are not allowed to view this fulfillment job");
        }
        const result = { ...job };
        delete result.pickupPin;
        delete result.deliveryPin;
        delete result.pickupPinHash;
        delete result.deliveryPinHash;
        const hasAcceptedAssignment = runnerAssignment?.status === runner_assignment_entity_1.AssignmentStatus.ACCEPTED;
        if (isAdmin || (hasAcceptedAssignment && job.status !== fulfillment_job_entity_1.JobStatus.DELIVERED)) {
            result.pickupPin = job.pickupPin;
            result.deliveryPin = job.deliveryPin;
        }
        else if (isBuyer) {
            result.deliveryPin = job.deliveryPin;
        }
        else if (isVendorOwner) {
            result.pickupPin = job.pickupPin;
        }
        return result;
    }
    async listOffersForRunner(runnerId) {
        const runner = await this.runnerService.getProfileById(runnerId);
        if (runner && runner.presence?.isOnline) {
            const pendingJobs = await this.jobRepo.find({
                where: { status: fulfillment_job_entity_1.JobStatus.SEARCHING_RUNNER },
                relations: ["order"],
            });
            const offerDurationMs = process.env.NODE_ENV === "production" ? 60000 : 600000;
            const expiresAt = new Date(Date.now() + offerDurationMs);
            for (const job of pendingJobs) {
                if (job.requiresGasCapability && !runner.isGasEligible)
                    continue;
                if (job.order && runner.campusId && job.order.campusId !== runner.campusId)
                    continue;
                const existingOffer = await this.offerRepo.findOne({
                    where: { jobId: job.id, runnerId },
                });
                if (!existingOffer) {
                    const offer = this.offerRepo.create({
                        jobId: job.id,
                        runnerId,
                        status: dispatch_offer_entity_1.OfferStatus.OFFERED,
                        expiresAt,
                    });
                    await this.offerRepo.save(offer);
                }
                else if (existingOffer.status === dispatch_offer_entity_1.OfferStatus.EXPIRED && existingOffer.expiresAt < new Date()) {
                    existingOffer.status = dispatch_offer_entity_1.OfferStatus.OFFERED;
                    existingOffer.expiresAt = expiresAt;
                    await this.offerRepo.save(existingOffer);
                }
            }
        }
        const offers = await this.offerRepo.find({
            where: {
                runnerId,
                status: dispatch_offer_entity_1.OfferStatus.OFFERED,
            },
            relations: ["job", "job.order", "job.order.vendor", "job.order.buyer"],
            order: { createdAt: "DESC" },
        });
        const now = new Date();
        return offers
            .filter((o) => !o.expiresAt || new Date(o.expiresAt) > now)
            .map((offer) => {
            const sanitizedJob = offer.job ? { ...offer.job } : offer.job;
            if (sanitizedJob) {
                delete sanitizedJob.pickupPin;
                delete sanitizedJob.deliveryPin;
                delete sanitizedJob.pickupPinHash;
                delete sanitizedJob.deliveryPinHash;
            }
            return { ...offer, job: sanitizedJob };
        });
    }
    async getActiveAssignmentForRunner(runnerId) {
        return this.assignmentRepo.findOne({
            where: {
                runnerId,
                status: runner_assignment_entity_1.AssignmentStatus.ACCEPTED,
            },
            relations: ["job", "job.order", "job.order.vendor", "job.order.buyer"],
            order: { assignedAt: "DESC" },
        });
    }
    async getAssignedRunnerForOrder(orderId) {
        const job = await this.jobRepo.findOne({ where: { orderId } });
        if (!job)
            return null;
        const assignment = await this.assignmentRepo.findOne({
            where: {
                jobId: job.id,
                status: runner_assignment_entity_1.AssignmentStatus.ACCEPTED,
            },
        });
        if (!assignment)
            return null;
        const runner = await this.runnerService.getProfileById(assignment.runnerId);
        if (!runner)
            return null;
        const rawName = runner.account?.fullName || "Runner";
        const parts = rawName.trim().split(/\s+/);
        const maskedName = parts.length > 1 ? `${parts[0]} ${parts[1][0]}.` : parts[0];
        const vehicleMap = {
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
            status: job.status === fulfillment_job_entity_1.JobStatus.PICKED_UP ? "IN_TRANSIT" : job.status === fulfillment_job_entity_1.JobStatus.DELIVERED ? "DELIVERED" : assignment.status,
            jobStatus: job.status,
            eta: "5–7 mins",
            rating: 4.8,
        };
    }
    async getJobForOrder(orderId) {
        return this.jobRepo.findOne({ where: { orderId } });
    }
};
exports.DispatchService = DispatchService;
exports.DispatchService = DispatchService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(fulfillment_job_entity_1.FulfillmentJob)),
    __param(1, (0, typeorm_1.InjectRepository)(dispatch_offer_entity_1.DispatchOffer)),
    __param(2, (0, typeorm_1.InjectRepository)(runner_assignment_entity_1.RunnerAssignment)),
    __param(3, (0, typeorm_1.InjectRepository)(order_entity_1.Order)),
    __param(6, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        runner_service_1.RunnerService,
        typeorm_2.DataSource,
        tracking_gateway_1.TrackingGateway])
], DispatchService);
//# sourceMappingURL=dispatch.service.js.map