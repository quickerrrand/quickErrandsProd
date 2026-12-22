import { ABU_LANDMARKS } from "@/lib/location/abu-landmarks";
import type { CampusLandmark } from "@/lib/location/types";
import { isNigerianMobile } from "@/lib/phone";

export type PackageTiming = "asap" | "scheduled";
export type TipChoice = "none" | "200" | "500" | "1000" | "custom";

export interface PackageRequestValues {
  packageType: string;
  description: string;
  sizeWeight: string;
  photoName: string;
  fragile: boolean;
  pickup: string;
  senderName: string;
  senderPhone: string;
  recipientName: string;
  recipientPhone: string;
  dropoff: string;
  pickupLandmark: string;
  dropoffLandmark: string;
  instructions: string;
  timing: PackageTiming;
  scheduleDate: string;
  scheduleTime: string;
  scheduleEndTime: string;
  urgent: boolean;
  tipChoice: TipChoice;
  customTip: string;
  safetyAccepted: boolean;
}

/** Buyer tip cap in kobo (₦5,000); the server enforces its own cap. Prices themselves come only from the server quote. */
export const MAX_TIP_KOBO = 500_000;

export function tipKobo(values: Pick<PackageRequestValues, "tipChoice" | "customTip">): number {
  if (values.tipChoice === "none") return 0;
  if (values.tipChoice !== "custom") return Number(values.tipChoice) * 100;
  const naira = Number(values.customTip);
  return Number.isFinite(naira) && naira > 0 ? Math.round(naira * 100) : 0;
}

/** Resolves typed text to a known campus landmark; unknown text returns undefined so the UI asks the user to pick. */
export function resolveLandmark(name: string): CampusLandmark | undefined {
  const needle = name.trim().toLowerCase();
  if (!needle) return undefined;
  return ABU_LANDMARKS.find(
    (landmark) => landmark.name.toLowerCase() === needle || landmark.aliases.some((alias) => alias.toLowerCase() === needle),
  );
}

const validPhone = isNigerianMobile;

export function todayLagosDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const value = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );
  return `${value.year}-${value.month}-${value.day}`;
}

function scheduledInstant(values: PackageRequestValues) {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(values.scheduleDate);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(values.scheduleTime);
  if (!dateMatch || !timeMatch) return null;
  const [, yearValue, monthValue, dayValue] = dateMatch;
  const [, hourValue, minuteValue] = timeMatch;
  const year = Number(yearValue);
  const month = Number(monthValue);
  const day = Number(dayValue);
  const hour = Number(hourValue);
  const minute = Number(minuteValue);
  const calendarCheck = new Date(Date.UTC(year, month - 1, day));
  if (
    calendarCheck.getUTCFullYear() !== year ||
    calendarCheck.getUTCMonth() !== month - 1 ||
    calendarCheck.getUTCDate() !== day ||
    hour > 23 ||
    minute > 59
  ) {
    return null;
  }
  const instant = new Date(
    `${values.scheduleDate}T${values.scheduleTime}:00+01:00`,
  );
  return Number.isNaN(instant.getTime()) ? null : instant;
}

export function validatePackageRequest(
  values: PackageRequestValues,
  now = new Date(),
) {
  if (
    !values.packageType ||
    !values.description.trim() ||
    !values.sizeWeight ||
    !values.senderName.trim() ||
    !values.recipientName.trim()
  ) {
    return "Complete all required package, contact and route details.";
  }
  if (!validPhone(values.senderPhone) || !validPhone(values.recipientPhone)) {
    return "Enter valid Nigerian sender and recipient phone numbers.";
  }
  if (!resolveLandmark(values.pickupLandmark)) {
    return "Pick the pickup landmark from the campus list.";
  }
  if (!resolveLandmark(values.dropoffLandmark)) {
    return "Pick the drop-off landmark from the campus list.";
  }
  if (
    values.timing === "scheduled" &&
    (!values.scheduleDate || !values.scheduleTime || !values.scheduleEndTime)
  ) {
    return "Choose a date and pickup window for the scheduled request.";
  }
  if (values.timing === "scheduled" && values.scheduleEndTime <= values.scheduleTime) {
    return "The pickup window must end after it starts.";
  }
  if (values.timing === "scheduled") {
    const instant = scheduledInstant(values);
    if (!instant || instant.getTime() <= now.getTime()) {
      return "Choose a valid future pickup date and time in WAT.";
    }
  }
  if (
    values.tipChoice === "custom" &&
    tipKobo(values) <= 0
  ) {
    return "Enter a valid custom tip amount.";
  }
  if (tipKobo(values) > MAX_TIP_KOBO) {
    return `Tips are capped at ₦${MAX_TIP_KOBO / 100}.`;
  }
  if (!values.safetyAccepted) {
    return "Confirm the prohibited-item and package safety requirements.";
  }
  return null;
}

export function packageSnapshotOptions(values: PackageRequestValues) {
  return [
    `Type: ${values.packageType}`,
    `Size / weight: ${values.sizeWeight}`,
    `Fragile: ${values.fragile ? "Yes" : "No"}`,
    values.photoName ? `Photo: ${values.photoName}` : "",
    values.pickup ? `Pickup spot: ${values.pickup}` : "",
    values.dropoff ? `Drop-off spot: ${values.dropoff}` : "",
    // Phone numbers travel only in the dedicated recipient field, never in free-text descriptions.
    `Sender: ${values.senderName}`,
    `Recipient: ${values.recipientName}`,
    values.pickupLandmark ? `Pickup landmark: ${values.pickupLandmark}` : "",
    values.dropoffLandmark
      ? `Drop-off landmark: ${values.dropoffLandmark}`
      : "",
  ].filter(Boolean);
}
