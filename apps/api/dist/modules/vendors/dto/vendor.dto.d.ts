import { VendorCategory } from "../entities/vendor.entity";
export declare class CreateVendorDto {
    campusId: string;
    name: string;
    category: VendorCategory;
    description?: string;
    addressText: string;
    latitude: number;
    longitude: number;
    phone: string;
    logoUrl?: string;
    bannerUrl?: string;
    autoAcceptOrders?: boolean;
}
export declare class UpdateVendorDto {
    name?: string;
    description?: string;
    addressText?: string;
    latitude?: number;
    longitude?: number;
    phone?: string;
    logoUrl?: string;
    bannerUrl?: string;
    isOpen?: boolean;
    autoAcceptOrders?: boolean;
}
export declare class VendorHoursItemDto {
    dayOfWeek: number;
    openTime: string;
    closeTime: string;
    isClosed?: boolean;
}
export declare class UpdateVendorHoursDto {
    hours: VendorHoursItemDto[];
}
