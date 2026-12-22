import { ForbiddenException } from "@nestjs/common";

export interface ServiceAvailability {
  serviceType: string;
  enabled: boolean;
  reason: string | null;
}

/** Server-side service gates. Gas needs ENABLE_GAS_SERVICE=true (compliance sign-off); pharmacy/laundry are out of scope. */
export function serviceAvailability(): ServiceAvailability[] {
  const gas = process.env.ENABLE_GAS_SERVICE === "true";
  return [
    { serviceType: "FOOD_AND_DRINKS", enabled: true, reason: null },
    { serviceType: "GROCERIES_AND_SHOPS", enabled: true, reason: null },
    { serviceType: "SEND_PACKAGE", enabled: true, reason: null },
    { serviceType: "CUSTOM_ERRAND", enabled: true, reason: null },
    { serviceType: "COOKING_GAS", enabled: gas, reason: gas ? null : "Awaiting safety and compliance approval" },
    { serviceType: "LAUNDRY", enabled: false, reason: "Coming later" },
    { serviceType: "PHARMACY", enabled: false, reason: "Not offered on QuickErrand" },
  ];
}

export function assertServiceEnabled(serviceType: string): void {
  const entry = serviceAvailability().find((s) => s.serviceType === serviceType);
  if (!entry) throw new ForbiddenException({ code: "SERVICE_DISABLED", message: `Unknown service ${serviceType}` });
  if (!entry.enabled) {
    throw new ForbiddenException({ code: "SERVICE_DISABLED", message: `${serviceType} is unavailable: ${entry.reason}` });
  }
}

/** Vendor orders take their service type from the vendor's category, never from the client. */
export function serviceTypeForVendorCategory(category: string): string {
  return category === "PHARMACY" ? "PHARMACY" : category;
}
