import { VendorHours } from "./vendor-hours.entity";
import { CatalogItem } from "../../catalog/entities/catalog-item.entity";
export declare enum VendorCategory {
    FOOD_AND_DRINKS = "FOOD_AND_DRINKS",
    GROCERIES_AND_SHOPS = "GROCERIES_AND_SHOPS",
    PHARMACY = "PHARMACY",
    COOKING_GAS = "COOKING_GAS"
}
export declare class Vendor {
    id: string;
    ownerId: string;
    campusId: string;
    name: string;
    slug: string;
    category: VendorCategory;
    description?: string;
    logoUrl?: string;
    bannerUrl?: string;
    location: any;
    addressText: string;
    phone: string;
    isVerified: boolean;
    isOpen: boolean;
    autoAcceptOrders: boolean;
    hours: VendorHours[];
    catalogItems: CatalogItem[];
    createdAt: Date;
    updatedAt: Date;
}
