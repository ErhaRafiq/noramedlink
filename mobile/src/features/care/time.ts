/** Times are shown in clinic time (Pakistan), whatever the phone's own zone is, as on the website. */
export const CLINIC_TIME_ZONE = "Asia/Karachi";

const dayParts = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: CLINIC_TIME_ZONE,
});
const dayLongParts = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: CLINIC_TIME_ZONE,
});
const timeParts = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: CLINIC_TIME_ZONE,
});

/** Written from the parts, so the phone's text engine and Node give the same words ("Thu 3 Dec"), never a stray comma. */
function pick(format: Intl.DateTimeFormat, value: string | Date, order: Intl.DateTimeFormatPartTypes[]): string {
  const parts = format.formatToParts(new Date(value));
  return order.map((type) => parts.find((part) => part.type === type)?.value ?? "").join(" ");
}

export const clinicDay = (value: string | Date) => pick(dayParts, value, ["weekday", "day", "month"]);
export const clinicDayLong = (value: string | Date) => pick(dayLongParts, value, ["weekday", "day", "month"]);
export const clinicTime = (value: string | Date) => {
  const parts = timeParts.formatToParts(new Date(value));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${get("hour") === "24" ? "00" : get("hour")}:${get("minute")}`;
};
export const clinicDateTime = (value: string | Date) => `${clinicDay(value)}, ${clinicTime(value)}`;

/** A calendar day (YYYY-MM-DD, in clinic time) from a moment. */
export function clinicDayKey(value: string | Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: CLINIC_TIME_ZONE,
  }).format(new Date(value));
}

/** "Today", "Tomorrow" or the weekday and date, for a moment, in clinic time. */
export function relativeDay(value: string | Date, now = new Date()): string {
  const key = clinicDayKey(value);
  if (key === clinicDayKey(now)) return "Today";
  if (key === clinicDayKey(new Date(now.getTime() + 24 * 60 * 60 * 1000))) return "Tomorrow";
  return clinicDay(value);
}

export function whenText(value: string | Date, now = new Date()): string {
  return `${relativeDay(value, now)}, ${clinicTime(value)}`;
}
