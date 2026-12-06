import { JobStatus } from "../entities/fulfillment-job.entity";
export declare class VerifyPinDto {
    pin: string;
}
export declare class UpdateJobStatusDto {
    status: JobStatus;
}
export declare class CheckCapacityDto {
    campusId: string;
    latitude?: number;
    longitude?: number;
    serviceType?: string;
}
