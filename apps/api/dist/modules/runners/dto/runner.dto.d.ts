import { VehicleType } from "../entities/runner-profile.entity";
export declare class OnboardRunnerDto {
    campusId: string;
    vehicleType: VehicleType;
    studentIdUrl: string;
    nationalIdUrl?: string;
}
export declare class UpdateRunnerLocationDto {
    latitude: number;
    longitude: number;
    accuracyMeters?: number;
}
export declare class ToggleOnlineStatusDto {
    isOnline: boolean;
}
export declare class SetGasEligibilityDto {
    isEligible: boolean;
    note?: string;
}
export declare class UpdateRunnerStatusDto {
    status: any;
    note?: string;
}
