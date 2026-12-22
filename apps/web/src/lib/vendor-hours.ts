export interface VendorHoursEntry {
  dayOfWeek: number; // 0 = Sunday
  openTime: string; // "HH:mm" local campus time
  closeTime: string;
  isClosed: boolean;
}

const lagosParts = (now: Date) => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  return { day, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
};

const toMinutes = (time: string) => {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + (minutes || 0);
};

/** Whether the vendor's published hours include `now` in Africa/Lagos. Unknown hours → defer to isOpen. */
export function isOpenNow(hours: VendorHoursEntry[] | undefined, now = new Date()): boolean | null {
  if (!hours?.length) return null;
  const { day, minutes } = lagosParts(now);
  const today = hours.find((entry) => entry.dayOfWeek === day);
  if (!today || today.isClosed) return false;
  const open = toMinutes(today.openTime);
  const close = toMinutes(today.closeTime);
  // Overnight hours (e.g. 18:00–02:00) wrap past midnight.
  return close > open ? minutes >= open && minutes < close : minutes >= open || minutes < close;
}

export function hoursToday(hours: VendorHoursEntry[] | undefined, now = new Date()): string | undefined {
  if (!hours?.length) return undefined;
  const today = hours.find((entry) => entry.dayOfWeek === lagosParts(now).day);
  if (!today || today.isClosed) return "Closed today";
  return `${today.openTime.slice(0, 5)}–${today.closeTime.slice(0, 5)} WAT`;
}
