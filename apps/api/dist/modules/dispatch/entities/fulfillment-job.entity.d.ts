import { Order } from "../../orders/entities/order.entity";
import { DispatchOffer } from "./dispatch-offer.entity";
import { RunnerAssignment } from "./runner-assignment.entity";
export declare enum JobStatus {
    DISPATCH_PENDING = "DISPATCH_PENDING",
    SEARCHING_RUNNER = "SEARCHING_RUNNER",
    RUNNER_ASSIGNED = "RUNNER_ASSIGNED",
    ARRIVED_AT_PICKUP = "ARRIVED_AT_PICKUP",
    PICKED_UP = "PICKED_UP",
    ARRIVED_AT_DROPOFF = "ARRIVED_AT_DROPOFF",
    DELIVERED = "DELIVERED",
    FAILED = "FAILED"
}
export declare class FulfillmentJob {
    id: string;
    orderId: string;
    status: JobStatus;
    requiresGasCapability: boolean;
    pickupPinHash?: string;
    deliveryPinHash?: string;
    pickupPin?: string;
    deliveryPin?: string;
    version: number;
    order: Order;
    offers: DispatchOffer[];
    assignments: RunnerAssignment[];
    createdAt: Date;
    updatedAt: Date;
}
