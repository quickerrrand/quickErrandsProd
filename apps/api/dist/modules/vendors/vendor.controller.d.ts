import { VendorService } from "./vendor.service";
import { Vendor, VendorCategory } from "./entities/vendor.entity";
import { VendorHours } from "./entities/vendor-hours.entity";
import { CreateVendorDto, UpdateVendorDto, UpdateVendorHoursDto } from "./dto/vendor.dto";
export declare class VendorController {
    private readonly vendorService;
    constructor(vendorService: VendorService);
    listVendors(campusId: string, category?: VendorCategory, search?: string): Promise<Vendor[]>;
    listMyVendors(ownerId: string): Promise<Vendor[]>;
    getVendorById(id: string): Promise<Vendor & {
        isOpenNow: boolean;
    }>;
    createVendor(ownerId: string, dto: CreateVendorDto): Promise<Vendor>;
    updateVendor(id: string, dto: UpdateVendorDto): Promise<Vendor>;
    updateHours(id: string, dto: UpdateVendorHoursDto): Promise<VendorHours[]>;
}
