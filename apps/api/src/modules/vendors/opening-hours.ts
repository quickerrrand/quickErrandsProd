import { VendorHours } from "./entities/vendor-hours.entity";

/** All campus opening hours are local Nigerian time, regardless of server timezone. */
export const CAMPUS_TIMEZONE = "Africa/Lagos";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Day-of-week (0 = Sunday) and HH:MM:SS of an instant in the given IANA timezone. */
export function localDayAndTime(date: Date, timeZone = CAMPUS_TIMEZONE): { day: number; time: string } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return { day: WEEKDAYS.indexOf(get("weekday")), time: `${get("hour")}:${get("minute")}:${get("second")}` };
}

const norm = (t: string) => (t.length === 5 ? `${t}:00` : t);

/**
 * True when `date` falls in the vendor's hours. A range whose close time is not after its open time
 * is overnight (e.g. 18:00-02:00): it covers the evening of its own day and the early hours of the next.
 */
export function isOpenAt(hours: Pick<VendorHours, "dayOfWeek" | "openTime" | "closeTime" | "isClosed">[], date: Date, timeZone = CAMPUS_TIMEZONE): boolean {
  const { day, time } = localDayAndTime(date, timeZone);
  const today = hours.find((h) => h.dayOfWeek === day && !h.isClosed);
  if (today) {
    const open = norm(today.openTime);
    const close = norm(today.closeTime);
    if (close > open ? time >= open && time < close : time >= open) return true;
  }
  const yesterday = hours.find((h) => h.dayOfWeek === (day + 6) % 7 && !h.isClosed);
  if (yesterday) {
    const open = norm(yesterday.openTime);
    const close = norm(yesterday.closeTime);
    if (close <= open && time < close) return true;
  }
  return false;
}
