import { Repository, DataSource, EntityManager } from "typeorm";
import { FulfillmentJob } from "./entities/fulfillment-job.entity";
import { DispatchOffer } from "./entities/dispatch-offer.entity";
import { RunnerAssignment } from "./entities/runner-assignment.entity";
import { Order } from "../orders/entities/order.entity";
import { RunnerService } from "../runners/runner.service";
import { TrackingGateway } from "./tracking.gateway";
export interface RunnerCapacityResult {
    available: boolean;
    eligibleRunnersCount: number;
    estimatedPickupMinutes: number;
}
export declare class DispatchService {
    private readonly jobRepo;
    private readonly offerRepo;
    private readonly assignmentRepo;
    private readonly orderRepo;
    private readonly runnerService;
    private readonly dataSource;
    private readonly trackingGateway?;
    constructor(jobRepo: Repository<FulfillmentJob>, offerRepo: Repository<DispatchOffer>, assignmentRepo: Repository<RunnerAssignment>, orderRepo: Repository<Order>, runnerService: RunnerService, dataSource: DataSource, trackingGateway?: TrackingGateway | undefined);
    hashPin(orderId: string, pin: string): string;
    checkCapacity(campusId: string, latitude: number, longitude: number, serviceType?: string): Promise<RunnerCapacityResult>;
    initiateDispatch(orderId: string, actor?: {
        id: string;
        roles?: string[];
    }, entityManager?: EntityManager): Promise<{
        job: FulfillmentJob;
        offers: DispatchOffer[];
        pickupPin: string;
        deliveryPin: string;
    }>;
    claimOffer(runnerId: string, offerId: string): Promise<{
        assignment: RunnerAssignment;
        job: FulfillmentJob;
    }>;
    verifyPickupPin(runnerId: string, jobId: string, pin: string): Promise<{
        success: boolean;
    }>;
    verifyDeliveryPin(runnerId: string, jobId: string, pin: string): Promise<{
        success: boolean;
    }>;
    private verifyPinTransition;
    getJobByOrderId(orderId: string): Promise<FulfillmentJob>;
    getJobForActor(orderId: string, actor: {
        id: string;
        roles?: string[];
    }): Promise<FulfillmentJob>;
    listOffersForRunner(runnerId: string): Promise<DispatchOffer[]>;
    getActiveAssignmentForRunner(runnerId: string): Promise<RunnerAssignment | null>;
    getAssignedRunnerForOrder(orderId: string): Promise<{
        id: string;
        name: string;
        vehicle?: string;
        phone?: string;
        status?: string;
        jobStatus?: string;
        eta?: string;
        rating?: number;
    } | null>;
    getJobForOrder(orderId: string): Promise<FulfillmentJob | null>;
}
