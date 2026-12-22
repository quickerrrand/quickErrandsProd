import type { ServiceType } from "@/lib/api/services.api";

export type ServiceTone = "orange" | "green" | "blue" | "purple" | "red" | "slate";

export interface ServiceSummary {
  id: "food" | "grocery" | "package" | "errand" | "gas" | "laundry";
  serviceType: ServiceType;
  name: string;
  description: string;
  tone: ServiceTone;
  /** mvp: on unless the server disables it; gated: off unless the server enables it; later: not offered. */
  phase: "mvp" | "gated" | "later";
}

/** Student-facing services. Pharmacy is out of scope and intentionally absent. */
export const BUYER_SERVICES: ServiceSummary[] = [
  { id: "food", serviceType: "FOOD_AND_DRINKS", name: "Food & Drinks", description: "Meals, snacks and drinks", tone: "orange", phase: "mvp" },
  { id: "grocery", serviceType: "GROCERIES_AND_SHOPS", name: "Groceries & Shops", description: "Essentials and everyday items", tone: "green", phase: "mvp" },
  { id: "package", serviceType: "SEND_PACKAGE", name: "Send Package", description: "Documents, gifts and items", tone: "blue", phase: "mvp" },
  { id: "errand", serviceType: "CUSTOM_ERRAND", name: "Custom Errand", description: "Safe tasks, clearly priced", tone: "purple", phase: "mvp" },
  { id: "gas", serviceType: "COOKING_GAS", name: "Gas Refill", description: "Specially approved runners only", tone: "red", phase: "gated" },
  { id: "laundry", serviceType: "LAUNDRY", name: "Laundry & Dry Cleaning", description: "Planned for a later release", tone: "slate", phase: "later" },
];
