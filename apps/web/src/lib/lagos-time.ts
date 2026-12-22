/** Campus scheduling uses Africa/Lagos (WAT, UTC+01:00, no DST). */
export const LAGOS_LABEL = "WAT (Africa/Lagos)";

/** "2026-12-22" + "14:30" → "2026-12-22T14:30:00+01:00". */
export function lagosIso(date: string, time: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) {
    throw new Error("Invalid date or time");
  }
  return `${date}T${time}:00+01:00`;
}

/** Today's date and current time in Lagos, for min attributes on date/time inputs. */
export function lagosNow(now = new Date()): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  return { date: `${part("year")}-${part("month")}-${part("day")}`, time: `${part("hour")}:${part("minute")}` };
}

/** Greeting for the viewer's local clock. */
export function greetingFor(now = new Date()): "Good morning" | "Good afternoon" | "Good evening" {
  const hour = now.getHours();
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}
