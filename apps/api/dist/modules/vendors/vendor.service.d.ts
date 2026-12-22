import { Repository } from "typeorm";
import { Vendor, VendorCategory } from "./entities/vendor.entity";
import { VendorHours } from "./entities/vendor-hours.entity";
import { Campus } from "../campus/entities/campus.entity";
import { AccountRole } from "../auth/entities/account-role.entity";
import { CreateVendorDto, UpdateVendorDto, VendorHoursItemDto } from "./dto/vendor.dto";
export declare class VendorService {
    private readonly vendorRepo;
    private readonly hoursRepo;
    private readonly campusRepo;
    private readonly roleRepo;
    constructor(vendorRepo: Repository<Vendor>, hoursRepo: Repository<VendorHours>, campusRepo: Repository<Campus>, roleRepo: Repository<AccountRole>);
    createVendor(ownerId: string, dto: CreateVendorDto): Promise<Vendor>;
    updateVendor(vendorId: string, dto: UpdateVendorDto): Promise<Vendor>;
    setOperatingHours(vendorId: string, hours: VendorHoursItemDto[]): Promise<VendorHours[]>;
    listOwnedVendors(ownerId: string): Promise<Vendor[]>;
    getVendorById(idOrSlug: string): Promise<Vendor & {
        isOpenNow: boolean;
    }>;
    listVendors(campusId: string, category?: VendorCategory, search?: string): Promise<Vendor[]>;
    isVendorOpenAt(hours: VendorHours[], date: Date): boolean;
    private validateOperatingHours;
    private asComparableTime;
}
