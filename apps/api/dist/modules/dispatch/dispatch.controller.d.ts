import { DispatchService } from "./dispatch.service";
import { FulfillmentJob } from "./entities/fulfillment-job.entity";
import { RunnerAssignment } from "./entities/runner-assignment.entity";
import { CheckCapacityDto, VerifyPinDto } from "./dto/dispatch.dto";
import { RunnerService } from "../runners/runner.service";
export declare class DispatchController {
    private readonly dispatchService;
    private readonly runnerService;
    constructor(dispatchService: DispatchService, runnerService: RunnerService);
    checkCapacity(query: CheckCapacityDto): Promise<import("./dispatch.service").RunnerCapacityResult>;
    initiateDispatch(actor: {
        id: string;
        roles?: string[];
    }, orderId: string): Promise<{
        job: FulfillmentJob;
        offers: import("./entities/dispatch-offer.entity").DispatchOffer[];
        pickupPin: string;
        deliveryPin: string;
    }>;
    claimOffer(accountId: string, offerId: string): Promise<{
        assignment: RunnerAssignment;
        job: FulfillmentJob;
    }>;
    verifyPickup(accountId: string, jobId: string, dto: VerifyPinDto): Promise<{
        success: boolean;
    }>;
    verifyDelivery(accountId: string, jobId: string, dto: VerifyPinDto): Promise<{
        success: boolean;
    }>;
    getMyOffers(accountId: string): Promise<import("./entities/dispatch-offer.entity").DispatchOffer[]>;
    getMyActiveAssignment(accountId: string): Promise<RunnerAssignment | null>;
    getJob(actor: {
        id: string;
        roles?: string[];
    }, orderId: string): Promise<FulfillmentJob>;
}
