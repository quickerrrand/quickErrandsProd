import type { Product, Vendor } from "@/features/commerce/catalog";
import type { ProductOptionGroup } from "@/features/commerce/option-groups";
import { hoursToday, isOpenNow } from "@/lib/vendor-hours";
import { inferProductCategory, vendorApi, type BackendCatalogItemDto, type BackendVendorDto } from "./vendor.api";

const CATEGORY_LABEL: Record<string, string> = {
  FOOD_AND_DRINKS: "Food & Drinks",
  GROCERIES_AND_SHOPS: "Groceries & Shops",
};

/** Buyer-side mapping that keeps option ids and rules and invents no ratings, ETAs or fees. */
export function toBuyerProduct(item: BackendCatalogItemDto): Product {
  const optionGroups: ProductOptionGroup[] = [...(item.optionGroups ?? [])]
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .map((group) => {
      const options = (group.options ?? [])
        .filter((option) => option.isAvailable !== false)
        .map((option) => ({ id: option.id, name: option.name, priceMinor: option.priceDeltaKobo }));
      const min = Math.max(group.minSelectable ?? 0, group.isRequired ? 1 : 0);
      return { id: group.id, name: group.name, min, max: Math.max(min, Math.min(group.maxSelectable ?? options.length, options.length)), options };
    })
    .filter((group) => group.options.length > 0 || group.min > 0);
  return {
    id: item.id,
    name: item.name,
    description: item.description ?? "",
    category: inferProductCategory(item.name, item.description),
    image: item.imageUrl ?? "",
    priceMinor: item.priceKobo,
    available: item.isAvailable,
    optionGroups,
  };
}

export function toBuyerVendor(vendor: BackendVendorDto, catalog: BackendCatalogItemDto[] = []): Vendor {
  const withinHours = isOpenNow(vendor.hours);
  return {
    id: vendor.id,
    slug: vendor.slug,
    kind: vendor.category === "FOOD_AND_DRINKS" ? "food" : "grocery",
    name: vendor.name,
    category: CATEGORY_LABEL[vendor.category] ?? vendor.category,
    image: vendor.bannerUrl || vendor.logoUrl || "",
    status: vendor.isOpen && withinHours !== false ? "Open" : "Closed",
    description: vendor.description || vendor.addressText,
    products: catalog.map(toBuyerProduct),
    autoAcceptOrders: vendor.autoAcceptOrders,
    serviceType: vendor.category,
    hoursToday: hoursToday(vendor.hours),
  };
}

export const storefrontApi = {
  async listVendors(campusId: string): Promise<Vendor[]> {
    const vendors = await vendorApi.listVendors(campusId);
    // Only service types in scope for vendor-backed ordering; pharmacy and gas are not browsable here.
    return vendors
      .filter((vendor) => vendor.category === "FOOD_AND_DRINKS" || vendor.category === "GROCERIES_AND_SHOPS")
      .map((vendor) => toBuyerVendor(vendor));
  },

  async getStore(slug: string): Promise<Vendor> {
    const vendor = await vendorApi.getVendor(slug);
    const catalog = await vendorApi.getVendorCatalog(vendor.id);
    return toBuyerVendor(vendor, catalog);
  },
};
