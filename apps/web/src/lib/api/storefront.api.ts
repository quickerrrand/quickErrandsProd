import type { Product, ProductOption, ProductVariant, Vendor } from "@/features/commerce/catalog";
import { hoursToday, isOpenNow } from "@/lib/vendor-hours";
import { inferProductCategory, vendorApi, type BackendCatalogItemDto, type BackendVendorDto } from "./vendor.api";

const CATEGORY_LABEL: Record<string, string> = {
  FOOD_AND_DRINKS: "Food & Drinks",
  GROCERIES_AND_SHOPS: "Groceries & Shops",
};

/** Buyer-side mapping that keeps option ids and invents no ratings, ETAs or fees. */
export function toBuyerProduct(item: BackendCatalogItemDto): Product {
  const variants: ProductVariant[] = [];
  const addOns: ProductOption[] = [];
  for (const group of item.optionGroups ?? []) {
    const options = (group.options ?? []).filter((option) => option.isAvailable !== false);
    // shortcut: one required single-choice group renders as radio "variants"; multi-group rules are enforced by the server quote.
    const required = group.minSelectable >= 1 && group.maxSelectable === 1 && variants.length === 0;
    for (const option of options) {
      const mapped = { id: option.id, name: option.name, priceMinor: option.priceDeltaKobo };
      if (required) variants.push({ ...mapped, required: true });
      else addOns.push(mapped);
    }
  }
  return {
    id: item.id,
    name: item.name,
    description: item.description ?? "",
    category: inferProductCategory(item.name, item.description),
    image: item.imageUrl ?? "",
    priceMinor: item.priceKobo,
    available: item.isAvailable,
    variants,
    addOns,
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
